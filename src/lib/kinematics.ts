import {
  ArmKinematics,
  DemoPoseKey,
  FingerJointAngles,
  HandBasis3D,
  HandFingerRig,
  HandState,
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
  hand: HandState
): ArmKinematics {
  const sgn = vrmSide === 'left' ? 1 : -1;
  if (!hand.visible) {
    return createNeutralArmKinematics(vrmSide);
  }

  const L1 = 0.27; // 上臂長度
  const L2 = 0.25; // 前臂長度

  // 畫面中角色左肩 (+X, rightHand) 約在 x=0.63, y=0.67；右肩 (-X, leftHand) 約在 x=0.37, y=0.67
  const shoulderScreenX = vrmSide === 'left' ? 0.63 : 0.37;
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
 * 從 MediaPipe PoseLandmarker 解算上半身軀幹 3D 轉動與雙臂上臂／前臂真實 3D 向量，
 * 並與 HandLandmarker 手腕無縫融合
 */
export function solvePoseTorsoAndArms(
  poseWorld: PoseLandmarkItem[] | undefined,
  poseNorm: PoseLandmarkItem[] | undefined,
  isMirror: boolean,
  leftHand: HandState,
  rightHand: HandState
): {
  torso: TorsoKinematics;
  leftArm: ArmKinematics; // 畫面左側 -> VRM 'right'
  rightArm: ArmKinematics; // 畫面右側 -> VRM 'left'
  debugPosePoints: (Point2D | null)[];
} {
  if (!poseWorld || poseWorld.length < 17 || !poseNorm || poseNorm.length < 17) {
    return {
      torso: createNeutralTorsoKinematics(),
      leftArm: solveTwoBoneArmIK('right', leftHand),
      rightArm: solveTwoBoneArmIK('left', rightHand),
      debugPosePoints: [],
    };
  }

  // 當鏡像開啟時：畫面左側 (-X, VRM 'right') 對應玩家自身左臂 (11->13->15)；畫面右側 (+X, VRM 'left') 對應玩家自身右臂 (12->14->16)
  const screenLeftIdx = isMirror ? { s: 11, e: 13, w: 15, h: 23 } : { s: 12, e: 14, w: 16, h: 24 };
  const screenRightIdx = isMirror ? { s: 12, e: 14, w: 16, h: 24 } : { s: 11, e: 13, w: 15, h: 23 };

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
      return solveTwoBoneArmIK(vrmSide, hand);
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

  return {
    torso,
    leftArm: solveSingleSideArm(screenLeftIdx, 'right', leftHand),
    rightArm: solveSingleSideArm(screenRightIdx, 'left', rightHand),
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

  const isActiveRightScreen =
    vrmSide === 'left' &&
    (pose === 'peace_sign' ||
      pose === 'thumbs_up' ||
      pose === 'ok_sign' ||
      pose === 'fist_cheer' ||
      pose === 'wave_hand' ||
      pose === 'both_hands_up');
  const isActiveLeftScreen = vrmSide === 'right' && pose === 'both_hands_up';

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
