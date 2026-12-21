import {
  ArmKinematics,
  FaceExpressions,
  FingerJointAngles,
  HandBasis3D,
  HandFingerRig,
  HandState,
  HeadRotation,
  LegKinematics,
  LowerBodyKinematics,
  Point3D,
  ThumbJointAngles,
  TorsoKinematics,
  TrackingFrame,
} from '@/types/tracking';
import {
  createNeutralArmKinematics,
  createNeutralFingerRig,
  createNeutralHandBasis,
  createNeutralLowerBodyKinematics,
  createNeutralTorsoKinematics,
  vCross,
  vLerpNorm,
  vNorm,
  vScale,
} from '@/lib/kinematics';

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

export function createEmptyHandState(defaultX: number, vrmSide?: 'left' | 'right'): HandState {
  const side: 'left' | 'right' = vrmSide ?? (defaultX >= 0.5 ? 'left' : 'right');
  return {
    visible: false,
    wrist: { x: defaultX, y: 0.85, z: 0 },
    palmScale: 0.14,
    openness: 0.8,
    isRaised: false,
    waveIntensity: 0,
    gesture: 'none',
    basis: createNeutralHandBasis(side),
    fingers: createNeutralFingerRig(),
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
      mouthOh: 0,
      mouthIh: 0,
      browUp: 0,
      browDown: 0,
      eyeGazeX: 0,
      eyeGazeY: 0,
    },
    head: { pitch: 0, yaw: 0, roll: 0 },
    headPosition: { x: 0, y: 0, z: 0 },
    torso: createNeutralTorsoKinematics(),
    leftArm: createNeutralArmKinematics('right'),
    rightArm: createNeutralArmKinematics('left'),
    lowerBody: createNeutralLowerBodyKinematics(),
    nodIntensity: 0,
    leftHand: createEmptyHandState(0.25, 'right'),
    rightHand: createEmptyHandState(0.75, 'left'),
    debugFacePoints: [],
    debugPosePoints: [],
    debugHandsPoints: [],
    fps: 0,
  };
}

function smoothFinger(p: FingerJointAngles, t: FingerJointAngles, lambda: number, dt: number): FingerJointAngles {
  return {
    proximal: damp(p.proximal, t.proximal, lambda, dt),
    intermediate: damp(p.intermediate, t.intermediate, lambda, dt),
    distal: damp(p.distal, t.distal, lambda, dt),
    splay: damp(p.splay, t.splay, lambda, dt),
  };
}

function smoothThumb(p: ThumbJointAngles, t: ThumbJointAngles, lambda: number, dt: number): ThumbJointAngles {
  return {
    opposition: damp(p.opposition, t.opposition, lambda, dt),
    lift: damp(p.lift, t.lift, lambda, dt),
    proximal: damp(p.proximal, t.proximal, lambda, dt),
    distal: damp(p.distal, t.distal, lambda, dt),
  };
}

function smoothFingerRig(p: HandFingerRig, t: HandFingerRig, lambda: number, dt: number): HandFingerRig {
  return {
    thumb: smoothThumb(p.thumb, t.thumb, lambda, dt),
    index: smoothFinger(p.index, t.index, lambda, dt),
    middle: smoothFinger(p.middle, t.middle, lambda, dt),
    ring: smoothFinger(p.ring, t.ring, lambda, dt),
    little: smoothFinger(p.little, t.little, lambda, dt),
  };
}

function smoothHandBasis(
  p: HandBasis3D,
  t: HandBasis3D,
  vrmSide: 'left' | 'right',
  lambda: number,
  dt: number
): HandBasis3D {
  const sgn = vrmSide === 'left' ? 1 : -1;
  const alpha = 1 - Math.exp(-lambda * Math.max(0.001, Math.min(dt, 0.1)));
  const fingerDir = vLerpNorm(p.fingerDir, t.fingerDir, alpha, t.fingerDir);
  const dorsalBlend = vLerpNorm(p.dorsalDir, t.dorsalDir, alpha, t.dorsalDir);

  const localEx = vScale(fingerDir, sgn);
  const radialDir = vNorm(vCross(localEx, dorsalBlend), t.radialDir);
  const dorsalDir = vNorm(vCross(radialDir, localEx), t.dorsalDir);

  return {
    hasOrientation: t.hasOrientation,
    fingerDir,
    dorsalDir,
    radialDir,
  };
}

function smoothArm(p: ArmKinematics, t: ArmKinematics, lambda: number, dt: number): ArmKinematics {
  const alpha = 1 - Math.exp(-lambda * Math.max(0.001, Math.min(dt, 0.1)));
  return {
    tracked: t.tracked,
    upperDir: vLerpNorm(p.upperDir, t.upperDir, alpha, t.upperDir),
    lowerDir: vLerpNorm(p.lowerDir, t.lowerDir, alpha, t.lowerDir),
    shoulderShrug: damp(p.shoulderShrug, t.shoulderShrug, 12, dt),
  };
}

function smoothLeg(p: LegKinematics, t: LegKinematics, lambda: number, dt: number): LegKinematics {
  const alpha = 1 - Math.exp(-lambda * Math.max(0.001, Math.min(dt, 0.1)));
  return {
    tracked: t.tracked,
    upperDir: vLerpNorm(p.upperDir, t.upperDir, alpha, t.upperDir),
    lowerDir: vLerpNorm(p.lowerDir, t.lowerDir, alpha, t.lowerDir),
    isPlanted: t.isPlanted,
  };
}

function smoothLowerBody(
  p: LowerBodyKinematics,
  t: LowerBodyKinematics,
  lambda: number,
  dt: number
): LowerBodyKinematics {
  return {
    tracked: t.tracked,
    pelvisRoll: damp(p.pelvisRoll, t.pelvisRoll, 12, dt),
    pelvisYaw: damp(p.pelvisYaw, t.pelvisYaw, 12, dt),
    hipOffsetX: damp(p.hipOffsetX, t.hipOffsetX, 12, dt),
    crouchRatio: damp(p.crouchRatio, t.crouchRatio, 16, dt),
    jumpOffset: damp(p.jumpOffset, t.jumpOffset, 18, dt),
    leftLeg: smoothLeg(p.leftLeg, t.leftLeg, lambda, dt),
    rightLeg: smoothLeg(p.rightLeg, t.rightLeg, lambda, dt),
  };
}

export function smoothTrackingFrame(
  prev: TrackingFrame,
  target: TrackingFrame,
  dt: number
): TrackingFrame {
  const fastLambda = 24;
  const headLambda = 15;
  const handLambda = 18;
  const fingerLambda = 22;
  const armLambda = 16;

  const expressions: FaceExpressions = {
    blinkLeft: damp(prev.expressions.blinkLeft, target.expressions.blinkLeft, fastLambda, dt),
    blinkRight: damp(prev.expressions.blinkRight, target.expressions.blinkRight, fastLambda, dt),
    mouthOpen: damp(prev.expressions.mouthOpen, target.expressions.mouthOpen, fastLambda, dt),
    mouthSmile: damp(prev.expressions.mouthSmile, target.expressions.mouthSmile, 18, dt),
    mouthPucker: damp(prev.expressions.mouthPucker, target.expressions.mouthPucker, 18, dt),
    mouthOh: damp(prev.expressions.mouthOh, target.expressions.mouthOh, 20, dt),
    mouthIh: damp(prev.expressions.mouthIh, target.expressions.mouthIh, 20, dt),
    browUp: damp(prev.expressions.browUp, target.expressions.browUp, 18, dt),
    browDown: damp(prev.expressions.browDown, target.expressions.browDown, 18, dt),
    eyeGazeX: damp(prev.expressions.eyeGazeX, target.expressions.eyeGazeX, 22, dt),
    eyeGazeY: damp(prev.expressions.eyeGazeY, target.expressions.eyeGazeY, 22, dt),
  };

  const head: HeadRotation = {
    pitch: damp(prev.head.pitch, target.head.pitch, headLambda, dt),
    yaw: damp(prev.head.yaw, target.head.yaw, headLambda, dt),
    roll: damp(prev.head.roll, target.head.roll, headLambda, dt),
  };

  const headPosition: Point3D = {
    x: damp(prev.headPosition.x, target.headPosition.x, 12, dt),
    y: damp(prev.headPosition.y, target.headPosition.y, 12, dt),
    z: damp(prev.headPosition.z, target.headPosition.z, 10, dt),
  };

  const torso: TorsoKinematics = {
    hasPose: target.torso.hasPose,
    pitch: damp(prev.torso.pitch, target.torso.pitch, 12, dt),
    yaw: damp(prev.torso.yaw, target.torso.yaw, 12, dt),
    roll: damp(prev.torso.roll, target.torso.roll, 12, dt),
  };

  const smoothHand = (p: HandState, t: HandState, vrmSide: 'left' | 'right'): HandState => ({
    visible: t.visible,
    wrist: {
      x: damp(p.wrist.x, t.wrist.x, handLambda, dt),
      y: damp(p.wrist.y, t.wrist.y, handLambda, dt),
      z: damp(p.wrist.z, t.wrist.z, handLambda, dt),
    },
    palmScale: damp(p.palmScale, t.palmScale, 14, dt),
    openness: damp(p.openness, t.openness, handLambda, dt),
    isRaised: t.isRaised,
    waveIntensity: damp(p.waveIntensity, t.waveIntensity, 10, dt),
    gesture: t.gesture,
    basis: smoothHandBasis(p.basis, t.basis, vrmSide, handLambda, dt),
    fingers: smoothFingerRig(p.fingers, t.fingers, fingerLambda, dt),
  });

  return {
    hasFace: target.hasFace,
    expressions,
    head,
    headPosition,
    torso,
    leftArm: smoothArm(prev.leftArm, target.leftArm, armLambda, dt),
    rightArm: smoothArm(prev.rightArm, target.rightArm, armLambda, dt),
    lowerBody: smoothLowerBody(prev.lowerBody, target.lowerBody, armLambda, dt),
    nodIntensity: damp(prev.nodIntensity, target.nodIntensity, 12, dt),
    leftHand: smoothHand(prev.leftHand, target.leftHand, 'right'),
    rightHand: smoothHand(prev.rightHand, target.rightHand, 'left'),
    debugFacePoints: target.debugFacePoints,
    debugPosePoints: target.debugPosePoints,
    debugHandsPoints: target.debugHandsPoints,
    fps: target.fps,
  };
}
