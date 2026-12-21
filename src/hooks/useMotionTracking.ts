'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { FaceLandmarker, HandLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision';
import {
  BodyTrackingMode,
  CameraStatus,
  DemoPoseKey,
  HandGesture,
  HandState,
  LowerBodyKinematics,
  Point2D,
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

interface UseMotionTrackingOptions {
  mirror: boolean;
  sensitivity: number;
  bodyMode?: BodyTrackingMode;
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

  const motionEnergyRef = useRef<{
    leftPrevX: number | null;
    rightPrevX: number | null;
    leftWave: number;
    rightWave: number;
    prevPitch: number | null;
    nodEnergy: number;
    prevSingleSide: 'left' | 'right';
    baselineHipY: number | null;
  }>({
    leftPrevX: null,
    rightPrevX: null,
    leftWave: 0,
    rightWave: 0,
    prevPitch: null,
    nodEnergy: 0,
    prevSingleSide: 'right',
    baselineHipY: null,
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

      const createFace = async (delegate: 'GPU' | 'CPU') =>
        FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
        });

      const createHand = async (delegate: 'GPU' | 'CPU') =>
        HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate },
          runningMode: 'VIDEO',
          numHands: 2,
        });

      const createPose = async (delegate: 'GPU' | 'CPU') =>
        PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate },
          runningMode: 'VIDEO',
          numPoses: 1,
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
    trackingRef.current = createDefaultTrackingFrame();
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
      debugPoints: Point2D[][];
    } = {
      left: createEmptyHandState(0.25, 'right'),
      right: createEmptyHandState(0.75, 'left'),
      debugPoints: [],
    };

    let cachedPose: {
      world: { x: number; y: number; z: number; visibility?: number }[] | undefined;
      norm: { x: number; y: number; z: number; visibility?: number }[] | undefined;
    } = {
      world: undefined,
      norm: undefined,
    };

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

          // 1. 每幀臉部五官、眼球視線與頭部 3D 追蹤
          const faceResult = faceLandmarker.detectForVideo(inferenceSource, mpTimestamp);

          // 2. 全身模式下每幀執行 PoseLandmarker 以即時捕捉深蹲／踢腿／跳躍；半身模式維持奇數幀節能推論
          if (
            poseLandmarker &&
            (currentBodyMode === 'full' || videoStepCounter % 2 === 1 || !cachedPose.norm)
          ) {
            try {
              const poseResult = poseLandmarker.detectForVideo(inferenceSource, mpTimestamp);
              if (poseResult.landmarks?.[0] && poseResult.worldLandmarks?.[0]) {
                cachedPose = {
                  world: poseResult.worldLandmarks[0],
                  norm: poseResult.landmarks[0],
                };
              } else {
                cachedPose = { world: undefined, norm: undefined };
              }
            } catch {
              // 忽略單幀 Pose 推論異常
            }
          }

          // 3. 偶數幀執行雙手 HandLandmarker
          if (handLandmarker && videoStepCounter % 2 === 0) {
            try {
              const handResult = handLandmarker.detectForVideo(inferenceSource, mpTimestamp);
              const nextLeft = createEmptyHandState(0.24, 'right');
              const nextRight = createEmptyHandState(0.76, 'left');
              const debugHands: Point2D[][] = [];

              const me = motionEnergyRef.current;
              me.leftWave = Math.max(0, me.leftWave - dt * 1.8);
              me.rightWave = Math.max(0, me.rightWave - dt * 1.8);

              let poseLeftWristScreen: Point2D | null = null;
              let poseRightWristScreen: Point2D | null = null;
              if (cachedPose.norm && cachedPose.norm.length >= 17) {
                const lwIdx = isMirror ? 15 : 16;
                const rwIdx = isMirror ? 16 : 15;
                const lw = cachedPose.norm[lwIdx];
                const rw = cachedPose.norm[rwIdx];
                if (lw && (lw.visibility ?? 0) > 0.35) {
                  poseLeftWristScreen = { x: isMirror ? 1 - lw.x : lw.x, y: lw.y };
                }
                if (rw && (rw.visibility ?? 0) > 0.35) {
                  poseRightWristScreen = { x: isMirror ? 1 - rw.x : rw.x, y: rw.y };
                }
              }

              if (handResult.landmarks && handResult.landmarks.length > 0) {
                const count = handResult.landmarks.length;

                const rawDetected = handResult.landmarks.map((lm, idx) => {
                  const worldLm = handResult.worldLandmarks?.[idx];
                  const mappedPts = lm.map((p) => ({
                    x: isMirror ? 1 - p.x : p.x,
                    y: p.y,
                  }));
                  debugHands.push(mappedPts);
                  const wristScreenX = isMirror ? 1 - lm[0].x : lm[0].x;
                  const wristY = lm[0].y;
                  const wristZ = lm[0].z;
                  return { lm, worldLm, wristScreenX, wristY, wristZ };
                });

                const assignHandToSide = (
                  item: (typeof rawDetected)[number],
                  screenSide: 'left' | 'right'
                ) => {
                  const isRaised = item.wristY < 0.96;
                  if (screenSide === 'left') {
                    if (me.leftPrevX !== null) {
                      const speed =
                        Math.abs(item.wristScreenX - me.leftPrevX) / Math.max(0.016, dt * 2);
                      if (isRaised && speed > 0.22) {
                        me.leftWave = clamp(me.leftWave + speed * 0.42, 0, 1);
                      }
                    }
                    me.leftPrevX = item.wristScreenX;
                    const { gesture, openness, palmScale } = classifyHandGesture(
                      item.lm,
                      me.leftWave
                    );
                    const { basis, fingers } = solveHandOrientationAndFingers(
                      item.worldLm,
                      item.lm,
                      'right',
                      isMirror
                    );
                    Object.assign(nextLeft, {
                      visible: true,
                      wrist: { x: item.wristScreenX, y: item.wristY, z: item.wristZ },
                      palmScale,
                      openness,
                      isRaised,
                      waveIntensity: me.leftWave,
                      gesture,
                      basis,
                      fingers,
                    });
                  } else {
                    if (me.rightPrevX !== null) {
                      const speed =
                        Math.abs(item.wristScreenX - me.rightPrevX) / Math.max(0.016, dt * 2);
                      if (isRaised && speed > 0.22) {
                        me.rightWave = clamp(me.rightWave + speed * 0.42, 0, 1);
                      }
                    }
                    me.rightPrevX = item.wristScreenX;
                    const { gesture, openness, palmScale } = classifyHandGesture(
                      item.lm,
                      me.rightWave
                    );
                    const { basis, fingers } = solveHandOrientationAndFingers(
                      item.worldLm,
                      item.lm,
                      'left',
                      isMirror
                    );
                    Object.assign(nextRight, {
                      visible: true,
                      wrist: { x: item.wristScreenX, y: item.wristY, z: item.wristZ },
                      palmScale,
                      openness,
                      isRaised,
                      waveIntensity: me.rightWave,
                      gesture,
                      basis,
                      fingers,
                    });
                  }
                };

                if (count >= 2) {
                  const sorted = [...rawDetected].sort((a, b) => a.wristScreenX - b.wristScreenX);
                  assignHandToSide(sorted[0], 'left');
                  assignHandToSide(sorted[sorted.length - 1], 'right');
                } else {
                  const single = rawDetected[0];
                  const pt = { x: single.wristScreenX, y: single.wristY };
                  let chosenSide: 'left' | 'right' | null = null;

                  if (poseLeftWristScreen && poseRightWristScreen) {
                    const dL = dist2D(pt, poseLeftWristScreen);
                    const dR = dist2D(pt, poseRightWristScreen);
                    if (Math.min(dL, dR) < 0.24 && Math.abs(dL - dR) > 0.04) {
                      chosenSide = dL < dR ? 'left' : 'right';
                    }
                  }

                  if (!chosenSide) {
                    if (single.wristScreenX < 0.42) {
                      chosenSide = 'left';
                    } else if (single.wristScreenX > 0.58) {
                      chosenSide = 'right';
                    } else {
                      chosenSide = me.prevSingleSide;
                    }
                  }

                  me.prevSingleSide = chosenSide;
                  assignHandToSide(single, chosenSide);
                }
              } else {
                me.leftPrevX = null;
                me.rightPrevX = null;
              }

              cachedHands = {
                left: nextLeft,
                right: nextRight,
                debugPoints: debugHands,
              };
            } catch {
              // 忽略單幀 Hand 推論異常
            }
          }

          // 4. 融合上半身／全身 Pose 與雙手 IK，並在全身模式下偵測向上跳躍離地高度
          const poseKinematics = solvePoseTorsoAndArms(
            cachedPose.world,
            cachedPose.norm,
            isMirror,
            cachedHands.left,
            cachedHands.right,
            currentBodyMode
          );

          if (currentBodyMode === 'full' && cachedPose.norm && cachedPose.norm.length >= 25) {
            const s11 = cachedPose.norm[11];
            const s12 = cachedPose.norm[12];
            const h23 = cachedPose.norm[23];
            const h24 = cachedPose.norm[24];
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

              if (me.baselineHipY === null) {
                me.baselineHipY = hipScreenY;
              } else if (poseKinematics.lowerBody.crouchRatio < 0.085) {
                // 深蹲期間鎖定站立基準高度，避免深蹲起立誤判為跳躍；站直時平滑校正基準線
                const adaptRate =
                  hipScreenY >= me.baselineHipY - 0.015 * torsoScreenH ? 2.4 : 0.55;
                me.baselineHipY +=
                  (hipScreenY - me.baselineHipY) * Math.min(1, dt * adaptRate);
              }

              const riseRatio = (me.baselineHipY - hipScreenY) / torsoScreenH;
              if (riseRatio > 0.11 && poseKinematics.lowerBody.crouchRatio < 0.18) {
                const jumpVal = clamp((riseRatio - 0.11) * 0.55 * sens, 0, 0.28);
                poseKinematics.lowerBody.jumpOffset = jumpVal;
                if (jumpVal > 0.045) {
                  poseKinematics.lowerBody.leftLeg.isPlanted = false;
                  poseKinematics.lowerBody.rightLeg.isPlanted = false;
                }
              }
            }
          } else {
            motionEnergyRef.current.baselineHipY = null;
          }

          syncBadge(cachedHands.left, cachedHands.right, poseKinematics.lowerBody);

          if (poseKinematics.torso.hasPose !== prevPoseFlag) {
            prevPoseFlag = poseKinematics.torso.hasPose;
            setHasPose(poseKinematics.torso.hasPose);
          }

          const lm = faceResult.faceLandmarks?.[0];
          if (lm && lm.length >= 468) {
            if (!trackingRef.current.hasFace) {
              setHasFace(true);
            }

            const shapes: Record<string, number> = {};
            const categories = faceResult.faceBlendshapes?.[0]?.categories;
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

            const matrixData = faceResult.facialTransformationMatrixes?.[0]?.data;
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

            const me = motionEnergyRef.current;
            me.nodEnergy = Math.max(0, me.nodEnergy - dt * 1.4);
            if (me.prevPitch !== null) {
              const pitchVel = Math.abs(finalPitch - me.prevPitch) / Math.max(0.016, dt);
              if (pitchVel > 0.45) {
                me.nodEnergy = clamp(me.nodEnergy + pitchVel * 0.25, 0, 1);
              }
            }
            if (finalPitch < -0.18) {
              me.nodEnergy = clamp(me.nodEnergy + dt * 1.8, 0, 1);
            }
            me.prevPitch = finalPitch;

            const debugFacePoints: Point2D[] = DEBUG_FACE_INDICES.map((idx) => ({
              x: isMirror ? 1 - lm[idx].x : lm[idx].x,
              y: lm[idx].y,
            }));

            const targetFrame: TrackingFrame = {
              hasFace: true,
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
                x: clamp((eyeMidX - 0.5) * 0.55, -0.28, 0.28),
                y: clamp((0.48 - (eyeScreenL.y + eyeScreenR.y) * 0.5) * 0.42, -0.22, 0.22),
                z: depthZ,
              },
              torso: poseKinematics.torso,
              leftArm: poseKinematics.leftArm,
              rightArm: poseKinematics.rightArm,
              lowerBody: poseKinematics.lowerBody,
              nodIntensity: me.nodEnergy,
              leftHand: cachedHands.left,
              rightHand: cachedHands.right,
              debugFacePoints,
              debugPosePoints: poseKinematics.debugPosePoints,
              debugHandsPoints: cachedHands.debugPoints,
              fps: trackingRef.current.fps,
            };

            trackingRef.current = smoothTrackingFrame(trackingRef.current, targetFrame, dt);
          } else {
            if (trackingRef.current.hasFace) {
              setHasFace(false);
            }
            const idleFallback = createDefaultTrackingFrame();
            idleFallback.fps = trackingRef.current.fps;
            idleFallback.torso = poseKinematics.torso.hasPose
              ? poseKinematics.torso
              : createNeutralTorsoKinematics();
            idleFallback.leftArm = poseKinematics.leftArm;
            idleFallback.rightArm = poseKinematics.rightArm;
            idleFallback.lowerBody = poseKinematics.lowerBody;
            idleFallback.leftHand = cachedHands.left;
            idleFallback.rightHand = cachedHands.right;
            idleFallback.debugPosePoints = poseKinematics.debugPosePoints;
            idleFallback.debugHandsPoints = cachedHands.debugPoints;
            trackingRef.current = smoothTrackingFrame(trackingRef.current, idleFallback, dt);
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
