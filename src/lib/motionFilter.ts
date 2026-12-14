import { FaceExpressions, HandState, HeadRotation, Point3D, TrackingFrame } from '@/types/tracking';

/**
 * 線性插值
 */
export function lerp(current: number, target: number, alpha: number): number {
  return current + (target - current) * Math.min(1, Math.max(0, alpha));
}

/**
 * 幀率無關的指數阻尼平滑濾波（Frame-rate independent exponential damping）
 * lambda 越高反應越快，越低越平滑穩定
 */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  const factor = 1 - Math.exp(-lambda * Math.max(0.001, Math.min(dt, 0.1)));
  return current + (target - current) * factor;
}

export function clamp(val: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, val));
}

/**
 * 去除微幅雜訊死區（Deadzone）並依靈敏度放大
 */
export function applySensitivity(raw: number, deadzone: number, gain: number): number {
  if (raw <= deadzone) return 0;
  const normalized = (raw - deadzone) / Math.max(0.01, 1 - deadzone);
  return clamp(normalized * gain, 0, 1);
}

/**
 * 從 MediaPipe 4x4 臉部轉換矩陣（Column-major Float32Array[16]）提取尤拉角（Pitch, Yaw, Roll）
 */
export function extractEulerFromMatrix(matrix: number[] | Float32Array, mirror: boolean): HeadRotation {
  if (!matrix || matrix.length < 16) {
    return { pitch: 0, yaw: 0, roll: 0 };
  }

  // MediaPipe FacialTransformationMatrix 為 column-major 4x4 矩陣
  const m00 = matrix[0];
  const m01 = matrix[1];
  const m02 = matrix[2];
  const m10 = matrix[4];
  const m11 = matrix[5];
  const m12 = matrix[6];
  const m20 = matrix[8];
  const m21 = matrix[9];
  const m22 = matrix[10];

  const sy = Math.sqrt(m00 * m00 + m01 * m01);
  const singular = sy < 1e-6;

  let pitch: number;
  let yaw: number;
  let roll: number;

  if (!singular) {
    pitch = Math.atan2(m12, m22);
    yaw = Math.atan2(-m02, sy);
    roll = Math.atan2(m01, m00);
  } else {
    pitch = Math.atan2(-m21, m11);
    yaw = Math.atan2(-m02, sy);
    roll = 0;
  }

  // 依據鏡像設定調整左右轉向與歪頭方向，使角色如同鏡子般自然連動
  const mirrorSign = mirror ? -1 : 1;

  return {
    pitch: clamp(pitch, -0.75, 0.75),
    yaw: clamp(yaw * mirrorSign, -0.95, 0.95),
    roll: clamp(roll * mirrorSign, -0.75, 0.75),
  };
}

export function createEmptyHandState(defaultX: number): HandState {
  return {
    visible: false,
    wrist: { x: defaultX, y: 0.85, z: 0 },
    openness: 0.8,
    isRaised: false,
    waveIntensity: 0,
  };
}

export function createDefaultTrackingFrame(): TrackingFrame {
  return {
    hasFace: false,
    expressions: {
      blinkLeft: 0,
      blinkRight: 0,
      mouthOpen: 0,
      mouthSmile: 0,
      mouthPucker: 0,
      browUp: 0,
      browDown: 0,
    },
    head: { pitch: 0, yaw: 0, roll: 0 },
    headPosition: { x: 0, y: 0, z: 0 },
    leftHand: createEmptyHandState(0.25),
    rightHand: createEmptyHandState(0.75),
    debugFacePoints: [],
    debugHandsPoints: [],
    fps: 0,
  };
}

/**
 * 對整幀動態捕捉數據進行阻尼平滑濾波，消除鏡頭閃爍與微抖動
 */
export function smoothTrackingFrame(
  prev: TrackingFrame,
  target: TrackingFrame,
  dt: number
): TrackingFrame {
  // 眨眼與張嘴需要較快反應（lambda=22），頭部轉動與手部採中等阻尼（lambda=13）避免晃動
  const fastLambda = 22;
  const headLambda = 13;
  const handLambda = 14;

  const expressions: FaceExpressions = {
    blinkLeft: damp(prev.expressions.blinkLeft, target.expressions.blinkLeft, fastLambda, dt),
    blinkRight: damp(prev.expressions.blinkRight, target.expressions.blinkRight, fastLambda, dt),
    mouthOpen: damp(prev.expressions.mouthOpen, target.expressions.mouthOpen, fastLambda, dt),
    mouthSmile: damp(prev.expressions.mouthSmile, target.expressions.mouthSmile, 16, dt),
    mouthPucker: damp(prev.expressions.mouthPucker, target.expressions.mouthPucker, 16, dt),
    browUp: damp(prev.expressions.browUp, target.expressions.browUp, 16, dt),
    browDown: damp(prev.expressions.browDown, target.expressions.browDown, 16, dt),
  };

  const head: HeadRotation = {
    pitch: damp(prev.head.pitch, target.head.pitch, headLambda, dt),
    yaw: damp(prev.head.yaw, target.head.yaw, headLambda, dt),
    roll: damp(prev.head.roll, target.head.roll, headLambda, dt),
  };

  const headPosition: Point3D = {
    x: damp(prev.headPosition.x, target.headPosition.x, 10, dt),
    y: damp(prev.headPosition.y, target.headPosition.y, 10, dt),
    z: damp(prev.headPosition.z, target.headPosition.z, 10, dt),
  };

  const smoothHand = (p: HandState, t: HandState): HandState => ({
    visible: t.visible,
    wrist: {
      x: damp(p.wrist.x, t.wrist.x, handLambda, dt),
      y: damp(p.wrist.y, t.wrist.y, handLambda, dt),
      z: damp(p.wrist.z, t.wrist.z, handLambda, dt),
    },
    openness: damp(p.openness, t.openness, handLambda, dt),
    isRaised: t.isRaised,
    waveIntensity: damp(p.waveIntensity, t.waveIntensity, 10, dt),
  });

  return {
    hasFace: target.hasFace,
    expressions,
    head,
    headPosition,
    leftHand: smoothHand(prev.leftHand, target.leftHand),
    rightHand: smoothHand(prev.rightHand, target.rightHand),
    debugFacePoints: target.debugFacePoints,
    debugHandsPoints: target.debugHandsPoints,
    fps: target.fps,
  };
}
