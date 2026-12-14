'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { FaceLandmarker, HandLandmarker } from '@mediapipe/tasks-vision';
import {
  CameraStatus,
  DemoPoseKey,
  HandState,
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

const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

// 用於除錯預覽小窗繪製的臉部輪廓代表點索引
const DEBUG_FACE_INDICES = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378,
  400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21,
  54, 103, 67, 109,
  // 左眼、右眼、眉毛、鼻尖、嘴唇關鍵點
  33, 133, 159, 145, 263, 362, 386, 374, 70, 105, 107, 300, 334, 336, 1, 61, 291, 13, 14,
];

function dist2D(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

interface UseMotionTrackingOptions {
  mirror: boolean;
  sensitivity: number;
}

export function useMotionTracking({ mirror, sensitivity }: UseMotionTrackingOptions) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const faceLandmarkerRef = useRef<FaceLandmarker | null>(null);
  const handLandmarkerRef = useRef<HandLandmarker | null>(null);

  const trackingRef = useRef<TrackingFrame>(createDefaultTrackingFrame());
  const demoPoseRef = useRef<DemoPoseKey>('idle');

  const [status, setStatus] = useState<CameraStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fps, setFps] = useState<number>(0);
  const [hasFace, setHasFace] = useState<boolean>(false);
  const [demoPose, setDemoPoseState] = useState<DemoPoseKey>('idle');

  const mirrorRef = useRef(mirror);
  const sensitivityRef = useRef(sensitivity);
  useEffect(() => {
    mirrorRef.current = mirror;
  }, [mirror]);
  useEffect(() => {
    sensitivityRef.current = sensitivity;
  }, [sensitivity]);

  // 揮手速度追蹤緩衝
  const waveTrackerRef = useRef<{
    leftPrevX: number | null;
    rightPrevX: number | null;
    leftEnergy: number;
    rightEnergy: number;
  }>({
    leftPrevX: null,
    rightPrevX: null,
    leftEnergy: 0,
    rightEnergy: 0,
  });

  const setDemoPose = useCallback((pose: DemoPoseKey) => {
    demoPoseRef.current = pose;
    setDemoPoseState(pose);
  }, []);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  /** 載入 MediaPipe FaceLandmarker + HandLandmarker（支援 GPU 優先、CPU 自動降級） */
  const ensureModelsLoaded = useCallback(async () => {
    if (faceLandmarkerRef.current) return;
    setStatus('loading_model');

    const visionModule = await import('@mediapipe/tasks-vision');
    const { FilesetResolver, FaceLandmarker, HandLandmarker } = visionModule;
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

    try {
      const [face, hand] = await Promise.all([createFace('GPU'), createHand('GPU')]);
      faceLandmarkerRef.current = face;
      handLandmarkerRef.current = hand;
    } catch {
      const [face, hand] = await Promise.all([createFace('CPU'), createHand('CPU')]);
      faceLandmarkerRef.current = face;
      handLandmarkerRef.current = hand;
    }
  }, []);

  /** 開啟攝影機並啟動即時 AI 追蹤 */
  const startCamera = useCallback(async () => {
    setErrorMessage(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setStatus('no_device');
      setErrorMessage('此瀏覽器或環境不支援視訊鏡頭存取，建議開啟「模擬測試模式」直接遊玩！');
      return;
    }

    try {
      await ensureModelsLoaded();
      setStatus('requesting_camera');
      stopStream();

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30, max: 60 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setStatus('streaming');
    } catch (err: unknown) {
      const domErr = err as { name?: string; message?: string };
      if (
        domErr?.name === 'NotAllowedError' ||
        domErr?.name === 'PermissionDeniedError'
      ) {
        setStatus('denied');
        setErrorMessage(
          '鏡頭權限已被拒絕。請點擊瀏覽器網址列左側鎖頭開啟攝影機權限，或一鍵切換至「模擬測試模式」立即體驗！'
        );
      } else if (
        domErr?.name === 'NotFoundError' ||
        domErr?.name === 'DevicesNotFoundError'
      ) {
        setStatus('no_device');
        setErrorMessage('未偵測到視訊鏡頭裝置。您可直接使用「模擬測試模式」操控角色並進行挑戰！');
      } else {
        setStatus('error');
        setErrorMessage(
          `啟動鏡頭或 AI 模型失敗（${domErr?.message || '未知錯誤'}），可改用模擬測試模式遊玩。`
        );
      }
    }
  }, [ensureModelsLoaded, stopStream]);

  /** 關閉攝影機 */
  const stopCamera = useCallback(() => {
    stopStream();
    setStatus('idle');
    setHasFace(false);
    trackingRef.current = createDefaultTrackingFrame();
  }, [stopStream]);

  /** 切換至免鏡頭「模擬測試模式（Demo Mode）」 */
  const startDemoMode = useCallback(() => {
    stopStream();
    setErrorMessage(null);
    setDemoPose('idle');
    setStatus('demo');
    setHasFace(true);
  }, [setDemoPose, stopStream]);

  /** 主推論與模擬迴圈 */
  useEffect(() => {
    if (status !== 'streaming' && status !== 'demo') return;

    let rafId = 0;
    let lastTimestamp = performance.now();
    let lastVideoTime = -1;
    let frameCounter = 0;
    let fpsCounter = 0;
    let lastFpsUpdate = performance.now();
    let cachedHands: {
      left: HandState;
      right: HandState;
      debugPoints: Point2D[][];
    } = {
      left: createEmptyHandState(0.25),
      right: createEmptyHandState(0.75),
      debugPoints: [],
    };

    const loop = (now: number) => {
      const dt = Math.min(0.1, Math.max(0.001, (now - lastTimestamp) / 1000));
      lastTimestamp = now;
      frameCounter++;
      fpsCounter++;

      if (now - lastFpsUpdate >= 500) {
        const currentFps = Math.round((fpsCounter * 1000) / (now - lastFpsUpdate));
        trackingRef.current.fps = currentFps;
        setFps(currentFps);
        fpsCounter = 0;
        lastFpsUpdate = now;
      }

      if (status === 'demo') {
        // 模擬測試模式：自然呼吸待機 + 快捷表情／動作觸發
        const t = now / 1000;
        const pose = demoPoseRef.current;
        const autoBlink = Math.sin(t * 1.7) > 0.96 ? 1 : 0;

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
                : pose === 'big_laugh'
                ? 0.55
                : pose === 'brow_up'
                ? 0.35
                : 0.06 + Math.max(0, Math.sin(t * 2.5)) * 0.08,
            mouthSmile:
              pose === 'big_laugh'
                ? 0.95
                : pose === 'wink_left' || pose === 'wink_right' || pose === 'wave_hand'
                ? 0.65
                : 0.25,
            mouthPucker: pose === 'pucker' ? 0.92 : 0,
            browUp:
              pose === 'brow_up'
                ? 0.92
                : pose === 'mouth_open' || pose === 'big_laugh'
                ? 0.5
                : 0.1,
            browDown: 0,
          },
          head: {
            pitch:
              pose === 'brow_up'
                ? 0.14
                : pose === 'big_laugh'
                ? 0.08 + Math.sin(t * 10) * 0.05
                : Math.sin(t * 1.4) * 0.05,
            yaw: Math.sin(t * 0.9) * 0.12,
            roll:
              pose === 'tilt_left'
                ? -0.38
                : pose === 'tilt_right'
                ? 0.38
                : Math.sin(t * 1.1) * 0.06,
          },
          headPosition: {
            x: Math.sin(t * 1.1) * 0.03,
            y: Math.sin(t * 2.2) * 0.015,
            z: 0,
          },
          leftHand: createEmptyHandState(0.24),
          rightHand:
            pose === 'wave_hand'
              ? {
                  visible: true,
                  wrist: {
                    x: 0.76 + Math.sin(t * 11) * 0.11,
                    y: 0.34 + Math.cos(t * 5.5) * 0.03,
                    z: 0,
                  },
                  openness: 0.95,
                  isRaised: true,
                  waveIntensity: 0.95,
                }
              : createEmptyHandState(0.76),
          debugFacePoints: [],
          debugHandsPoints: [],
          fps: trackingRef.current.fps,
        };

        trackingRef.current = smoothTrackingFrame(trackingRef.current, target, dt);
        rafId = requestAnimationFrame(loop);
        return;
      }

      // 真實攝影機即時 AI 動態捕捉推論
      const video = videoRef.current;
      const faceLandmarker = faceLandmarkerRef.current;
      const handLandmarker = handLandmarkerRef.current;

      if (
        video &&
        faceLandmarker &&
        video.readyState >= 2 &&
        video.currentTime !== lastVideoTime
      ) {
        lastVideoTime = video.currentTime;
        const isMirror = mirrorRef.current;
        const sens = sensitivityRef.current;
        const mpTimestamp = performance.now();

        const faceResult = faceLandmarker.detectForVideo(video, mpTimestamp);

        // 每 2 幀執行一次手部追蹤以兼顧高幀率與流暢度
        if (handLandmarker && frameCounter % 2 === 0) {
          const handResult = handLandmarker.detectForVideo(video, mpTimestamp);
          const nextLeft = createEmptyHandState(0.24);
          const nextRight = createEmptyHandState(0.76);
          const debugHands: Point2D[][] = [];

          const wt = waveTrackerRef.current;
          wt.leftEnergy = Math.max(0, wt.leftEnergy - dt * 1.8);
          wt.rightEnergy = Math.max(0, wt.rightEnergy - dt * 1.8);

          if (handResult.landmarks && handResult.landmarks.length > 0) {
            handResult.landmarks.forEach((lm) => {
              const mappedPts = lm.map((p) => ({
                x: isMirror ? 1 - p.x : p.x,
                y: p.y,
              }));
              debugHands.push(mappedPts);

              const wristScreenX = isMirror ? 1 - lm[0].x : lm[0].x;
              const wristY = lm[0].y;
              const wristZ = lm[0].z;

              // 計算手指張開程度（指尖到手腕距離 vs 掌根基準距離）
              const palmSize = Math.max(0.04, dist2D(lm[0], lm[9]));
              const tipIndices = [4, 8, 12, 16, 20];
              const avgTipRatio =
                tipIndices.reduce((acc, idx) => acc + dist2D(lm[0], lm[idx]) / palmSize, 0) /
                tipIndices.length;
              const openness = clamp((avgTipRatio - 0.9) / 1.1, 0, 1);
              const isRaised = wristY < 0.78;

              if (wristScreenX < 0.5) {
                if (wt.leftPrevX !== null) {
                  const speed = Math.abs(wristScreenX - wt.leftPrevX) / Math.max(0.016, dt * 2);
                  if (isRaised && speed > 0.22) {
                    wt.leftEnergy = clamp(wt.leftEnergy + speed * 0.42, 0, 1);
                  }
                }
                wt.leftPrevX = wristScreenX;
                Object.assign(nextLeft, {
                  visible: true,
                  wrist: { x: wristScreenX, y: wristY, z: wristZ },
                  openness,
                  isRaised,
                  waveIntensity: wt.leftEnergy,
                });
              } else {
                if (wt.rightPrevX !== null) {
                  const speed = Math.abs(wristScreenX - wt.rightPrevX) / Math.max(0.016, dt * 2);
                  if (isRaised && speed > 0.22) {
                    wt.rightEnergy = clamp(wt.rightEnergy + speed * 0.42, 0, 1);
                  }
                }
                wt.rightPrevX = wristScreenX;
                Object.assign(nextRight, {
                  visible: true,
                  wrist: { x: wristScreenX, y: wristY, z: wristZ },
                  openness,
                  isRaised,
                  waveIntensity: wt.rightEnergy,
                });
              }
            });
          } else {
            wt.leftPrevX = null;
            wt.rightPrevX = null;
          }

          cachedHands = {
            left: nextLeft,
            right: nextRight,
            debugPoints: debugHands,
          };
        }

        const lm = faceResult.faceLandmarks?.[0];
        if (lm && lm.length >= 468) {
          if (!trackingRef.current.hasFace) {
            setHasFace(true);
          }

          // 建立 Blendshapes 快速查表
          const shapes: Record<string, number> = {};
          const categories = faceResult.faceBlendshapes?.[0]?.categories;
          if (categories) {
            for (let i = 0; i < categories.length; i++) {
              shapes[categories[i].categoryName] = categories[i].score;
            }
          }

          // 結合幾何眼睛長寬比（EAR）與 Blendshape 分數，確保鏡像與非鏡像下左右眨眼方向 100% 精準對應畫面左右側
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

          // 若開啟鏡像（預設）：原始影像左半邊（x < 0.5）顯示於畫面右側（玩家右眼）
          const screenBlinkLeft = isMirror ? rawRightImgBlink : rawLeftImgBlink;
          const screenBlinkRight = isMirror ? rawLeftImgBlink : rawRightImgBlink;

          const rawSmile =
            ((shapes.mouthSmileLeft ?? 0) + (shapes.mouthSmileRight ?? 0)) * 0.5 +
            ((shapes.cheekSquintLeft ?? 0) + (shapes.cheekSquintRight ?? 0)) * 0.15;
          const rawMouthOpen = Math.max(
            shapes.jawOpen ?? 0,
            dist2D(lm[13], lm[14]) / Math.max(0.01, dist2D(lm[10], lm[152])) * 2.4
          );
          const rawPucker = Math.max(shapes.mouthPucker ?? 0, (shapes.mouthFunnel ?? 0) * 0.85);
          const rawBrowUp = Math.max(
            shapes.browInnerUp ?? 0,
            ((shapes.browOuterUpLeft ?? 0) + (shapes.browOuterUpRight ?? 0)) * 0.5
          );
          const rawBrowDown =
            ((shapes.browDownLeft ?? 0) + (shapes.browDownRight ?? 0)) * 0.5;

          // 提取頭部 3D 旋轉矩陣並與畫面座標幾何方向對齊
          const matrixData = faceResult.facialTransformationMatrixes?.[0]?.data;
          const matrixEuler = matrixData
            ? extractEulerFromMatrix(matrixData, isMirror)
            : { pitch: 0, yaw: 0, roll: 0 };

          // 畫面左右眼座標（確保歪頭與轉頭正負號永遠對應畫面視覺方向）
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
            ? geomYaw * 0.55 + (Math.sign(geomYaw) === Math.sign(matrixEuler.yaw) ? matrixEuler.yaw * 0.45 : geomYaw * 0.45)
            : geomYaw;
          const finalPitch = matrixData
            ? geomPitch * 0.5 + (Math.sign(geomPitch) === Math.sign(matrixEuler.pitch) ? matrixEuler.pitch * 0.5 : geomPitch * 0.5)
            : geomPitch;

          const debugFacePoints: Point2D[] = DEBUG_FACE_INDICES.map((idx) => ({
            x: isMirror ? 1 - lm[idx].x : lm[idx].x,
            y: lm[idx].y,
          }));

          const targetFrame: TrackingFrame = {
            hasFace: true,
            expressions: {
              blinkLeft: applySensitivity(screenBlinkLeft, 0.08, 1.15 * sens),
              blinkRight: applySensitivity(screenBlinkRight, 0.08, 1.15 * sens),
              mouthOpen: applySensitivity(rawMouthOpen, 0.06, 1.15 * sens),
              mouthSmile: applySensitivity(rawSmile, 0.07, 1.2 * sens),
              mouthPucker: applySensitivity(rawPucker, 0.1, 1.15 * sens),
              browUp: applySensitivity(rawBrowUp, 0.08, 1.25 * sens),
              browDown: applySensitivity(rawBrowDown, 0.08, 1.1 * sens),
            },
            head: {
              pitch: clamp(finalPitch * sens, -0.75, 0.75),
              yaw: clamp(finalYaw * sens, -0.95, 0.95),
              roll: clamp(finalRoll * sens, -0.75, 0.75),
            },
            headPosition: {
              x: clamp((eyeMidX - 0.5) * 0.5, -0.25, 0.25),
              y: clamp((0.48 - (eyeScreenL.y + eyeScreenR.y) * 0.5) * 0.4, -0.2, 0.2),
              z: 0,
            },
            leftHand: cachedHands.left,
            rightHand: cachedHands.right,
            debugFacePoints,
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
          idleFallback.leftHand = cachedHands.left;
          idleFallback.rightHand = cachedHands.right;
          idleFallback.debugHandsPoints = cachedHands.debugPoints;
          trackingRef.current = smoothTrackingFrame(trackingRef.current, idleFallback, dt);
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [status]);

  // 元件卸載時釋放攝影機與 AI 模型資源
  useEffect(() => {
    return () => {
      stopStream();
      faceLandmarkerRef.current?.close();
      handLandmarkerRef.current?.close();
    };
  }, [stopStream]);

  return {
    videoRef,
    trackingRef,
    status,
    errorMessage,
    fps,
    hasFace,
    demoPose,
    setDemoPose,
    startCamera,
    stopCamera,
    startDemoMode,
  };
}
