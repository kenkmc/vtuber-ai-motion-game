import {
  ArmKinematics,
  BodyTrackingMode,
  DemoPoseKey,
  FingerJointAngles,
  HandBasis3D,
  HandFingerRig,
  HandState,
  LegKinematics,
  LowerBodyKinematics,
  Point2D,
  Point3D,
  ThumbJointAngles,
  TorsoKinematics,
} from '@/types/tracking';

function clampVal(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function vAdd(a: Point3D, b: Point3D): Point3D {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function vSub(a: Point3D, b: Point3D): Point3D {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function vScale(a: Point3D, s: number): Point3D {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

export function vDot(a: Point3D, b: Point3D): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function vCross(a: Point3D, b: Point3D): Point3D {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function vLen(a: Point3D): number {
  return Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
}

export function vNorm(a: Point3D, fallback: Point3D = { x: 0, y: 1, z: 0 }): Point3D {
  const len = vLen(a);
  if (len < 1e-6) return { ...fallback };
  return { x: a.x / len, y: a.y / len, z: a.z / len };
}

export function vLerpNorm(a: Point3D, b: Point3D, alpha: number, fallback?: Point3D): Point3D {
  const t = clampVal(alpha, 0, 1);
  return vNorm(
    {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
    },
    fallback ?? b
  );
}

/**
 * 將 MediaPipe World Landmark (x 向右, y 向下, z 負值靠近鏡頭) 轉換為
 * Three.js Viewer Space (+X 畫面右, +Y 向上, +Z 朝向鏡頭)
 */
export function toViewer3D(raw: { x: number; y: number; z: number }, isMirror: boolean): Point3D {
  const xSign = isMirror ? -1 : 1;
  return {
    x: raw.x * xSign,
    y: -raw.y,
    z: -raw.z,
  };
}

export function createNeutralFingerAngles(restWeight = 1): FingerJointAngles {
  return {
    proximal: 0.16 * restWeight,
    intermediate: 0.2 * restWeight,
    distal: 0.14 * restWeight,
    splay: 0,
  };
}

export function createNeutralFingerRig(): HandFingerRig {
  return {
    thumb: {
      opposition: 0.12,
      lift: 0.05,
      proximal: 0.12,
      distal: 0.1,
    },
    index: createNeutralFingerAngles(0.75),
    middle: createNeutralFingerAngles(0.9),
    ring: createNeutralFingerAngles(1.05),
    little: createNeutralFingerAngles(1.2),
  };
}

export function createNeutralHandBasis(vrmSide: 'left' | 'right'): HandBasis3D {
  const sgn = vrmSide === 'left' ? 1 : -1;
  // 自然垂放時：手指朝下 (-Y)，手背朝外 (±X)，拇指朝前 (+Z)
  return {
    hasOrientation: false,
    fingerDir: { x: sgn * 0.12, y: -0.99, z: 0.06 },
    dorsalDir: { x: sgn * 0.99, y: 0.12, z: 0 },
    radialDir: { x: 0, y: 0.06, z: 0.998 },
  };
}

export function createNeutralArmKinematics(vrmSide: 'left' | 'right'): ArmKinematics {
  const sgn = vrmSide === 'left' ? 1 : -1;
  return {
    tracked: false,
    upperDir: vNorm({ x: sgn * 0.24, y: -0.96, z: 0.03 }),
    lowerDir: vNorm({ x: sgn * 0.14, y: -0.94, z: 0.26 }),
    shoulderShrug: 0,
  };
}

export function createNeutralTorsoKinematics(): TorsoKinematics {
  return {
    hasPose: false,
    pitch: 0,
    yaw: 0,
    roll: 0,
  };
}

export function createNeutralLegKinematics(vrmSide: 'left' | 'right'): LegKinematics {
  const sgn = vrmSide === 'left' ? 1 : -1;
  return {
    tracked: false,
    upperDir: vNorm({ x: sgn * 0.045, y: -0.998, z: 0.01 }),
    lowerDir: vNorm({ x: sgn * 0.03, y: -0.999, z: -0.02 }),
    isPlanted: true,
  };
}

export function createNeutralLowerBodyKinematics(): LowerBodyKinematics {
  return {
    tracked: false,
    pelvisRoll: 0,
    pelvisYaw: 0,
    hipOffsetX: 0,
    crouchRatio: 0,
    jumpOffset: 0,
    leftLeg: createNeutralLegKinematics('right'),
    rightLeg: createNeutralLegKinematics('left'),
  };
}

function computeLegReachFraction(leg: LegKinematics): number {
  return 0.5 * Math.max(0, -leg.upperDir.y) + 0.5 * Math.max(0, -leg.lowerDir.y);
}

/**
 * 從 MediaPipe HandLandmarker 的 21 個 3D 關鍵點即時解算：
 * 1. 手掌 3D 正交基底 (HandBasis3D) -> 真實驅動手腕轉動、翻掌、傾斜
 * 2. 五根手指共 15 個關節的連續真實彎曲與分指角度 (HandFingerRig)
 */
export function solveHandOrientationAndFingers(
  worldLm: { x: number; y: number; z: number }[] | undefined,
  normLm: { x: number; y: number; z: number }[],
  vrmSide: 'left' | 'right',
  isMirror: boolean
): { basis: HandBasis3D; fingers: HandFingerRig } {
  const sgn = vrmSide === 'left' ? 1 : -1;

  // 優先使用 metric worldLandmarks；若無則將正規化座標做 4:3 長寬比校正轉為 3D
  const V: Point3D[] =
    worldLm && worldLm.length >= 21
      ? worldLm.map((p) => toViewer3D(p, isMirror))
      : normLm.map((p) => ({
          x: (p.x - 0.5) * (isMirror ? -1 : 1),
          y: -(p.y - 0.5) * 0.75,
          z: -p.z,
        }));

  // 1. 手掌主軸：手腕 V[0] -> 掌指關節中心 (以中指根部 V[9] 為主)
  const knuckleCenter: Point3D = {
    x: V[9].x * 0.6 + (V[5].x + V[13].x) * 0.2,
    y: V[9].y * 0.6 + (V[5].y + V[13].y) * 0.2,
    z: V[9].z * 0.6 + (V[5].z + V[13].z) * 0.2,
  };
  const fingerDir = vNorm(vSub(knuckleCenter, V[0]), { x: 0, y: 1, z: 0 });

  // 橫跨手掌軸：小指根部 V[17] -> 食指根部 V[5]（拇指／橈骨側）
  const rawRadial = vNorm(vSub(V[5], V[17]), { x: -sgn, y: 0, z: 0 });

  // VRM 手掌局部 +X 軸在 T-pose 為 sgn * fingerDir
  const localEx = vScale(fingerDir, sgn);
  // VRM 手掌局部 +Y 軸為手背法線 (dorsalDir = radial × localEx)
  const dorsalDir = vNorm(vCross(rawRadial, localEx), { x: 0, y: 0, z: -1 });
  // 正交化拇指側軸 (localEz = localEx × dorsalDir)
  const radialDir = vNorm(vCross(localEx, dorsalDir), { x: -sgn, y: 0, z: 0 });

  const basis: HandBasis3D = {
    hasOrientation: true,
    fingerDir,
    dorsalDir,
    radialDir,
  };

  // 2. 四指（食指、中指、無名指、小指）個別三節彎曲與分指角度解算
  const solveSingleFinger = (
    mcpIdx: number,
    pipIdx: number,
    dipIdx: number,
    tipIdx: number,
    naturalRadialOffset: number
  ): FingerJointAngles => {
    const vProx = vNorm(vSub(V[pipIdx], V[mcpIdx]), fingerDir);
    const vMid = vNorm(vSub(V[dipIdx], V[pipIdx]), vProx);
    const vDist = vNorm(vSub(V[tipIdx], V[dipIdx]), vMid);

    // 計算近端指節相對於手掌平面的純屈曲角（不受掌骨扇形角度干擾）
    const fwdComp = vDot(vProx, fingerDir);
    const palmComp = Math.max(-0.12, -vDot(vProx, dorsalDir));
    const mcpFlex = clampVal(Math.atan2(palmComp, fwdComp) - 0.05, 0, 1.52);

    // 中節 (PIP) 與末節 (DIP) 真實三維夾角
    const pipFlex = clampVal(Math.acos(clampVal(vDot(vProx, vMid), -1, 1)) - 0.05, 0, 1.65);
    const rawDipFlex = clampVal(Math.acos(clampVal(vDot(vMid, vDist), -1, 1)) - 0.05, 0, 1.38);
    const dipFlex = clampVal(rawDipFlex * 0.65 + pipFlex * 0.35, 0, 1.38);

    // 分指開合角 (Splay)：在手掌平面上投影，手指握拳時自然收攏避免交叉穿模
    const extensionFactor = clampVal(1 - (mcpFlex + pipFlex) / 1.95, 0, 1);
    const lat = vDot(vProx, radialDir);
    const fwd = Math.max(0.25, vDot(vProx, fingerDir));
    const angleTowardThumb = Math.atan2(lat, fwd);
    // 負值朝拇指側張開、正值朝小指側張開
    const splay =
      clampVal(-(angleTowardThumb - naturalRadialOffset) * 1.15, -0.36, 0.36) * extensionFactor;

    return {
      proximal: mcpFlex,
      intermediate: pipFlex,
      distal: dipFlex,
      splay,
    };
  };

  const index = solveSingleFinger(5, 6, 7, 8, 0.055);
  const middle = solveSingleFinger(9, 10, 11, 12, 0.0);
  const ring = solveSingleFinger(13, 14, 15, 16, -0.045);
  const little = solveSingleFinger(17, 18, 19, 20, -0.095);

  // 3. 大拇指 3D 對掌收合 (Opposition) 與關節屈曲解算
  const vCmc = vNorm(vSub(V[2], V[1]), radialDir);
  const vThumbMcp = vNorm(vSub(V[3], V[2]), vCmc);
  const vThumbIp = vNorm(vSub(V[4], V[3]), vThumbMcp);

  const thumbMcpBend = clampVal(Math.acos(clampVal(vDot(vCmc, vThumbMcp), -1, 1)) - 0.05, 0, 1.2);
  const thumbIpBend = clampVal(Math.acos(clampVal(vDot(vThumbMcp, vThumbIp), -1, 1)) - 0.05, 0, 1.25);

  const palmWidth = Math.max(0.025, vLen(vSub(V[5], V[17])));
  const tipToRingRatio = vLen(vSub(V[4], V[13])) / palmWidth;
  const thumbSpanDir = vNorm(vSub(V[3], V[1]), radialDir);
  const radialProj = vDot(thumbSpanDir, radialDir);

  // fold01 = 0 代表拇指完全向外伸展（如比讚、張大掌），1 代表拇指橫跨掌心收合（如比 V、握拳）
  const spreadScore =
    clampVal((tipToRingRatio - 0.62) / 0.92, 0, 1) * 0.58 +
    clampVal((radialProj + 0.12) / 0.86, 0, 1) * 0.42;
  const fold01 = clampVal(1 - spreadScore, 0, 1);

  const thumb: ThumbJointAngles = {
    opposition: -0.16 + fold01 * 0.94,
    lift: 0.3 - fold01 * 0.54,
    proximal: thumbMcpBend * 0.85,
    distal: thumbIpBend * 0.9,
  };

  return {
    basis,
    fingers: { thumb, index, middle, ring, little },
  };
}

/**
 * 解析雙骨逆運動學 (2-Bone Analytical IK)：
 * 當近景鏡頭只拍到臉部與手掌（未拍到手肘）時，從角色肩膀到手腕目標點連續解算自然手肘彎曲方向
 */
export function solveTwoBoneArmIK(
  vrmSide: 'left' | 'right',
  hand: HandState,
  anchorScreenX = 0.5
): ArmKinematics {
  const sgn = vrmSide === 'left' ? 1 : -1;
  if (!hand.visible) {
    return createNeutralArmKinematics(vrmSide);
  }

  const L1 = 0.27; // 上臂長度
  const L2 = 0.25; // 前臂長度

  // 依據角色所處畫面中心 anchorScreenX (單人 0.5；雙人左 0.28 / 右 0.72) 對齊左右肩基準位置
  const shoulderHalfSpan = anchorScreenX === 0.5 ? 0.13 : 0.095;
  const shoulderScreenX = anchorScreenX + (vrmSide === 'left' ? shoulderHalfSpan : -shoulderHalfSpan);
  const shoulderScreenY = 0.67;

  const tx = (hand.wrist.x - shoulderScreenX) * 0.96;
  const ty = (shoulderScreenY - hand.wrist.y) * 0.82;
  // 依據手掌在畫面中的大小估計前後伸展深度，並保持微幅朝前避免穿入胸口模型
  const tz = clampVal(0.19 + (hand.palmScale - 0.14) * 0.85, 0.14, 0.44);

  const target: Point3D = { x: tx, y: ty, z: tz };
  const maxReach = L1 + L2 - 0.014;
  const d = clampVal(vLen(target), 0.13, maxReach);
  const uTarget = vNorm(target, { x: sgn * 0.3, y: 0.4, z: 0.5 });

  // 餘弦定理求上臂與目標連線夾角 alpha
  const cosAlpha = clampVal((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  // 人體手肘自然極向量（朝下並微幅朝外後方）
  const pole = vNorm({ x: sgn * 0.44, y: -0.87, z: -0.2 });
  const proj = vScale(uTarget, vDot(pole, uTarget));
  const perp = vNorm(vSub(pole, proj), { x: sgn * 0.5, y: -0.86, z: 0 });

  const elbowPos = vScale(vAdd(vScale(uTarget, cosAlpha), vScale(perp, sinAlpha)), L1);
  const wristPos = vScale(uTarget, d);

  const upperDir = vNorm(elbowPos);
  const lowerDir = vNorm(vSub(wristPos, elbowPos));
  const shoulderShrug = clampVal(upperDir.y * 0.18, -0.05, 0.22);

  return {
    tracked: true,
    upperDir,
    lowerDir,
    shoulderShrug,
  };
}

interface PoseLandmarkItem {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

/**
 * 從 MediaPipe PoseLandmarker 解算上半身軀幹、雙臂，以及（全身模式下）下半身骨盆、大腿、小腿與接地補償，
 * 並與 HandLandmarker 手腕無縫融合
 */
export function solvePoseTorsoAndArms(
  poseWorld: PoseLandmarkItem[] | undefined,
  poseNorm: PoseLandmarkItem[] | undefined,
  isMirror: boolean,
  leftHand: HandState,
  rightHand: HandState,
  bodyMode: BodyTrackingMode = 'half',
  anchorScreenX = 0.5
): {
  torso: TorsoKinematics;
  leftArm: ArmKinematics; // 畫面左側 -> VRM 'right'
  rightArm: ArmKinematics; // 畫面右側 -> VRM 'left'
  lowerBody: LowerBodyKinematics;
  debugPosePoints: (Point2D | null)[];
} {
  if (!poseWorld || poseWorld.length < 17 || !poseNorm || poseNorm.length < 17) {
    return {
      torso: createNeutralTorsoKinematics(),
      leftArm: solveTwoBoneArmIK('right', leftHand, anchorScreenX),
      rightArm: solveTwoBoneArmIK('left', rightHand, anchorScreenX),
      lowerBody: createNeutralLowerBodyKinematics(),
      debugPosePoints: [],
    };
  }

  // 當鏡像開啟時：畫面左側 (-X, VRM 'right') 對應玩家自身左側 (11->13->15, 23->25->27)；畫面右側 (+X, VRM 'left') 對應玩家自身右側 (12->14->16, 24->26->28)
  const screenLeftIdx = isMirror
    ? { s: 11, e: 13, w: 15, h: 23, k: 25, a: 27 }
    : { s: 12, e: 14, w: 16, h: 24, k: 26, a: 28 };
  const screenRightIdx = isMirror
    ? { s: 12, e: 14, w: 16, h: 24, k: 26, a: 28 }
    : { s: 11, e: 13, w: 15, h: 23, k: 25, a: 27 };

  const mapNormPt = (idx: number, minVis = 0.3): Point2D | null => {
    const p = poseNorm[idx];
    if (!p || (p.visibility !== undefined && p.visibility < minVis)) return null;
    return {
      x: isMirror ? 1 - p.x : p.x,
      y: p.y,
    };
  };

  const debugPosePoints: (Point2D | null)[] = [
    mapNormPt(screenLeftIdx.s, 0.25),
    mapNormPt(screenRightIdx.s, 0.25),
    mapNormPt(screenLeftIdx.e, 0.25),
    mapNormPt(screenRightIdx.e, 0.25),
    mapNormPt(screenLeftIdx.w, 0.25),
    mapNormPt(screenRightIdx.w, 0.25),
  ];

  if (bodyMode === 'full' && poseNorm.length >= 29) {
    debugPosePoints.push(
      mapNormPt(screenLeftIdx.h, 0.25),
      mapNormPt(screenRightIdx.h, 0.25),
      mapNormPt(screenLeftIdx.k, 0.22),
      mapNormPt(screenRightIdx.k, 0.22),
      mapNormPt(screenLeftIdx.a, 0.2),
      mapNormPt(screenRightIdx.a, 0.2)
    );
  }

  // 1. 軀幹 3D 轉身 (Yaw)、側傾 (Roll)、前傾鞠躬 (Pitch)
  const sLVis = poseNorm[screenLeftIdx.s]?.visibility ?? 0;
  const sRVis = poseNorm[screenRightIdx.s]?.visibility ?? 0;
  let torso = createNeutralTorsoKinematics();

  if (sLVis > 0.35 && sRVis > 0.35) {
    const sL = toViewer3D(poseWorld[screenLeftIdx.s], isMirror);
    const sR = toViewer3D(poseWorld[screenRightIdx.s], isMirror);
    const dS = vSub(sR, sL);
    const spanX = Math.max(0.12, Math.abs(dS.x));

    // 右肩降低 (dS.y < 0) -> 朝畫面右傾 (roll > 0)
    const shoulderRoll = clampVal(-Math.atan2(dS.y, spanX), -0.45, 0.45);
    // 左肩靠近鏡頭、右肩遠離 (dS.z < 0) -> 胸口朝畫面右轉 (yaw > 0)
    const shoulderYaw = clampVal(Math.atan2(-dS.z, spanX) * 0.85, -0.65, 0.65);

    let torsoPitch = 0;
    const hLVis = poseNorm[screenLeftIdx.h]?.visibility ?? 0;
    const hRVis = poseNorm[screenRightIdx.h]?.visibility ?? 0;
    if (hLVis > 0.3 && hRVis > 0.3) {
      const hL = toViewer3D(poseWorld[screenLeftIdx.h], isMirror);
      const hR = toViewer3D(poseWorld[screenRightIdx.h], isMirror);
      const sMid = vScale(vAdd(sL, sR), 0.5);
      const hMid = vScale(vAdd(hL, hR), 0.5);
      const spineVec = vSub(sMid, hMid);
      const spineH = Math.max(0.2, spineVec.y);
      // 肩膀相對髖部往前傾 (+Z) 時 pitch 為負（對應 VRM 低頭鞠躬方向）
      torsoPitch = clampVal(-Math.atan2(spineVec.z, spineH) * 0.7, -0.45, 0.35);
    }

    torso = {
      hasPose: true,
      pitch: torsoPitch,
      yaw: shoulderYaw,
      roll: shoulderRoll,
    };
  }

  // 2. 單側手臂 3D 向量解算（結合 Pose 肩肘與 Hand 手腕）
  const solveSingleSideArm = (
    indices: { s: number; e: number; w: number },
    vrmSide: 'left' | 'right',
    hand: HandState
  ): ArmKinematics => {
    const sgn = vrmSide === 'left' ? 1 : -1;
    const sNorm = poseNorm[indices.s];
    const eNorm = poseNorm[indices.e];
    const wNorm = poseNorm[indices.w];

    const sVis = sNorm?.visibility ?? 0;
    const eVis = eNorm?.visibility ?? 0;
    const wVis = wNorm?.visibility ?? 0;

    // 若肩膀或手肘未進入鏡頭畫面，自動無縫切換為手腕 2-Bone IK 解算
    if (sVis < 0.35 || eVis < 0.32) {
      return solveTwoBoneArmIK(vrmSide, hand, anchorScreenX);
    }

    const S = toViewer3D(poseWorld[indices.s], isMirror);
    const E = toViewer3D(poseWorld[indices.e], isMirror);
    const rawUpper = vSub(E, S);
    const upperLen = Math.max(0.08, vLen(rawUpper));
    // 限制單目深度估計向背後過度翻折
    rawUpper.z = clampVal(rawUpper.z, -0.18 * upperLen, 0.85 * upperLen);
    const upperDir = vNorm(rawUpper, { x: sgn * 0.25, y: -0.96, z: 0.04 });

    let lowerDir: Point3D;
    if (hand.visible) {
      // 手掌可見時：以螢幕上「手肘 -> HandLandmarker 精準手腕」決定前臂 XY 指向，並搭配防穿胸 Z 深度保護
      const eScreenX = isMirror ? 1 - eNorm.x : eNorm.x;
      const eScreenY = eNorm.y;
      const dx = hand.wrist.x - eScreenX;
      const dy = -(hand.wrist.y - eScreenY) * 0.75;
      const planarLen = Math.hypot(dx, dy);

      const poseForearmZ =
        wVis > 0.25 ? toViewer3D(poseWorld[indices.w], isMirror).z - E.z : 0.08;
      // 當手舉在胸前或臉旁時，確保前臂朝前 (+Z) 不穿入校服胸口模型
      const antiClipZ = hand.wrist.y < 0.78 ? Math.max(0.08, planarLen * 0.32) : 0.03;
      const dz = Math.max(antiClipZ, poseForearmZ);
      lowerDir = vNorm({ x: dx, y: dy, z: dz }, { x: sgn * 0.1, y: 0.85, z: 0.4 });
    } else if (wVis > 0.32) {
      const W = toViewer3D(poseWorld[indices.w], isMirror);
      const rawLower = vSub(W, E);
      const lowerLen = Math.max(0.08, vLen(rawLower));
      rawLower.z = clampVal(rawLower.z, -0.06 * lowerLen, 0.92 * lowerLen);
      lowerDir = vNorm(rawLower, { x: sgn * 0.14, y: -0.94, z: 0.26 });
    } else {
      // 僅見上臂、手腕在畫面下方桌面時：前臂順著上臂自然微彎垂放
      lowerDir = vNorm(
        {
          x: upperDir.x * 0.65,
          y: upperDir.y * 0.88 - 0.15,
          z: Math.max(0.22, upperDir.z + 0.2),
        },
        { x: sgn * 0.14, y: -0.94, z: 0.26 }
      );
    }

    const shoulderShrug = clampVal((upperDir.y + 0.35) * 0.2, -0.06, 0.24);

    return {
      tracked: true,
      upperDir,
      lowerDir,
      shoulderShrug,
    };
  };

  // 3. 全身模式：下半身骨盆、雙腿 (大腿／小腿) 3D 運動學與地面接觸補償
  let lowerBody = createNeutralLowerBodyKinematics();
  if (bodyMode === 'full' && poseWorld.length >= 29 && poseNorm.length >= 29) {
    const hLNorm = poseNorm[screenLeftIdx.h];
    const hRNorm = poseNorm[screenRightIdx.h];
    const hLVis = hLNorm?.visibility ?? 0;
    const hRVis = hRNorm?.visibility ?? 0;

    if (hLVis > 0.32 && hRVis > 0.32) {
      const hL = toViewer3D(poseWorld[screenLeftIdx.h], isMirror);
      const hR = toViewer3D(poseWorld[screenRightIdx.h], isMirror);
      const dH = vSub(hR, hL);
      const hipSpanX = Math.max(0.1, Math.abs(dH.x));

      const pelvisRoll = clampVal(-Math.atan2(dH.y, hipSpanX) * 0.8, -0.32, 0.32);
      const pelvisYaw = clampVal(Math.atan2(-dH.z, hipSpanX) * 0.8, -0.55, 0.55);

      const hLScreenX = isMirror ? 1 - hLNorm.x : hLNorm.x;
      const hRScreenX = isMirror ? 1 - hRNorm.x : hRNorm.x;
      const hipMidScreenX = (hLScreenX + hRScreenX) * 0.5;
      const maxWalkRange = anchorScreenX === 0.5 ? 0.85 : 0.34;
      const walkScale = anchorScreenX === 0.5 ? 1.55 : 1.05;
      const hipOffsetX = clampVal(
        (hipMidScreenX - anchorScreenX) * walkScale,
        -maxWalkRange,
        maxWalkRange
      );

      // 以實際軀幹高度推估玩家大腿基準長度，補償正面深蹲或高抬腿時的 2D 透視縮短 (+Z 膝蓋前屈)
      let nominalThigh = 0.38;
      if (sLVis > 0.3 && sRVis > 0.3) {
        const sMid = vScale(
          vAdd(
            toViewer3D(poseWorld[screenLeftIdx.s], isMirror),
            toViewer3D(poseWorld[screenRightIdx.s], isMirror)
          ),
          0.5
        );
        const hMid = vScale(vAdd(hL, hR), 0.5);
        const torsoLen = clampVal(vLen(vSub(sMid, hMid)), 0.28, 0.62);
        nominalThigh = torsoLen * 0.8;
      }

      const solveSingleLeg = (
        indices: { h: number; k: number; a: number },
        vrmSide: 'left' | 'right'
      ): LegKinematics => {
        const sgn = vrmSide === 'left' ? 1 : -1;
        const kVis = poseNorm[indices.k]?.visibility ?? 0;
        const aVis = poseNorm[indices.a]?.visibility ?? 0;

        if (kVis < 0.28) {
          return createNeutralLegKinematics(vrmSide);
        }

        const H = toViewer3D(poseWorld[indices.h], isMirror);
        const K = toViewer3D(poseWorld[indices.k], isMirror);
        const rawUpper = vSub(K, H);

        // 防止雙腿站立時因噪訊交叉穿模，同時保留外展（開合跳／側踢）空間
        if (sgn > 0) {
          rawUpper.x = clampVal(rawUpper.x, -0.18 * nominalThigh, 0.95 * nominalThigh);
        } else {
          rawUpper.x = clampVal(rawUpper.x, -0.95 * nominalThigh, 0.18 * nominalThigh);
        }

        const planarUpper = Math.hypot(rawUpper.x, rawUpper.y);
        const foreshortenZ =
          planarUpper < nominalThigh * 0.92
            ? Math.sqrt(Math.max(0, nominalThigh * nominalThigh - planarUpper * planarUpper))
            : 0;
        rawUpper.z = clampVal(
          Math.max(rawUpper.z, foreshortenZ * 0.82),
          -0.25 * nominalThigh,
          0.95 * nominalThigh
        );

        const upperDir = vNorm(rawUpper, { x: sgn * 0.05, y: -0.998, z: 0.02 });

        let lowerDir: Point3D;
        if (aVis > 0.25) {
          const A = toViewer3D(poseWorld[indices.a], isMirror);
          const rawLower = vSub(A, K);
          const lowerLen = Math.max(0.12, vLen(rawLower));
          // 解剖學防反折保護：膝蓋僅能向後彎曲，不可如鶴腿般向前過度反折
          const maxForwardZ = (upperDir.z + 0.05) * lowerLen;
          rawLower.z = clampVal(rawLower.z, -0.92 * lowerLen, Math.max(0.02, maxForwardZ));
          lowerDir = vNorm(rawLower, { x: sgn * 0.03, y: -0.999, z: -0.02 });
        } else {
          // 鏡頭僅拍到膝蓋、腳踝在畫面底緣外時：依大腿屈曲角自動推算自然下垂小腿，讓半遠景深蹲與抬腿依然流暢！
          lowerDir = vNorm(
            {
              x: upperDir.x * 0.38,
              y: -0.96,
              z: -Math.max(0, upperDir.z) * 0.42,
            },
            { x: sgn * 0.03, y: -0.999, z: -0.02 }
          );
        }

        return {
          tracked: true,
          upperDir,
          lowerDir,
          isPlanted: true,
        };
      };

      const leftLeg = solveSingleLeg(screenLeftIdx, 'right');
      const rightLeg = solveSingleLeg(screenRightIdx, 'left');
      const anyLegTracked = leftLeg.tracked || rightLeg.tracked;

      const reachL = computeLegReachFraction(leftLeg);
      const reachR = computeLegReachFraction(rightLeg);
      const maxReach = Math.max(reachL, reachR);
      const crouchRatio = anyLegTracked ? clampVal(0.995 - maxReach, 0, 0.5) : 0;

      leftLeg.isPlanted = reachL >= maxReach - 0.085;
      rightLeg.isPlanted = reachR >= maxReach - 0.085;

      lowerBody = {
        tracked: anyLegTracked,
        pelvisRoll,
        pelvisYaw,
        hipOffsetX,
        crouchRatio,
        jumpOffset: 0,
        leftLeg,
        rightLeg,
      };
    }
  }

  return {
    torso,
    leftArm: solveSingleSideArm(screenLeftIdx, 'right', leftHand),
    rightArm: solveSingleSideArm(screenRightIdx, 'left', rightHand),
    lowerBody,
    debugPosePoints,
  };
}

/**
 * 為無攝影機「模擬測試模式 (Demo Mode)」合成對應 3D 骨骼與五指關節資料，
 * 讓模擬模式與真實攝影機共用同一套 3D 四元數骨骼驅動引擎
 */
export function buildDemoHandKinematics(
  vrmSide: 'left' | 'right',
  pose: DemoPoseKey,
  t: number
): { basis: HandBasis3D; fingers: HandFingerRig; arm: ArmKinematics } {
  const sgn = vrmSide === 'left' ? 1 : -1;
  const fingers = createNeutralFingerRig();

  const isFullBodyBothArms =
    pose === 'squat' ||
    pose === 'high_knee' ||
    pose === 'jumping_jack' ||
    pose === 'side_step';

  const isActiveRightScreen =
    isFullBodyBothArms ||
    (vrmSide === 'left' &&
      (pose === 'peace_sign' ||
        pose === 'thumbs_up' ||
        pose === 'ok_sign' ||
        pose === 'fist_cheer' ||
        pose === 'wave_hand' ||
        pose === 'both_hands_up'));
  const isActiveLeftScreen =
    isFullBodyBothArms || (vrmSide === 'right' && pose === 'both_hands_up');

  if (!isActiveRightScreen && !isActiveLeftScreen) {
    return {
      basis: createNeutralHandBasis(vrmSide),
      fingers,
      arm: createNeutralArmKinematics(vrmSide),
    };
  }

  // 預設舉手掌心朝向鏡頭 (+Z)：手背法線指向 (0, 0, -1)
  let fingerDir: Point3D = vNorm({ x: sgn * 0.08, y: 0.98, z: 0.12 });
  let rawRadial: Point3D = { x: -sgn, y: 0, z: 0 };
  let upperDir: Point3D = vNorm({ x: sgn * 0.72, y: -0.35, z: 0.28 });
  let lowerDir: Point3D = vNorm({ x: sgn * 0.12, y: 0.88, z: 0.44 });

  if (pose === 'peace_sign') {
    fingers.index = { proximal: 0.02, intermediate: 0.02, distal: 0.02, splay: -0.22 };
    fingers.middle = { proximal: 0.02, intermediate: 0.02, distal: 0.02, splay: 0.18 };
    fingers.ring = { proximal: 1.32, intermediate: 1.45, distal: 1.1, splay: 0 };
    fingers.little = { proximal: 1.35, intermediate: 1.48, distal: 1.12, splay: 0 };
    fingers.thumb = { opposition: 0.74, lift: -0.22, proximal: 0.45, distal: 0.5 };
  } else if (pose === 'thumbs_up') {
    // 比讚：手指水平朝向胸口內側 (-sgn)，拇指側朝正上方 (+Y)，掌心朝內／斜前
    fingerDir = vNorm({ x: -sgn * 0.92, y: 0.12, z: 0.36 });
    rawRadial = { x: 0, y: 1, z: 0 };
    upperDir = vNorm({ x: sgn * 0.58, y: -0.58, z: 0.35 });
    lowerDir = vNorm({ x: -sgn * 0.18, y: 0.52, z: 0.82 });
    fingers.index = { proximal: 1.38, intermediate: 1.5, distal: 1.15, splay: 0 };
    fingers.middle = { proximal: 1.4, intermediate: 1.52, distal: 1.15, splay: 0 };
    fingers.ring = { proximal: 1.42, intermediate: 1.52, distal: 1.15, splay: 0 };
    fingers.little = { proximal: 1.44, intermediate: 1.54, distal: 1.15, splay: 0 };
    fingers.thumb = { opposition: -0.16, lift: 0.32, proximal: 0.02, distal: 0.02 };
  } else if (pose === 'ok_sign') {
    fingers.index = { proximal: 0.95, intermediate: 1.05, distal: 0.78, splay: -0.06 };
    fingers.middle = { proximal: 0.05, intermediate: 0.06, distal: 0.04, splay: 0.06 };
    fingers.ring = { proximal: 0.07, intermediate: 0.08, distal: 0.05, splay: 0.13 };
    fingers.little = { proximal: 0.09, intermediate: 0.1, distal: 0.06, splay: 0.2 };
    fingers.thumb = { opposition: 0.58, lift: -0.12, proximal: 0.35, distal: 0.42 };
  } else if (pose === 'fist_cheer') {
    const pump = Math.sin(t * 8) * 0.12;
    upperDir = vNorm({ x: sgn * 0.72, y: -0.25 + pump, z: 0.32 });
    lowerDir = vNorm({ x: sgn * 0.08, y: 0.9 + pump * 0.5, z: 0.4 });
    fingers.index = { proximal: 1.38, intermediate: 1.5, distal: 1.18, splay: 0 };
    fingers.middle = { proximal: 1.4, intermediate: 1.52, distal: 1.18, splay: 0 };
    fingers.ring = { proximal: 1.42, intermediate: 1.52, distal: 1.18, splay: 0 };
    fingers.little = { proximal: 1.44, intermediate: 1.54, distal: 1.18, splay: 0 };
    fingers.thumb = { opposition: 0.76, lift: -0.24, proximal: 0.55, distal: 0.6 };
  } else if (pose === 'wave_hand' || pose === 'both_hands_up') {
    const sway = pose === 'wave_hand' ? Math.sin(t * 10) * 0.36 : Math.sin(t * 6) * 0.14;
    upperDir = vNorm({ x: sgn * 0.78, y: pose === 'both_hands_up' ? 0.28 : 0.06, z: 0.26 });
    lowerDir = vNorm({ x: sgn * 0.18 + sway * 0.65, y: 0.92, z: 0.32 });
    fingerDir = vNorm({ x: sgn * 0.12 + sway * 0.85, y: 0.96, z: 0.12 });
    fingers.index = { proximal: 0.03, intermediate: 0.04, distal: 0.03, splay: -0.14 };
    fingers.middle = { proximal: 0.03, intermediate: 0.04, distal: 0.03, splay: -0.03 };
    fingers.ring = { proximal: 0.04, intermediate: 0.05, distal: 0.03, splay: 0.07 };
    fingers.little = { proximal: 0.05, intermediate: 0.06, distal: 0.04, splay: 0.16 };
    fingers.thumb = { opposition: -0.05, lift: 0.22, proximal: 0.05, distal: 0.04 };
  } else if (pose === 'squat') {
    // 深蹲時雙手自然向前平舉維持重心平衡，掌心朝下
    const depth = 0.55 + 0.45 * Math.sin(t * 3.2);
    upperDir = vNorm({ x: sgn * 0.26, y: -0.35 + depth * 0.38, z: 0.78 });
    lowerDir = vNorm({ x: sgn * 0.14, y: -0.05 + depth * 0.18, z: 0.96 });
    fingerDir = vNorm({ x: sgn * 0.06, y: 0.05, z: 0.99 });
    rawRadial = { x: -sgn, y: 0, z: 0 };
  } else if (pose === 'high_knee') {
    // 交替高抬腿時雙臂呈跑步律動擺臂
    const swing = Math.sin(t * 3.4) * sgn;
    upperDir = vNorm({ x: sgn * 0.34, y: -0.62 + swing * 0.28, z: 0.22 + swing * 0.42 });
    lowerDir = vNorm({ x: sgn * 0.16, y: 0.42 + swing * 0.35, z: 0.78 });
    fingerDir = vNorm({ x: sgn * 0.1, y: 0.55, z: 0.82 });
    fingers.index = { proximal: 1.15, intermediate: 1.3, distal: 1.0, splay: 0 };
    fingers.middle = { proximal: 1.2, intermediate: 1.32, distal: 1.0, splay: 0 };
    fingers.ring = { proximal: 1.22, intermediate: 1.34, distal: 1.0, splay: 0 };
    fingers.little = { proximal: 1.25, intermediate: 1.36, distal: 1.0, splay: 0 };
    fingers.thumb = { opposition: 0.65, lift: -0.15, proximal: 0.4, distal: 0.45 };
  } else if (pose === 'jumping_jack') {
    // 開合跳：雙臂隨開合節奏由身體兩側大幅度揮至頭頂
    const phase = 0.5 - 0.5 * Math.cos(t * 5.0);
    const armElevation = -0.82 + phase * 1.48;
    upperDir = vNorm({ x: sgn * (0.35 + (1 - Math.abs(phase - 0.5)) * 0.58), y: armElevation, z: 0.18 });
    lowerDir = vNorm({ x: sgn * (0.28 + (1 - phase) * 0.22), y: armElevation + 0.32, z: 0.24 });
    fingerDir = vNorm({ x: sgn * 0.22, y: Math.max(0.2, armElevation + 0.42), z: 0.18 });
    fingers.index = { proximal: 0.03, intermediate: 0.04, distal: 0.03, splay: -0.12 };
    fingers.middle = { proximal: 0.03, intermediate: 0.04, distal: 0.03, splay: -0.02 };
    fingers.ring = { proximal: 0.04, intermediate: 0.05, distal: 0.03, splay: 0.06 };
    fingers.little = { proximal: 0.05, intermediate: 0.06, distal: 0.04, splay: 0.14 };
  } else if (pose === 'side_step') {
    // 舞台左右踏步律動
    const sway = Math.sin(t * 2.6);
    upperDir = vNorm({ x: sgn * 0.52 + sway * 0.12, y: -0.56, z: 0.34 });
    lowerDir = vNorm({ x: sgn * 0.22 + sway * 0.28, y: 0.68, z: 0.58 });
    fingerDir = vNorm({ x: sgn * 0.12 + sway * 0.32, y: 0.88, z: 0.38 });
    fingers.index = { proximal: 0.03, intermediate: 0.03, distal: 0.02, splay: -0.2 };
    fingers.middle = { proximal: 0.03, intermediate: 0.03, distal: 0.02, splay: 0.16 };
    fingers.ring = { proximal: 1.3, intermediate: 1.42, distal: 1.1, splay: 0 };
    fingers.little = { proximal: 1.32, intermediate: 1.45, distal: 1.1, splay: 0 };
    fingers.thumb = { opposition: 0.72, lift: -0.2, proximal: 0.45, distal: 0.5 };
  }

  const localEx = vScale(fingerDir, sgn);
  const dorsalDir = vNorm(vCross(rawRadial, localEx), { x: 0, y: 0, z: -1 });
  const radialDir = vNorm(vCross(localEx, dorsalDir), { x: -sgn, y: 0, z: 0 });

  return {
    basis: {
      hasOrientation: true,
      fingerDir,
      dorsalDir,
      radialDir,
    },
    fingers,
    arm: {
      tracked: true,
      upperDir,
      lowerDir,
      shoulderShrug: clampVal((upperDir.y + 0.35) * 0.18, 0, 0.22),
    },
  };
}

/**
 * 為無攝影機「模擬測試模式 (Demo Mode)」合成下半身 3D 雙腿骨骼、深蹲接地與跳躍資料
 */
export function buildDemoLowerBodyKinematics(
  pose: DemoPoseKey,
  t: number,
  bodyMode: BodyTrackingMode
): LowerBodyKinematics {
  if (bodyMode !== 'full') {
    return createNeutralLowerBodyKinematics();
  }

  const base = createNeutralLowerBodyKinematics();
  base.tracked = true;

  if (pose === 'squat') {
    const depth = 0.58 + 0.42 * Math.sin(t * 3.2); // 0.16 ~ 1.0
    const leftLeg: LegKinematics = {
      tracked: true,
      upperDir: vNorm({ x: -0.18 - depth * 0.12, y: -(1 - depth * 0.56), z: 0.15 + depth * 0.78 }),
      lowerDir: vNorm({ x: -0.08, y: -(1 - depth * 0.18), z: -0.06 - depth * 0.44 }),
      isPlanted: true,
    };
    const rightLeg: LegKinematics = {
      tracked: true,
      upperDir: vNorm({ x: 0.18 + depth * 0.12, y: -(1 - depth * 0.56), z: 0.15 + depth * 0.78 }),
      lowerDir: vNorm({ x: 0.08, y: -(1 - depth * 0.18), z: -0.06 - depth * 0.44 }),
      isPlanted: true,
    };
    const maxReach = Math.max(
      computeLegReachFraction(leftLeg),
      computeLegReachFraction(rightLeg)
    );
    return {
      tracked: true,
      pelvisRoll: 0,
      pelvisYaw: 0,
      hipOffsetX: 0,
      crouchRatio: clampVal(0.995 - maxReach, 0, 0.48),
      jumpOffset: 0,
      leftLeg,
      rightLeg,
    };
  }

  if (pose === 'high_knee') {
    const wave = Math.sin(t * 3.4);
    const liftRightScreen = Math.max(0, wave); // 畫面右腿 (VRM 'left') 抬起
    const liftLeftScreen = Math.max(0, -wave); // 畫面左腿 (VRM 'right') 抬起

    const leftLeg: LegKinematics = {
      tracked: true,
      upperDir: vNorm({
        x: -0.06 - liftLeftScreen * 0.08,
        y: -0.99 + liftLeftScreen * 1.12,
        z: 0.02 + liftLeftScreen * 0.92,
      }),
      lowerDir: vNorm({
        x: -0.04,
        y: -0.99,
        z: -0.03 - liftLeftScreen * 0.25,
      }),
      isPlanted: liftLeftScreen < 0.18,
    };
    const rightLeg: LegKinematics = {
      tracked: true,
      upperDir: vNorm({
        x: 0.06 + liftRightScreen * 0.08,
        y: -0.99 + liftRightScreen * 1.12,
        z: 0.02 + liftRightScreen * 0.92,
      }),
      lowerDir: vNorm({
        x: 0.04,
        y: -0.99,
        z: -0.03 - liftRightScreen * 0.25,
      }),
      isPlanted: liftRightScreen < 0.18,
    };
    const maxReach = Math.max(
      computeLegReachFraction(leftLeg),
      computeLegReachFraction(rightLeg)
    );
    return {
      tracked: true,
      pelvisRoll: wave * 0.06,
      pelvisYaw: -wave * 0.08,
      hipOffsetX: -wave * 0.05,
      crouchRatio: clampVal(0.995 - maxReach, 0, 0.35),
      jumpOffset: 0,
      leftLeg,
      rightLeg,
    };
  }

  if (pose === 'jumping_jack') {
    const phase = 0.5 - 0.5 * Math.cos(t * 5.0); // 0 併腿 ~ 1 大字開腿
    const spread = 0.05 + phase * 0.48;
    const hop = Math.max(0, Math.sin(t * 10.0 - 0.4)) * 0.09;
    const leftLeg: LegKinematics = {
      tracked: true,
      upperDir: vNorm({ x: -spread, y: -0.92, z: 0.04 }),
      lowerDir: vNorm({ x: -spread * 0.88, y: -0.95, z: -0.02 }),
      isPlanted: hop < 0.03,
    };
    const rightLeg: LegKinematics = {
      tracked: true,
      upperDir: vNorm({ x: spread, y: -0.92, z: 0.04 }),
      lowerDir: vNorm({ x: spread * 0.88, y: -0.95, z: -0.02 }),
      isPlanted: hop < 0.03,
    };
    const maxReach = Math.max(
      computeLegReachFraction(leftLeg),
      computeLegReachFraction(rightLeg)
    );
    return {
      tracked: true,
      pelvisRoll: 0,
      pelvisYaw: 0,
      hipOffsetX: 0,
      crouchRatio: clampVal(0.995 - maxReach, 0, 0.35),
      jumpOffset: hop,
      leftLeg,
      rightLeg,
    };
  }

  if (pose === 'side_step') {
    const sway = Math.sin(t * 2.6);
    const bounce = Math.abs(Math.sin(t * 5.2)) * 0.16;
    const leftLeg: LegKinematics = {
      tracked: true,
      upperDir: vNorm({ x: -0.1 + sway * 0.08, y: -0.96 + bounce * 0.35, z: 0.06 + bounce * 0.45 }),
      lowerDir: vNorm({ x: -0.08 + sway * 0.05, y: -0.98, z: -0.04 - bounce * 0.32 }),
      isPlanted: true,
    };
    const rightLeg: LegKinematics = {
      tracked: true,
      upperDir: vNorm({ x: 0.1 + sway * 0.08, y: -0.96 + bounce * 0.35, z: 0.06 + bounce * 0.45 }),
      lowerDir: vNorm({ x: 0.08 + sway * 0.05, y: -0.98, z: -0.04 - bounce * 0.32 }),
      isPlanted: true,
    };
    const maxReach = Math.max(
      computeLegReachFraction(leftLeg),
      computeLegReachFraction(rightLeg)
    );
    return {
      tracked: true,
      pelvisRoll: sway * 0.08,
      pelvisYaw: sway * 0.12,
      hipOffsetX: sway * 0.44,
      crouchRatio: clampVal(0.995 - maxReach, 0, 0.35),
      jumpOffset: 0,
      leftLeg,
      rightLeg,
    };
  }

  // 全身模式一般待機或做上半身手勢時，保持雙腳自然踩穩並帶極輕微重心呼吸
  base.hipOffsetX = Math.sin(t * 0.9) * 0.025;
  return base;
}
