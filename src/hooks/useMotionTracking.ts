'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { FaceLandmarker, HandLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision';
import {
  BodyTrackingMode,
  CameraStatus,
  DemoPoseKey,
  FaceExpressions,
  HandGesture,
  HandState,
  HeadRotation,
  LowerBodyKinematics,
  Point2D,
  Point3D,
  TrackingFrame,
} from '@/types/tracking';
import {
  applySensitivity,
  clamp,
  createDefaultTrackingFrame,
  createEmptyHandState,
  extractEulerFromMatrix,
  smoothTrackingFrame,
} from '@/lib/motionFilter';
import {
  buildDemoHandKinematics,
  buildDemoLowerBodyKinematics,
  createNeutralTorsoKinematics,
  solveHandOrientationAndFingers,
  solvePoseTorsoAndArms,
} from '@/lib/kinematics';

const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const POSE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

const DEBUG_FACE_INDICES = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378,
  400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21,
  54, 103, 67, 109,
  33, 133, 159, 145, 263, 362, 386, 374, 70, 105, 107, 300, 334, 336, 1, 61, 291, 13, 14,
];

// 獨立 2D 緩衝畫布尺寸：避免 3 個 MediaPipe WebGL Context 同時鎖定硬體 <video> 導致 Windows D3D11 鏡頭突然黑畫面！
const STAGING_W = 480;
const STAGING_H = 360;

export interface VideoDeviceOption {
  deviceId: string;
  label: string;
}

function dist2D(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function classifyHandGesture(
  lm: { x: number; y: number; z: number }[],
  waveEnergy: number
): { gesture: HandGesture; openness: number; palmScale: number } {
  const palmSize = Math.max(0.035, dist2D(lm[0], lm[9]));

  const isFingerExtended = (pipIdx: number, tipIdx: number) => {
    const dTip = dist2D(lm[0], lm[tipIdx]);
    const dPip = dist2D(lm[0], lm[pipIdx]);
    return dTip > dPip * 1.1 && dTip > palmSize * 1.3;
  };

  const isFingerCurled = (pipIdx: number, tipIdx: number) => {
    const dTip = dist2D(lm[0], lm[tipIdx]);
    const dPip = dist2D(lm[0], lm[pipIdx]);
    return dTip < dPip * 1.06 || dTip < palmSize * 1.24;
  };

  const indexExt = isFingerExtended(6, 8);
  const middleExt = isFingerExtended(10, 12);
  const ringExt = isFingerExtended(14, 16);
  const pinkyExt = isFingerExtended(18, 20);

  const indexCurl = isFingerCurled(6, 8);
  const middleCurl = isFingerCurled(10, 12);
  const ringCurl = isFingerCurled(14, 16);
  const pinkyCurl = isFingerCurled(18, 20);

  const tipIndices = [4, 8, 12, 16, 20];
  const avgTipRatio =
    tipIndices.reduce((acc, idx) => acc + dist2D(lm[0], lm[idx]) / palmSize, 0) /
    tipIndices.length;
  const openness = clamp((avgTipRatio - 0.88) / 1.08, 0, 1);

  const thumbIndexDist = dist2D(lm[4], lm[8]);
  if (thumbIndexDist < palmSize * 0.44 && middleExt && ringExt) {
    return { gesture: 'ok_sign', openness, palmScale: palmSize };
  }

  if (
    indexExt &&
    middleExt &&
    ringCurl &&
    pinkyCurl &&
    dist2D(lm[8], lm[12]) > palmSize * 0.15
  ) {
    return { gesture: 'peace', openness, palmScale: palmSize };
  }

  if (indexExt && pinkyExt && middleCurl && ringCurl) {
    return { gesture: 'rock', openness, palmScale: palmSize };
  }

  if (indexExt && middleCurl && ringCurl && pinkyCurl) {
    return { gesture: 'point', openness, palmScale: palmSize };
  }

  const thumbSpread = dist2D(lm[4], lm[5]) > palmSize * 0.52;
  if (thumbSpread && pinkyExt && indexCurl && middleCurl && ringCurl) {
    return { gesture: 'call_me', openness, palmScale: palmSize };
  }

  const allFourCurled = indexCurl && middleCurl && ringCurl && pinkyCurl;
  const thumbUpward =
    lm[4].y < lm[3].y &&
    lm[4].y < lm[2].y - palmSize * 0.14 &&
    dist2D(lm[4], lm[5]) > palmSize * 0.44;
  if (allFourCurled && thumbUpward) {
    return { gesture: 'thumbs_up', openness: 0.15, palmScale: palmSize };
  }

  if (allFourCurled) {
    return { gesture: 'fist', openness: 0.08, palmScale: palmSize };
  }

  const extCount = [indexExt, middleExt, ringExt, pinkyExt].filter(Boolean).length;
  if (extCount >= 3) {
    if (waveEnergy > 0.3) {
      return { gesture: 'wave', openness: Math.max(0.75, openness), palmScale: palmSize };
    }
    return { gesture: 'open_palm', openness: Math.max(0.75, openness), palmScale: palmSize };
  }

  return { gesture: 'none', openness, palmScale: palmSize };
}

export function formatGestureBadge(
  left: HandState,
  right: HandState,
  lowerBody?: LowerBodyKinematics
): string | null {
  if (lowerBody?.tracked) {
    if (lowerBody.jumpOffset > 0.05) {
      return '🚀 全身跳躍同步！';
    }
    if (
      left.visible &&
      left.isRaised &&
      right.visible &&
      right.isRaised &&
      Math.abs(lowerBody.rightLeg.upperDir.x - lowerBody.leftLeg.upperDir.x) > 0.52
    ) {
      return '⭐ 全身開合跳同步！';
    }
    if (lowerBody.crouchRatio > 0.17) {
      return '🏋️ 全身深蹲同步 (1:1)';
    }
    if (!lowerBody.leftLeg.isPlanted || !lowerBody.rightLeg.isPlanted) {
      return '🦵 單腳抬腿／踢腿 (1:1)';
    }
  }

  if (left.visible && left.isRaised && right.visible && right.isRaised) {
    if (left.gesture === 'peace' && right.gesture === 'peace') return '✌️✌️ 雙手比 V！';
    if (
      (left.gesture === 'open_palm' || left.gesture === 'wave') &&
      (right.gesture === 'open_palm' || right.gesture === 'wave')
    ) {
      return '🙌 雙手歡呼！';
    }
  }
  const active =
    right.visible && right.gesture !== 'none'
      ? right.gesture
      : left.visible && left.gesture !== 'none'
      ? left.gesture
      : 'none';

  switch (active) {
    case 'peace':
      return '✌️ 勝利 V 字手勢';
    case 'thumbs_up':
      return '👍 比讚手勢';
    case 'ok_sign':
      return '👌 OK 沒問題';
    case 'fist':
      return '✊ 握拳加油';
    case 'point':
      return '☝️ 單指指向 (1:1)';
    case 'rock':
      return '🤘 搖滾手勢 (1:1)';
    case 'call_me':
      return '🤙 六六手勢 (1:1)';
    case 'wave':
      return '👋 熱情揮手';
    case 'open_palm':
      return '🖐️ 張掌追蹤 (1:1)';
    default:
      if (right.visible || left.visible) {
        return '✋ 五指 1:1 即時同步';
      }
      if (lowerBody?.tracked) {
        return '🏃 全身雙腿 1:1 同步';
      }
      return null;
  }
}

interface ExtractedFaceData {
  expressions: FaceExpressions;
  head: HeadRotation;
  headPosition: Point3D;
  nodIntensity: number;
  debugFacePoints: Point2D[];
}

function extractFaceDataFromLandmarks(
  lm: { x: number; y: number; z: number }[],
  categories: { categoryName: string; score: number }[] | undefined,
  matrixData: number[] | Float32Array | undefined,
  isMirror: boolean,
  sens: number,
  anchorScreenX: number,
  nodTracker: { prevPitch: number | null; nodEnergy: number },
  dt: number
): ExtractedFaceData {
  const shapes: Record<string, number> = {};
  if (categories) {
    for (let i = 0; i < categories.length; i++) {
      shapes[categories[i].categoryName] = categories[i].score;
    }
  }

  const earRawLeftImg =
    dist2D(lm[159], lm[145]) / Math.max(0.001, dist2D(lm[33], lm[133]));
  const earRawRightImg =
    dist2D(lm[386], lm[374]) / Math.max(0.001, dist2D(lm[263], lm[362]));

  const bsA = shapes.eyeBlinkLeft ?? 0;
  const bsB = shapes.eyeBlinkRight ?? 0;
  const maxBlink = Math.max(bsA, bsB);
  const minBlink = Math.min(bsA, bsB);

  let rawLeftImgBlink: number;
  let rawRightImgBlink: number;
  if (Math.abs(earRawLeftImg - earRawRightImg) > 0.025) {
    if (earRawLeftImg < earRawRightImg) {
      rawLeftImgBlink = maxBlink;
      rawRightImgBlink = minBlink;
    } else {
      rawLeftImgBlink = minBlink;
      rawRightImgBlink = maxBlink;
    }
  } else {
    rawLeftImgBlink = (bsA + bsB) * 0.5;
    rawRightImgBlink = (bsA + bsB) * 0.5;
  }

  const screenBlinkLeft = isMirror ? rawRightImgBlink : rawLeftImgBlink;
  const screenBlinkRight = isMirror ? rawLeftImgBlink : rawRightImgBlink;

  let rawGazeX = 0;
  const mapScreenX = (x: number) => (isMirror ? 1 - x : x);
  if (lm.length >= 478) {
    const c1 = (mapScreenX(lm[33].x) + mapScreenX(lm[133].x)) * 0.5;
    const w1 = Math.max(0.012, Math.abs(mapScreenX(lm[133].x) - mapScreenX(lm[33].x)));
    const g1 = (mapScreenX(lm[468].x) - c1) / (w1 * 0.28);

    const c2 = (mapScreenX(lm[362].x) + mapScreenX(lm[263].x)) * 0.5;
    const w2 = Math.max(0.012, Math.abs(mapScreenX(lm[263].x) - mapScreenX(lm[362].x)));
    const g2 = (mapScreenX(lm[473].x) - c2) / (w2 * 0.28);
    rawGazeX = clamp((g1 + g2) * 0.5, -1, 1);
  } else {
    const lookRightRaw =
      ((shapes.eyeLookOutRight ?? 0) + (shapes.eyeLookInLeft ?? 0)) * 0.5;
    const lookLeftRaw =
      ((shapes.eyeLookOutLeft ?? 0) + (shapes.eyeLookInRight ?? 0)) * 0.5;
    rawGazeX = clamp((lookRightRaw - lookLeftRaw) * (isMirror ? 1.8 : -1.8), -1, 1);
  }
  const eyeLookUp = ((shapes.eyeLookUpLeft ?? 0) + (shapes.eyeLookUpRight ?? 0)) * 0.5;
  const eyeLookDown =
    ((shapes.eyeLookDownLeft ?? 0) + (shapes.eyeLookDownRight ?? 0)) * 0.5;
  const rawGazeY = clamp((eyeLookUp - eyeLookDown) * 1.8, -1, 1);

  const rawSmile =
    ((shapes.mouthSmileLeft ?? 0) + (shapes.mouthSmileRight ?? 0)) * 0.5 +
    ((shapes.cheekSquintLeft ?? 0) + (shapes.cheekSquintRight ?? 0)) * 0.15;
  const rawMouthOpen = Math.max(
    shapes.jawOpen ?? 0,
    (dist2D(lm[13], lm[14]) / Math.max(0.01, dist2D(lm[10], lm[152]))) * 2.4
  );
  const rawFunnel = shapes.mouthFunnel ?? 0;
  const rawPucker = Math.max(shapes.mouthPucker ?? 0, rawFunnel * 0.65);
  const rawStretch =
    ((shapes.mouthStretchLeft ?? 0) + (shapes.mouthStretchRight ?? 0)) * 0.5;
  const rawOh = clamp(rawFunnel * 0.85 + Math.min(rawMouthOpen, rawPucker) * 0.4, 0, 1);
  const rawIh = clamp(
    (rawStretch * 0.7 + rawSmile * 0.4) * clamp(rawMouthOpen * 2.2, 0.15, 1),
    0,
    1
  );

  const rawBrowUp = Math.max(
    shapes.browInnerUp ?? 0,
    ((shapes.browOuterUpLeft ?? 0) + (shapes.browOuterUpRight ?? 0)) * 0.5
  );
  const rawBrowDown =
    ((shapes.browDownLeft ?? 0) + (shapes.browDownRight ?? 0)) * 0.5;

  const matrixEuler = matrixData
    ? extractEulerFromMatrix(matrixData, isMirror)
    : { pitch: 0, yaw: 0, roll: 0 };

  const eyeScreenL = isMirror
    ? { x: 1 - lm[263].x, y: lm[263].y }
    : { x: lm[33].x, y: lm[33].y };
  const eyeScreenR = isMirror
    ? { x: 1 - lm[33].x, y: lm[33].y }
    : { x: lm[263].x, y: lm[263].y };
  const noseScreenX = isMirror ? 1 - lm[1].x : lm[1].x;

  const geomRoll = Math.atan2(
    eyeScreenR.y - eyeScreenL.y,
    Math.max(0.01, eyeScreenR.x - eyeScreenL.x)
  );
  const eyeMidX = (eyeScreenL.x + eyeScreenR.x) * 0.5;
  const eyeSpan = Math.max(0.03, eyeScreenR.x - eyeScreenL.x);
  const geomYaw = clamp(((noseScreenX - eyeMidX) / eyeSpan) * 1.6, -0.9, 0.9);

  const faceHeight = Math.max(0.05, lm[152].y - lm[10].y);
  const noseRelY = (lm[1].y - lm[10].y) / faceHeight;
  const geomPitch = clamp((0.56 - noseRelY) * 2.2, -0.7, 0.7);

  const finalRoll = matrixData
    ? Math.abs(geomRoll) > 0.04
      ? Math.sign(geomRoll) * Math.abs(matrixEuler.roll || geomRoll)
      : matrixEuler.roll
    : geomRoll;
  const finalYaw = matrixData
    ? geomYaw * 0.55 +
      (Math.sign(geomYaw) === Math.sign(matrixEuler.yaw)
        ? matrixEuler.yaw * 0.45
        : geomYaw * 0.45)
    : geomYaw;
  const finalPitch = matrixData
    ? geomPitch * 0.5 +
      (Math.sign(geomPitch) === Math.sign(matrixEuler.pitch)
        ? matrixEuler.pitch * 0.5
        : geomPitch * 0.5)
    : geomPitch;

  const depthZ = clamp((eyeSpan - 0.13) * 1.4, -0.18, 0.22);

  nodTracker.nodEnergy = Math.max(0, nodTracker.nodEnergy - dt * 1.4);
  if (nodTracker.prevPitch !== null) {
    const pitchVel = Math.abs(finalPitch - nodTracker.prevPitch) / Math.max(0.016, dt);
    if (pitchVel > 0.45) {
      nodTracker.nodEnergy = clamp(nodTracker.nodEnergy + pitchVel * 0.25, 0, 1);
    }
  }
  if (finalPitch < -0.18) {
    nodTracker.nodEnergy = clamp(nodTracker.nodEnergy + dt * 1.8, 0, 1);
  }
  nodTracker.prevPitch = finalPitch;

  const debugFacePoints: Point2D[] = DEBUG_FACE_INDICES.map((idx) => ({
    x: isMirror ? 1 - lm[idx].x : lm[idx].x,
    y: lm[idx].y,
  }));

  const maxOffsetX = anchorScreenX === 0.5 ? 0.28 : 0.16;
  return {
    expressions: {
      blinkLeft: applySensitivity(screenBlinkLeft, 0.08, 1.15 * sens),
      blinkRight: applySensitivity(screenBlinkRight, 0.08, 1.15 * sens),
      mouthOpen: applySensitivity(rawMouthOpen, 0.05, 1.15 * sens),
      mouthSmile: applySensitivity(rawSmile, 0.06, 1.2 * sens),
      mouthPucker: applySensitivity(rawPucker, 0.09, 1.15 * sens),
      mouthOh: applySensitivity(rawOh, 0.08, 1.1 * sens),
      mouthIh: applySensitivity(rawIh, 0.08, 1.05 * sens),
      browUp: applySensitivity(rawBrowUp, 0.08, 1.25 * sens),
      browDown: applySensitivity(rawBrowDown, 0.08, 1.1 * sens),
      eyeGazeX: rawGazeX,
      eyeGazeY: rawGazeY,
    },
    head: {
      pitch: clamp(finalPitch * sens, -0.75, 0.75),
      yaw: clamp(finalYaw * sens, -0.95, 0.95),
      roll: clamp(finalRoll * sens, -0.75, 0.75),
    },
    headPosition: {
      x: clamp((eyeMidX - anchorScreenX) * 0.55, -maxOffsetX, maxOffsetX),
      y: clamp((0.48 - (eyeScreenL.y + eyeScreenR.y) * 0.5) * 0.42, -0.22, 0.22),
      z: depthZ,
    },
    nodIntensity: nodTracker.nodEnergy,
    debugFacePoints,
  };
}

interface UseMotionTrackingOptions {
  mirror: boolean;
  sensitivity: number;
  bodyMode?: BodyTrackingMode;
  duetMode?: boolean;
}

const FULL_BODY_ONLY_DEMO_POSES: DemoPoseKey[] = [
  'squat',
  'high_knee',
  'jumping_jack',
  'side_step',
];

export function useMotionTracking({
  mirror,
  sensitivity,
  bodyMode = 'half',
  duetMode = false,
}: UseMotionTrackingOptions) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const faceLandmarkerRef = useRef<FaceLandmarker | null>(null);
  const handLandmarkerRef = useRef<HandLandmarker | null>(null);
  const poseLandmarkerRef = useRef<PoseLandmarker | null>(null);
  const modelLoadPromiseRef = useRef<Promise<void> | null>(null);

  // 跨開關鏡頭持久化單調遞增時間戳，避免重開鏡頭時 MediaPipe 因 timestamp 倒退而拋錯中斷！
  const globalMpTimestampRef = useRef<number>(0);
  // 防止連續點擊或自動重連與舊請求競態 (Race Condition) 誤關新串流
  const cameraOpIdRef = useRef<number>(0);
  // 供自動看門狗判斷是否預期處於真實串流模式
  const shouldStreamRef = useRef<boolean>(false);
  const selectedDeviceIdRef = useRef<string>('');

  const trackingRef = useRef<TrackingFrame>(createDefaultTrackingFrame());
  const secondTrackingRef = useRef<TrackingFrame>(createDefaultTrackingFrame());
  const demoPoseRef = useRef<DemoPoseKey>('idle');

  const [status, setStatus] = useState<CameraStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fps, setFps] = useState<number>(0);
  const [hasFace, setHasFace] = useState<boolean>(false);
  const [hasPose, setHasPose] = useState<boolean>(false);
  const [hasHands, setHasHands] = useState<boolean>(false);
  const [hasLowerBody, setHasLowerBody] = useState<boolean>(false);
  const [gestureBadge, setGestureBadge] = useState<string | null>(null);
  const [demoPose, setDemoPoseState] = useState<DemoPoseKey>('idle');
  const [devices, setDevices] = useState<VideoDeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');

  const mirrorRef = useRef(mirror);
  const sensitivityRef = useRef(sensitivity);
  const bodyModeRef = useRef<BodyTrackingMode>(bodyMode);
  const duetModeRef = useRef<boolean>(duetMode);
  useEffect(() => {
    mirrorRef.current = mirror;
  }, [mirror]);
  useEffect(() => {
    sensitivityRef.current = sensitivity;
  }, [sensitivity]);
  useEffect(() => {
    bodyModeRef.current = bodyMode;
    if (bodyMode === 'half') {
      setHasLowerBody(false);
      if (FULL_BODY_ONLY_DEMO_POSES.includes(demoPoseRef.current)) {
        demoPoseRef.current = 'idle';
        setDemoPoseState('idle');
      }
    } else if (status === 'demo') {
      setHasLowerBody(true);
    }
  }, [bodyMode, status]);

  // 切換單人／雙人同框時，動態調整 MediaPipe 多人偵測上限（單人維持 1 人極速推論，雙人自動開啟 2 臉 + 2 身 + 4 手！）
  useEffect(() => {
    duetModeRef.current = duetMode;
    try {
      faceLandmarkerRef.current?.setOptions({ numFaces: duetMode ? 2 : 1 });
    } catch {
      // ignore
    }
    try {
      handLandmarkerRef.current?.setOptions({ numHands: duetMode ? 4 : 2 });
    } catch {
      // ignore
    }
    try {
      poseLandmarkerRef.current?.setOptions({ numPoses: duetMode ? 2 : 1 });
    } catch {
      // ignore
    }
    if (!duetMode) {
      secondTrackingRef.current = createDefaultTrackingFrame();
    }
  }, [duetMode]);

  const motionEnergyRef = useRef<{
    leftPrevX: number | null;
    rightPrevX: number | null;
    leftWave: number;
    rightWave: number;
    prevPitch: number | null;
    nodEnergy: number;
    prevSingleSide: 'left' | 'right';
    baselineHipY: number | null;
    p2LeftPrevX: number | null;
    p2RightPrevX: number | null;
    p2LeftWave: number;
    p2RightWave: number;
    p2PrevPitch: number | null;
    p2NodEnergy: number;
    p2PrevSingleSide: 'left' | 'right';
    p2BaselineHipY: number | null;
  }>({
    leftPrevX: null,
    rightPrevX: null,
    leftWave: 0,
    rightWave: 0,
    prevPitch: null,
    nodEnergy: 0,
    prevSingleSide: 'right',
    baselineHipY: null,
    p2LeftPrevX: null,
    p2RightPrevX: null,
    p2LeftWave: 0,
    p2RightWave: 0,
    p2PrevPitch: null,
    p2NodEnergy: 0,
    p2PrevSingleSide: 'right',
    p2BaselineHipY: null,
  });

  const setDemoPose = useCallback((pose: DemoPoseKey) => {
    demoPoseRef.current = pose;
    setDemoPoseState(pose);
  }, []);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        track.onended = null;
        track.onmute = null;
        track.onunmute = null;
        track.stop();
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const refreshVideoDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const vids = all
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `攝影機 ${idx + 1}`,
        }));
      setDevices(vids);
    } catch {
      // ignore
    }
  }, []);

  const ensureModelsLoaded = useCallback(async () => {
    if (faceLandmarkerRef.current) return;
    if (modelLoadPromiseRef.current) {
      await modelLoadPromiseRef.current;
      return;
    }

    const loadTask = (async () => {
      const visionModule = await import('@mediapipe/tasks-vision');
      const { FilesetResolver, FaceLandmarker, HandLandmarker, PoseLandmarker } = visionModule;
      const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);

      const isDuet = duetModeRef.current;

      const createFace = async (delegate: 'GPU' | 'CPU') =>
        FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate },
          runningMode: 'VIDEO',
          numFaces: isDuet ? 2 : 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
        });

      const createHand = async (delegate: 'GPU' | 'CPU') =>
        HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate },
          runningMode: 'VIDEO',
          numHands: isDuet ? 4 : 2,
        });

      const createPose = async (delegate: 'GPU' | 'CPU') =>
        PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate },
          runningMode: 'VIDEO',
          numPoses: isDuet ? 2 : 1,
        }).catch(() => null);

      try {
        // Face 與 Hand 用 GPU 加速，Pose Lite 用 CPU/XNNPACK 減輕整合顯示卡多 WebGL Context 搶佔！
        const [face, hand, pose] = await Promise.all([
          createFace('GPU'),
          createHand('GPU'),
          createPose('CPU'),
        ]);
        faceLandmarkerRef.current = face;
        handLandmarkerRef.current = hand;
        poseLandmarkerRef.current = pose;
      } catch {
        const [face, hand, pose] = await Promise.all([
          createFace('CPU'),
          createHand('CPU'),
          createPose('CPU'),
        ]);
        faceLandmarkerRef.current = face;
        handLandmarkerRef.current = hand;
        poseLandmarkerRef.current = pose;
      }
    })();

    modelLoadPromiseRef.current = loadTask;
    try {
      await loadTask;
    } finally {
      modelLoadPromiseRef.current = null;
    }
  }, []);

  /**
   * 安全將 MediaStream 掛載至 <video> 並確保開始播放（忽略切換期間無害的 AbortError）
   */
  const attachStreamToVideo = useCallback(async (stream: MediaStream) => {
    const video = videoRef.current;
    if (!video) return;
    if (video.srcObject !== stream) {
      video.srcObject = stream;
    }
    video.muted = true;
    video.playsInline = true;

    if (video.readyState < 1) {
      await new Promise<void>((resolve) => {
        const onLoaded = () => {
          video.removeEventListener('loadedmetadata', onLoaded);
          resolve();
        };
        video.addEventListener('loadedmetadata', onLoaded);
        window.setTimeout(() => {
          video.removeEventListener('loadedmetadata', onLoaded);
          resolve();
        }, 1500);
      });
    }

    try {
      await video.play();
    } catch (playErr: unknown) {
      const name = (playErr as { name?: string })?.name;
      // AbortError 代表新載入請求取代了舊請求，並非攝影機故障，不可設為 error 狀態！
      if (name !== 'AbortError') {
        throw playErr;
      }
    }
  }, []);

  const startCamera = useCallback(
    async (overrideDeviceId?: string) => {
      const opId = ++cameraOpIdRef.current;
      shouldStreamRef.current = true;
      setErrorMessage(null);

      if (overrideDeviceId !== undefined) {
        selectedDeviceIdRef.current = overrideDeviceId;
        setSelectedDeviceId(overrideDeviceId);
      }

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        shouldStreamRef.current = false;
        setStatus('no_device');
        setErrorMessage('此瀏覽器或環境不支援視訊鏡頭存取，建議使用「模擬模式」體驗！');
        return;
      }

      try {
        if (!faceLandmarkerRef.current) {
          setStatus('loading_model');
        }
        await ensureModelsLoaded();
        if (opId !== cameraOpIdRef.current) return;

        setStatus('requesting_camera');
        stopStream();

        const targetId = overrideDeviceId ?? selectedDeviceIdRef.current;
        const primaryConstraints: MediaStreamConstraints = {
          video: targetId
            ? {
                deviceId: { exact: targetId },
                width: { ideal: 640 },
                height: { ideal: 480 },
                frameRate: { ideal: 30, max: 30 }, // 鎖定穩定 30fps，避免 USB 2.0 攝影機因 60fps 頻寬飽和突然斷流黑畫面！
              }
            : {
                facingMode: 'user',
                width: { ideal: 640 },
                height: { ideal: 480 },
                frameRate: { ideal: 30, max: 30 },
              },
          audio: false,
        };

        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia(primaryConstraints);
        } catch {
          // 若指定解析度或指定裝置失敗，退回最寬容的預設視訊請求
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }

        if (opId !== cameraOpIdRef.current || !shouldStreamRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          const actualDeviceId = videoTrack.getSettings?.().deviceId || '';
          if (actualDeviceId) {
            selectedDeviceIdRef.current = actualDeviceId;
            setSelectedDeviceId(actualDeviceId);
          }

          // 若硬體／驅動程式中途意外中斷串流 (ended)，自動嘗試靜默重連！
          videoTrack.onended = () => {
            if (shouldStreamRef.current && opId === cameraOpIdRef.current) {
              window.setTimeout(() => {
                if (shouldStreamRef.current) {
                  startCamera(selectedDeviceIdRef.current || undefined);
                }
              }, 600);
            }
          };
        }

        await attachStreamToVideo(stream);
        if (opId !== cameraOpIdRef.current) return;

        await refreshVideoDevices();
        setStatus('streaming');
      } catch (err: unknown) {
        if (opId !== cameraOpIdRef.current) return;
        shouldStreamRef.current = false;
        const domErr = err as { name?: string; message?: string };
        if (
          domErr?.name === 'NotAllowedError' ||
          domErr?.name === 'PermissionDeniedError'
        ) {
          setStatus('denied');
          setErrorMessage(
            '鏡頭權限已被拒絕。請點擊網址列左側圖示允許攝影機，或切換至「模擬模式」體驗！'
          );
        } else if (
          domErr?.name === 'NotFoundError' ||
          domErr?.name === 'DevicesNotFoundError'
        ) {
          setStatus('no_device');
          setErrorMessage('未偵測到視訊鏡頭裝置，您可直接使用「模擬模式」操控角色！');
        } else {
          setStatus('error');
          setErrorMessage(
            `鏡頭被其他程式佔用或啟動失敗（${domErr?.message || '未知錯誤'}），請重試或切換鏡頭。`
          );
        }
      }
    },
    [attachStreamToVideo, ensureModelsLoaded, refreshVideoDevices, stopStream]
  );

  const switchCameraDevice = useCallback(
    (deviceId: string) => {
      startCamera(deviceId);
    },
    [startCamera]
  );

  const stopCamera = useCallback(() => {
    cameraOpIdRef.current++;
    shouldStreamRef.current = false;
    stopStream();
    setStatus('idle');
    setHasFace(false);
    setHasPose(false);
    setHasHands(false);
    setHasLowerBody(false);
    setGestureBadge(null);
    motionEnergyRef.current.baselineHipY = null;
    motionEnergyRef.current.p2BaselineHipY = null;
    trackingRef.current = createDefaultTrackingFrame();
    secondTrackingRef.current = createDefaultTrackingFrame();
  }, [stopStream]);

  const startDemoMode = useCallback(() => {
    cameraOpIdRef.current++;
    shouldStreamRef.current = false;
    stopStream();
    setErrorMessage(null);
    setDemoPose('idle');
    setStatus('demo');
    setHasFace(true);
    setHasPose(true);
    setHasHands(false);
    setHasLowerBody(bodyModeRef.current === 'full');
  }, [setDemoPose, stopStream]);

  // 自動看門狗 (Watchdog)：防止切換分頁、開啟錄影麥克風或系統休眠導致 <video> 被瀏覽器自動暫停或黑畫面
  useEffect(() => {
    if (status !== 'streaming') return;

    const healVideoPlayback = () => {
      if (!shouldStreamRef.current) return;
      const stream = streamRef.current;
      const video = videoRef.current;
      if (!stream || !video) return;

      const track = stream.getVideoTracks()[0];
      if (!stream.active || !track || track.readyState === 'ended') {
        startCamera(selectedDeviceIdRef.current || undefined);
        return;
      }

      if (video.srcObject !== stream) {
        video.srcObject = stream;
      }
      if (video.paused || video.ended) {
        video.play().catch(() => {});
      }
    };

    const watchTimer = window.setInterval(healVideoPlayback, 1500);
    const onVisChange = () => {
      if (document.visibilityState === 'visible') {
        healVideoPlayback();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      window.clearInterval(watchTimer);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [startCamera, status]);

  useEffect(() => {
    if (status !== 'streaming' && status !== 'demo') return;

    let rafId = 0;
    let lastTimestamp = performance.now();
    let lastVideoTime = -1;
    let videoStepCounter = 0;
    let fpsCounter = 0;
    let lastFpsUpdate = performance.now();
    let lastBadgeStr: string | null = null;
    let prevPoseFlag = false;
    let prevHandsFlag = false;
    let prevLowerBodyFlag = false;

    // 建立離屏 2D 緩衝畫布：將 <video> 影格先拷貝至 2D Canvas 再餵給 MediaPipe，徹底解決 Windows Chrome 硬體視訊紋理鎖死黑畫面問題！
    const stagingCanvas =
      typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (stagingCanvas) {
      stagingCanvas.width = STAGING_W;
      stagingCanvas.height = STAGING_H;
    }
    const stagingCtx = stagingCanvas
      ? stagingCanvas.getContext('2d', { willReadFrequently: false })
      : null;

    let cachedHands: {
      left: HandState;
      right: HandState;
      p2Left: HandState;
      p2Right: HandState;
      debugPoints: Point2D[][];
    } = {
      left: createEmptyHandState(0.25, 'right'),
      right: createEmptyHandState(0.75, 'left'),
      p2Left: createEmptyHandState(0.62, 'right'),
      p2Right: createEmptyHandState(0.84, 'left'),
      debugPoints: [],
    };

    type RawPoseEntry = {
      world: { x: number; y: number; z: number; visibility?: number }[];
      norm: { x: number; y: number; z: number; visibility?: number }[];
      centerX: number;
    };

    let cachedPoses: RawPoseEntry[] = [];

    const syncBadge = (l: HandState, r: HandState, lower?: LowerBodyKinematics) => {
      const nextBadge = formatGestureBadge(l, r, lower);
      if (nextBadge !== lastBadgeStr) {
        lastBadgeStr = nextBadge;
        setGestureBadge(nextBadge);
      }
      const handsVisible = l.visible || r.visible;
      if (handsVisible !== prevHandsFlag) {
        prevHandsFlag = handsVisible;
        setHasHands(handsVisible);
      }
      const lowerVisible = Boolean(lower?.tracked);
      if (lowerVisible !== prevLowerBodyFlag) {
        prevLowerBodyFlag = lowerVisible;
        setHasLowerBody(lowerVisible);
      }
    };

    const loop = (now: number) => {
      const dt = Math.min(0.1, Math.max(0.001, (now - lastTimestamp) / 1000));
      lastTimestamp = now;
      fpsCounter++;

      if (now - lastFpsUpdate >= 500) {
        const currentFps = Math.round((fpsCounter * 1000) / (now - lastFpsUpdate));
        trackingRef.current.fps = currentFps;
        setFps(currentFps);
        fpsCounter = 0;
        lastFpsUpdate = now;
      }

      if (status === 'demo') {
        const t = now / 1000;
        const pose = demoPoseRef.current;
        const currentBodyMode = bodyModeRef.current;
        const autoBlink = Math.sin(t * 1.7) > 0.96 ? 1 : 0;

        const leftDemoKin = buildDemoHandKinematics('right', pose, t);
        const rightDemoKin = buildDemoHandKinematics('left', pose, t);
        const demoLowerBody = buildDemoLowerBodyKinematics(pose, t, currentBodyMode);

        const jackHandsUp = pose === 'jumping_jack' && 0.5 - 0.5 * Math.cos(t * 5.0) > 0.32;

        const demoLeftHand: HandState =
          pose === 'both_hands_up' || jackHandsUp
            ? {
                visible: true,
                wrist: { x: 0.22, y: 0.28 + Math.sin(t * 7) * 0.03, z: 0 },
                palmScale: 0.16,
                openness: 0.95,
                isRaised: true,
                waveIntensity: 0.65,
                gesture: 'open_palm',
                basis: leftDemoKin.basis,
                fingers: leftDemoKin.fingers,
              }
            : createEmptyHandState(0.24, 'right');

        let demoRightHand: HandState = createEmptyHandState(0.76, 'left');
        if (pose === 'wave_hand') {
          demoRightHand = {
            visible: true,
            wrist: { x: 0.76 + Math.sin(t * 10) * 0.1, y: 0.34, z: 0 },
            palmScale: 0.16,
            openness: 0.95,
            isRaised: true,
            waveIntensity: 0.95,
            gesture: 'wave',
            basis: rightDemoKin.basis,
            fingers: rightDemoKin.fingers,
          };
        } else if (pose === 'both_hands_up' || jackHandsUp) {
          demoRightHand = {
            visible: true,
            wrist: { x: 0.78, y: 0.28 + Math.sin(t * 7 + 0.6) * 0.03, z: 0 },
            palmScale: 0.16,
            openness: 0.95,
            isRaised: true,
            waveIntensity: 0.65,
            gesture: 'open_palm',
            basis: rightDemoKin.basis,
            fingers: rightDemoKin.fingers,
          };
        } else if (pose === 'peace_sign' || pose === 'side_step') {
          demoRightHand = {
            visible: true,
            wrist: { x: 0.74, y: 0.38, z: 0 },
            palmScale: 0.16,
            openness: 0.55,
            isRaised: true,
            waveIntensity: 0,
            gesture: 'peace',
            basis: rightDemoKin.basis,
            fingers: rightDemoKin.fingers,
          };
        } else if (pose === 'thumbs_up') {
          demoRightHand = {
            visible: true,
            wrist: { x: 0.72, y: 0.44, z: 0 },
            palmScale: 0.16,
            openness: 0.15,
            isRaised: true,
            waveIntensity: 0,
            gesture: 'thumbs_up',
            basis: rightDemoKin.basis,
            fingers: rightDemoKin.fingers,
          };
        } else if (pose === 'ok_sign') {
          demoRightHand = {
            visible: true,
            wrist: { x: 0.74, y: 0.39, z: 0 },
            palmScale: 0.16,
            openness: 0.65,
            isRaised: true,
            waveIntensity: 0,
            gesture: 'ok_sign',
            basis: rightDemoKin.basis,
            fingers: rightDemoKin.fingers,
          };
        } else if (pose === 'fist_cheer') {
          demoRightHand = {
            visible: true,
            wrist: { x: 0.72, y: 0.38 + Math.sin(t * 8) * 0.03, z: 0 },
            palmScale: 0.16,
            openness: 0.08,
            isRaised: true,
            waveIntensity: 0,
            gesture: 'fist',
            basis: rightDemoKin.basis,
            fingers: rightDemoKin.fingers,
          };
        }

        const isCheerPose =
          pose === 'peace_sign' ||
          pose === 'thumbs_up' ||
          pose === 'ok_sign' ||
          pose === 'fist_cheer' ||
          pose === 'both_hands_up' ||
          pose === 'wave_hand' ||
          pose === 'jumping_jack' ||
          pose === 'side_step';

        const demoPitch =
          pose === 'polite_nod'
            ? -0.22 + Math.sin(t * 10) * 0.2
            : pose === 'brow_up'
            ? 0.14
            : Math.sin(t * 1.4) * 0.04;
        const demoRoll =
          pose === 'tilt_left'
            ? -0.38
            : pose === 'tilt_right'
            ? 0.38
            : pose === 'peace_sign'
            ? 0.12
            : Math.sin(t * 1.1) * 0.05;

        const target: TrackingFrame = {
          hasFace: true,
          expressions: {
            blinkLeft:
              pose === 'wink_left'
                ? 1
                : pose === 'wink_right'
                ? 0
                : pose === 'big_laugh'
                ? 0.35
                : autoBlink,
            blinkRight:
              pose === 'wink_right'
                ? 1
                : pose === 'wink_left'
                ? 0
                : pose === 'big_laugh'
                ? 0.35
                : autoBlink,
            mouthOpen:
              pose === 'mouth_open'
                ? 0.92
                : pose === 'big_laugh' || pose === 'both_hands_up'
                ? 0.55
                : pose === 'brow_up'
                ? 0.32
                : 0.04,
            mouthSmile:
              pose === 'big_laugh'
                ? 0.95
                : isCheerPose || pose === 'wink_left' || pose === 'wink_right'
                ? 0.52
                : 0.22,
            mouthPucker: 0,
            mouthOh: pose === 'brow_up' ? 0.35 : 0,
            mouthIh: pose === 'big_laugh' ? 0.25 : 0,
            browUp:
              pose === 'brow_up'
                ? 0.92
                : pose === 'mouth_open' || pose === 'big_laugh' || isCheerPose
                ? 0.42
                : 0.1,
            browDown: 0,
            eyeGazeX: 0,
            eyeGazeY: 0,
          },
          head: {
            pitch: demoPitch,
            yaw: Math.sin(t * 0.9) * 0.08,
            roll: demoRoll,
          },
          headPosition: {
            x: Math.sin(t * 1.1) * 0.02,
            y: Math.sin(t * 2.2) * 0.01,
            z: 0,
          },
          torso: {
            hasPose: true,
            pitch: pose === 'polite_nod' ? -0.18 : pose === 'squat' ? -0.16 : 0,
            yaw: Math.sin(t * 0.9) * 0.05,
            roll: demoRoll * 0.4,
          },
          leftArm: leftDemoKin.arm,
          rightArm: rightDemoKin.arm,
          lowerBody: demoLowerBody,
          nodIntensity: pose === 'polite_nod' ? 0.95 : 0,
          leftHand: demoLeftHand,
          rightHand: demoRightHand,
          debugFacePoints: [],
          debugPosePoints: [],
          debugHandsPoints: [],
          fps: trackingRef.current.fps,
        };

        syncBadge(demoLeftHand, demoRightHand, demoLowerBody);
        trackingRef.current = smoothTrackingFrame(trackingRef.current, target, dt);

        // 雙人同台模擬模式：搭檔同學同步呈現互補／合拍主持動作！
        if (duetModeRef.current) {
          const t2 = t + 0.45;
          const partnerPose: DemoPoseKey =
            pose === 'peace_sign'
              ? 'thumbs_up'
              : pose === 'thumbs_up'
              ? 'peace_sign'
              : pose === 'idle'
              ? 'wave_hand'
              : pose;
          const p2LeftKin = buildDemoHandKinematics('right', partnerPose, t2);
          const p2RightKin = buildDemoHandKinematics('left', partnerPose, t2);
          const p2Lower = buildDemoLowerBodyKinematics(partnerPose, t2, currentBodyMode);
          const p2HandR: HandState =
            partnerPose === 'thumbs_up' || partnerPose === 'peace_sign' || partnerPose === 'wave_hand'
              ? {
                  visible: true,
                  wrist: { x: 0.75, y: 0.36, z: 0 },
                  palmScale: 0.16,
                  openness: partnerPose === 'wave_hand' ? 0.95 : 0.45,
                  isRaised: true,
                  waveIntensity: partnerPose === 'wave_hand' ? 0.85 : 0,
                  gesture:
                    partnerPose === 'thumbs_up'
                      ? 'thumbs_up'
                      : partnerPose === 'peace_sign'
                      ? 'peace'
                      : 'wave',
                  basis: p2RightKin.basis,
                  fingers: p2RightKin.fingers,
                }
              : demoRightHand;
          const partnerTarget: TrackingFrame = {
            ...target,
            expressions: {
              ...target.expressions,
              blinkLeft: Math.sin(t2 * 1.55) > 0.96 ? 1 : 0,
              blinkRight: Math.sin(t2 * 1.55) > 0.96 ? 1 : 0,
              mouthSmile: Math.max(0.45, target.expressions.mouthSmile),
            },
            head: {
              pitch: Math.sin(t2 * 1.3) * 0.05,
              yaw: -Math.sin(t2 * 0.85) * 0.09,
              roll: -demoRoll * 0.65,
            },
            leftArm: p2LeftKin.arm,
            rightArm: p2RightKin.arm,
            lowerBody: p2Lower,
            leftHand: demoLeftHand,
            rightHand: p2HandR,
          };
          secondTrackingRef.current = smoothTrackingFrame(
            secondTrackingRef.current,
            partnerTarget,
            dt
          );
        }

        rafId = requestAnimationFrame(loop);
        return;
      }

      // === 真實攝影機即時 1:1 動捕推論（含異常防護，絕不因單幀錯誤中斷迴圈） ===
      const video = videoRef.current;
      const faceLandmarker = faceLandmarkerRef.current;
      const handLandmarker = handLandmarkerRef.current;
      const poseLandmarker = poseLandmarkerRef.current;

      if (
        video &&
        faceLandmarker &&
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        video.videoHeight > 0 &&
        video.currentTime !== lastVideoTime
      ) {
        if (video.paused && shouldStreamRef.current) {
          video.play().catch(() => {});
        }

        lastVideoTime = video.currentTime;
        videoStepCounter++;
        const isMirror = mirrorRef.current;
        const sens = sensitivityRef.current;
        const currentBodyMode = bodyModeRef.current;
        const isDuet = duetModeRef.current;

        try {
          // 將硬體視訊幀複製一次到 2D Staging Canvas，供後續推論安全讀取
          let inferenceSource: HTMLCanvasElement | HTMLVideoElement = video;
          if (stagingCanvas && stagingCtx) {
            stagingCtx.drawImage(video, 0, 0, STAGING_W, STAGING_H);
            inferenceSource = stagingCanvas;
          }

          const mpTimestamp = Math.max(
            globalMpTimestampRef.current + 1,
            Math.round(performance.now())
          );
          globalMpTimestampRef.current = mpTimestamp;

          // 1. 每幀臉部五官、眼球視線與頭部 3D 追蹤（雙人模式下最多同時偵測 2 張臉）
          const faceResult = faceLandmarker.detectForVideo(inferenceSource, mpTimestamp);

          // 2. 全身模式下每幀執行 PoseLandmarker；半身模式維持奇數幀節能推論（雙人模式下最多 2 組骨架）
          if (
            poseLandmarker &&
            (currentBodyMode === 'full' || videoStepCounter % 2 === 1 || cachedPoses.length === 0)
          ) {
            try {
              const poseResult = poseLandmarker.detectForVideo(inferenceSource, mpTimestamp);
              const nextPoses: RawPoseEntry[] = [];
              const countP = Math.min(
                poseResult.landmarks?.length ?? 0,
                poseResult.worldLandmarks?.length ?? 0
              );
              for (let i = 0; i < countP; i++) {
                const nLm = poseResult.landmarks[i];
                const wLm = poseResult.worldLandmarks[i];
                if (nLm && wLm && nLm.length >= 17) {
                  const rawMidX = ((nLm[11]?.x ?? 0.5) + (nLm[12]?.x ?? 0.5)) * 0.5;
                  const centerX = isMirror ? 1 - rawMidX : rawMidX;
                  nextPoses.push({ world: wLm, norm: nLm, centerX });
                }
              }
              nextPoses.sort((a, b) => a.centerX - b.centerX);
              cachedPoses = nextPoses;
            } catch {
              // 忽略單幀 Pose 推論異常
            }
          }

          // 計算雙人左右分界線 splitX（單人時為 1.0 全畫面歸主角；雙人時以兩人中心或畫面中線 0.5 切分）
          let p1Pose: RawPoseEntry | undefined;
          let p2Pose: RawPoseEntry | undefined;
          if (!isDuet) {
            p1Pose = cachedPoses[0];
          } else if (cachedPoses.length >= 2) {
            p1Pose = cachedPoses[0];
            p2Pose = cachedPoses[1];
          } else if (cachedPoses.length === 1) {
            if (cachedPoses[0].centerX < 0.52) {
              p1Pose = cachedPoses[0];
            } else {
              p2Pose = cachedPoses[0];
            }
          }
          const splitX =
            isDuet && p1Pose && p2Pose
              ? clamp((p1Pose.centerX + p2Pose.centerX) * 0.5, 0.35, 0.65)
              : 0.5;

          // 3. 偶數幀執行雙手 HandLandmarker（雙人模式最多 4 隻手自動分配給左／右兩位同學）
          if (handLandmarker && videoStepCounter % 2 === 0) {
            try {
              const handResult = handLandmarker.detectForVideo(inferenceSource, mpTimestamp);
              const p1Anchor = isDuet ? 0.28 : 0.5;
              const p2Anchor = 0.72;
              const nextLeft = createEmptyHandState(p1Anchor - 0.14, 'right');
              const nextRight = createEmptyHandState(p1Anchor + 0.14, 'left');
              const nextP2Left = createEmptyHandState(p2Anchor - 0.12, 'right');
              const nextP2Right = createEmptyHandState(p2Anchor + 0.12, 'left');
              const debugHands: Point2D[][] = [];

              const me = motionEnergyRef.current;
              me.leftWave = Math.max(0, me.leftWave - dt * 1.8);
              me.rightWave = Math.max(0, me.rightWave - dt * 1.8);
              me.p2LeftWave = Math.max(0, me.p2LeftWave - dt * 1.8);
              me.p2RightWave = Math.max(0, me.p2RightWave - dt * 1.8);

              if (handResult.landmarks && handResult.landmarks.length > 0) {
                const rawDetected = handResult.landmarks.map((lm, idx) => {
                  const worldLm = handResult.worldLandmarks?.[idx];
                  const mappedPts = lm.map((p) => ({
                    x: isMirror ? 1 - p.x : p.x,
                    y: p.y,
                  }));
                  debugHands.push(mappedPts);
                  const wristScreenX = isMirror ? 1 - lm[0].x : lm[0].x;
                  return { lm, worldLm, wristScreenX, wristY: lm[0].y, wristZ: lm[0].z };
                });

                const assignGroupHands = (
                  group: typeof rawDetected,
                  targetLeft: HandState,
                  targetRight: HandState,
                  poseEntry: RawPoseEntry | undefined,
                  anchorX: number,
                  isP2: boolean
                ) => {
                  if (group.length === 0) {
                    if (isP2) {
                      me.p2LeftPrevX = null;
                      me.p2RightPrevX = null;
                    } else {
                      me.leftPrevX = null;
                      me.rightPrevX = null;
                    }
                    return;
                  }

                  let poseLW: Point2D | null = null;
                  let poseRW: Point2D | null = null;
                  if (poseEntry && poseEntry.norm.length >= 17) {
                    const lw = poseEntry.norm[isMirror ? 15 : 16];
                    const rw = poseEntry.norm[isMirror ? 16 : 15];
                    if (lw && (lw.visibility ?? 0) > 0.35) {
                      poseLW = { x: isMirror ? 1 - lw.x : lw.x, y: lw.y };
                    }
                    if (rw && (rw.visibility ?? 0) > 0.35) {
                      poseRW = { x: isMirror ? 1 - rw.x : rw.x, y: rw.y };
                    }
                  }

                  const applyOne = (item: (typeof rawDetected)[number], side: 'left' | 'right') => {
                    const isRaised = item.wristY < 0.96;
                    const prevXKey = isP2
                      ? side === 'left'
                        ? 'p2LeftPrevX'
                        : 'p2RightPrevX'
                      : side === 'left'
                      ? 'leftPrevX'
                      : 'rightPrevX';
                    const waveKey = isP2
                      ? side === 'left'
                        ? 'p2LeftWave'
                        : 'p2RightWave'
                      : side === 'left'
                      ? 'leftWave'
                      : 'rightWave';

                    const prevXVal = me[prevXKey];
                    if (prevXVal !== null) {
                      const speed =
                        Math.abs(item.wristScreenX - prevXVal) / Math.max(0.016, dt * 2);
                      if (isRaised && speed > 0.22) {
                        me[waveKey] = clamp(me[waveKey] + speed * 0.42, 0, 1);
                      }
                    }
                    me[prevXKey] = item.wristScreenX;

                    const { gesture, openness, palmScale } = classifyHandGesture(
                      item.lm,
                      me[waveKey]
                    );
                    const vrmSide = side === 'left' ? 'right' : 'left';
                    const { basis, fingers } = solveHandOrientationAndFingers(
                      item.worldLm,
                      item.lm,
                      vrmSide,
                      isMirror
                    );
                    Object.assign(side === 'left' ? targetLeft : targetRight, {
                      visible: true,
                      wrist: { x: item.wristScreenX, y: item.wristY, z: item.wristZ },
                      palmScale,
                      openness,
                      isRaised,
                      waveIntensity: me[waveKey],
                      gesture,
                      basis,
                      fingers,
                    });
                  };

                  if (group.length >= 2) {
                    const sorted = [...group].sort((a, b) => a.wristScreenX - b.wristScreenX);
                    applyOne(sorted[0], 'left');
                    applyOne(sorted[sorted.length - 1], 'right');
                  } else {
                    const single = group[0];
                    const pt = { x: single.wristScreenX, y: single.wristY };
                    let chosen: 'left' | 'right' | null = null;
                    if (poseLW && poseRW) {
                      const dL = dist2D(pt, poseLW);
                      const dR = dist2D(pt, poseRW);
                      if (Math.min(dL, dR) < 0.24 && Math.abs(dL - dR) > 0.035) {
                        chosen = dL < dR ? 'left' : 'right';
                      }
                    }
                    if (!chosen) {
                      const margin = isDuet ? 0.04 : 0.08;
                      if (single.wristScreenX < anchorX - margin) {
                        chosen = 'left';
                      } else if (single.wristScreenX > anchorX + margin) {
                        chosen = 'right';
                      } else {
                        chosen = isP2 ? me.p2PrevSingleSide : me.prevSingleSide;
                      }
                    }
                    if (isP2) me.p2PrevSingleSide = chosen;
                    else me.prevSingleSide = chosen;
                    applyOne(single, chosen);
                  }
                };

                if (!isDuet) {
                  assignGroupHands(rawDetected, nextLeft, nextRight, p1Pose, 0.5, false);
                } else {
                  const p1Hands = rawDetected.filter((h) => h.wristScreenX < splitX);
                  const p2Hands = rawDetected.filter((h) => h.wristScreenX >= splitX);
                  assignGroupHands(p1Hands, nextLeft, nextRight, p1Pose, 0.28, false);
                  assignGroupHands(p2Hands, nextP2Left, nextP2Right, p2Pose, 0.72, true);
                }
              } else {
                me.leftPrevX = null;
                me.rightPrevX = null;
                me.p2LeftPrevX = null;
                me.p2RightPrevX = null;
              }

              cachedHands = {
                left: nextLeft,
                right: nextRight,
                p2Left: nextP2Left,
                p2Right: nextP2Right,
                debugPoints: debugHands,
              };
            } catch {
              // 忽略單幀 Hand 推論異常
            }
          }

          // 4. 融合上半身／全身 Pose 與雙手 IK，並在全身模式下偵測向上跳躍離地高度
          const applyJumpDetection = (
            poseEntry: RawPoseEntry | undefined,
            lowerBody: LowerBodyKinematics,
            baselineKey: 'baselineHipY' | 'p2BaselineHipY'
          ) => {
            if (currentBodyMode === 'full' && poseEntry && poseEntry.norm.length >= 25) {
              const s11 = poseEntry.norm[11];
              const s12 = poseEntry.norm[12];
              const h23 = poseEntry.norm[23];
              const h24 = poseEntry.norm[24];
              if (
                (s11?.visibility ?? 0) > 0.35 &&
                (s12?.visibility ?? 0) > 0.35 &&
                (h23?.visibility ?? 0) > 0.35 &&
                (h24?.visibility ?? 0) > 0.35
              ) {
                const shoulderScreenY = (s11.y + s12.y) * 0.5;
                const hipScreenY = (h23.y + h24.y) * 0.5;
                const torsoScreenH = Math.max(0.11, hipScreenY - shoulderScreenY);
                const me = motionEnergyRef.current;
                const baseVal = me[baselineKey];

                if (baseVal === null) {
                  me[baselineKey] = hipScreenY;
                } else if (lowerBody.crouchRatio < 0.085) {
                  const adaptRate =
                    hipScreenY >= baseVal - 0.015 * torsoScreenH ? 2.4 : 0.55;
                  me[baselineKey] =
                    baseVal + (hipScreenY - baseVal) * Math.min(1, dt * adaptRate);
                }

                const updatedBase = me[baselineKey] ?? hipScreenY;
                const riseRatio = (updatedBase - hipScreenY) / torsoScreenH;
                if (riseRatio > 0.11 && lowerBody.crouchRatio < 0.18) {
                  const jumpVal = clamp((riseRatio - 0.11) * 0.55 * sens, 0, 0.28);
                  lowerBody.jumpOffset = jumpVal;
                  if (jumpVal > 0.045) {
                    lowerBody.leftLeg.isPlanted = false;
                    lowerBody.rightLeg.isPlanted = false;
                  }
                }
              }
            } else {
              motionEnergyRef.current[baselineKey] = null;
            }
          };

          const p1Anchor = isDuet ? 0.28 : 0.5;
          const poseKinematics = solvePoseTorsoAndArms(
            p1Pose?.world,
            p1Pose?.norm,
            isMirror,
            cachedHands.left,
            cachedHands.right,
            currentBodyMode,
            p1Anchor
          );
          applyJumpDetection(p1Pose, poseKinematics.lowerBody, 'baselineHipY');

          const p2PoseKinematics = isDuet
            ? solvePoseTorsoAndArms(
                p2Pose?.world,
                p2Pose?.norm,
                isMirror,
                cachedHands.p2Left,
                cachedHands.p2Right,
                currentBodyMode,
                0.72
              )
            : null;
          if (p2PoseKinematics) {
            applyJumpDetection(p2Pose, p2PoseKinematics.lowerBody, 'p2BaselineHipY');
          }

          syncBadge(
            cachedHands.left.visible ? cachedHands.left : cachedHands.p2Left,
            cachedHands.right.visible ? cachedHands.right : cachedHands.p2Right,
            poseKinematics.lowerBody.tracked
              ? poseKinematics.lowerBody
              : p2PoseKinematics?.lowerBody
          );

          const anyPose =
            poseKinematics.torso.hasPose || Boolean(p2PoseKinematics?.torso.hasPose);
          if (anyPose !== prevPoseFlag) {
            prevPoseFlag = anyPose;
            setHasPose(anyPose);
          }

          // 5. 解析單人或雙人臉部五官與頭部姿態
          const rawFaces = (faceResult.faceLandmarks ?? [])
            .map((fLm, idx) => ({
              lm: fLm,
              categories: faceResult.faceBlendshapes?.[idx]?.categories,
              matrixData: faceResult.facialTransformationMatrixes?.[idx]?.data,
              screenX: isMirror ? 1 - (fLm[1]?.x ?? 0.5) : fLm[1]?.x ?? 0.5,
            }))
            .filter((f) => f.lm && f.lm.length >= 468)
            .sort((a, b) => a.screenX - b.screenX);

          let p1Face: (typeof rawFaces)[number] | undefined;
          let p2Face: (typeof rawFaces)[number] | undefined;
          if (!isDuet) {
            p1Face = rawFaces[0];
          } else if (rawFaces.length >= 2) {
            p1Face = rawFaces[0];
            p2Face = rawFaces[1];
          } else if (rawFaces.length === 1) {
            if (rawFaces[0].screenX < splitX + 0.02) {
              p1Face = rawFaces[0];
            } else {
              p2Face = rawFaces[0];
            }
          }

          const anyFaceDetected = Boolean(p1Face || p2Face);
          if (anyFaceDetected !== trackingRef.current.hasFace) {
            setHasFace(anyFaceDetected);
          }

          const me = motionEnergyRef.current;
          const p1NodObj = { prevPitch: me.prevPitch, nodEnergy: me.nodEnergy };
          const p1Extracted = p1Face
            ? extractFaceDataFromLandmarks(
                p1Face.lm,
                p1Face.categories,
                p1Face.matrixData,
                isMirror,
                sens,
                p1Anchor,
                p1NodObj,
                dt
              )
            : null;
          me.prevPitch = p1NodObj.prevPitch;
          me.nodEnergy = p1NodObj.nodEnergy;

          const p2NodObj = { prevPitch: me.p2PrevPitch, nodEnergy: me.p2NodEnergy };
          const p2Extracted =
            isDuet && p2Face
              ? extractFaceDataFromLandmarks(
                  p2Face.lm,
                  p2Face.categories,
                  p2Face.matrixData,
                  isMirror,
                  sens,
                  0.72,
                  p2NodObj,
                  dt
                )
              : null;
          me.p2PrevPitch = p2NodObj.prevPitch;
          me.p2NodEnergy = p2NodObj.nodEnergy;

          const combinedDebugFaces: Point2D[] = [
            ...(p1Extracted?.debugFacePoints ?? []),
            ...(p2Extracted?.debugFacePoints ?? []),
          ];

          if (p1Extracted) {
            const targetFrame: TrackingFrame = {
              hasFace: true,
              expressions: p1Extracted.expressions,
              head: p1Extracted.head,
              headPosition: p1Extracted.headPosition,
              torso: poseKinematics.torso,
              leftArm: poseKinematics.leftArm,
              rightArm: poseKinematics.rightArm,
              lowerBody: poseKinematics.lowerBody,
              nodIntensity: p1Extracted.nodIntensity,
              leftHand: cachedHands.left,
              rightHand: cachedHands.right,
              debugFacePoints: combinedDebugFaces,
              debugPosePoints: poseKinematics.debugPosePoints,
              debugHandsPoints: cachedHands.debugPoints,
              fps: trackingRef.current.fps,
            };
            trackingRef.current = smoothTrackingFrame(trackingRef.current, targetFrame, dt);
          } else {
            const idleFallback = createDefaultTrackingFrame();
            idleFallback.hasFace = anyFaceDetected;
            idleFallback.fps = trackingRef.current.fps;
            idleFallback.torso = poseKinematics.torso.hasPose
              ? poseKinematics.torso
              : createNeutralTorsoKinematics();
            idleFallback.leftArm = poseKinematics.leftArm;
            idleFallback.rightArm = poseKinematics.rightArm;
            idleFallback.lowerBody = poseKinematics.lowerBody;
            idleFallback.leftHand = cachedHands.left;
            idleFallback.rightHand = cachedHands.right;
            idleFallback.debugFacePoints = combinedDebugFaces;
            idleFallback.debugPosePoints = poseKinematics.debugPosePoints;
            idleFallback.debugHandsPoints = cachedHands.debugPoints;
            trackingRef.current = smoothTrackingFrame(trackingRef.current, idleFallback, dt);
          }

          if (isDuet && p2PoseKinematics) {
            if (p2Extracted) {
              const p2Target: TrackingFrame = {
                hasFace: true,
                expressions: p2Extracted.expressions,
                head: p2Extracted.head,
                headPosition: p2Extracted.headPosition,
                torso: p2PoseKinematics.torso,
                leftArm: p2PoseKinematics.leftArm,
                rightArm: p2PoseKinematics.rightArm,
                lowerBody: p2PoseKinematics.lowerBody,
                nodIntensity: p2Extracted.nodIntensity,
                leftHand: cachedHands.p2Left,
                rightHand: cachedHands.p2Right,
                debugFacePoints: [],
                debugPosePoints: p2PoseKinematics.debugPosePoints,
                debugHandsPoints: [],
                fps: trackingRef.current.fps,
              };
              secondTrackingRef.current = smoothTrackingFrame(
                secondTrackingRef.current,
                p2Target,
                dt
              );
            } else {
              const p2Idle = createDefaultTrackingFrame();
              p2Idle.fps = trackingRef.current.fps;
              p2Idle.torso = p2PoseKinematics.torso.hasPose
                ? p2PoseKinematics.torso
                : createNeutralTorsoKinematics();
              p2Idle.leftArm = p2PoseKinematics.leftArm;
              p2Idle.rightArm = p2PoseKinematics.rightArm;
              p2Idle.lowerBody = p2PoseKinematics.lowerBody;
              p2Idle.leftHand = cachedHands.p2Left;
              p2Idle.rightHand = cachedHands.p2Right;
              p2Idle.debugPosePoints = p2PoseKinematics.debugPosePoints;
              secondTrackingRef.current = smoothTrackingFrame(
                secondTrackingRef.current,
                p2Idle,
                dt
              );
            }
          }
        } catch {
          // 單幀 MediaPipe / WebGL 異常保護：確保 requestAnimationFrame 迴圈永遠持續運作不卡死
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [status]);

  useEffect(() => {
    return () => {
      shouldStreamRef.current = false;
      stopStream();
      faceLandmarkerRef.current?.close();
      handLandmarkerRef.current?.close();
      poseLandmarkerRef.current?.close();
    };
  }, [stopStream]);

  return {
    videoRef,
    trackingRef,
    secondTrackingRef,
    status,
    errorMessage,
    fps,
    hasFace,
    hasPose,
    hasHands,
    hasLowerBody,
    gestureBadge,
    demoPose,
    devices,
    selectedDeviceId,
    setDemoPose,
    startCamera,
    switchCameraDevice,
    stopCamera,
    startDemoMode,
  };
}
