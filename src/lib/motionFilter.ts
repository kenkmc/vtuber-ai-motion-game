import { FaceExpressions, HandState, HeadRotation, Point3D, TrackingFrame } from '@/types/tracking';

export function lerp(current: number, target: number, alpha: number): number {
  return current + (target - current) * Math.min(1, Math.max(0, alpha));
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  const factor = 1 - Math.exp(-lambda * Math.max(0.001, Math.min(dt, 0.1)));
  return current + (target - current) * factor;
}

export function clamp(val: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, val));
}

export function applySensitivity(raw: number, deadzone: number, gain: number): number {
  if (raw <= deadzone) return 0;
  const normalized = (raw - deadzone) / Math.max(0.01, 1 - deadzone);
  return clamp(normalized * gain, 0, 1);
}

export function extractEulerFromMatrix(matrix: number[] | Float32Array, mirror: boolean): HeadRotation {
  if (!matrix || matrix.length < 16) {
    return { pitch: 0, yaw: 0, roll: 0 };
  }

  const m00 = matrix[0];
  const m01 = matrix[1];
  const m02 = matrix[2];
  const m11 = matrix[5];
  const m12 = matrix[6];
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
    gesture: 'none',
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
    nodIntensity: 0,
    leftHand: createEmptyHandState(0.25),
    rightHand: createEmptyHandState(0.75),
    debugFacePoints: [],
    debugHandsPoints: [],
    fps: 0,
  };
}

export function smoothTrackingFrame(
  prev: TrackingFrame,
  target: TrackingFrame,
  dt: number
): TrackingFrame {
  const fastLambda = 22;
  const headLambda = 13;
  const handLambda = 15;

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
    gesture: t.gesture,
  });

  return {
    hasFace: target.hasFace,
    expressions,
    head,
    headPosition,
    nodIntensity: damp(prev.nodIntensity, target.nodIntensity, 12, dt),
    leftHand: smoothHand(prev.leftHand, target.leftHand),
    rightHand: smoothHand(prev.rightHand, target.rightHand),
    debugFacePoints: target.debugFacePoints,
    debugHandsPoints: target.debugHandsPoints,
    fps: target.fps,
  };
}
