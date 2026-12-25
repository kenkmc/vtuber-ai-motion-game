'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRM, VRMHumanBoneName, VRMHumanoid, VRMUtils } from '@pixiv/three-vrm';
import {
  ArmKinematics,
  BodyTrackingMode,
  FingerJointAngles,
  HandState,
  LegKinematics,
  TrackingFrame,
} from '@/types/tracking';
import { clamp, damp } from '@/lib/motionFilter';
import { createNeutralLegKinematics } from '@/lib/kinematics';

const STAGE_FLOOR_Y = -1.112;

interface VRMAvatarProps {
  url: string;
  trackingRef: React.MutableRefObject<TrackingFrame>;
  aiSpeechRef?: React.MutableRefObject<{ speaking: boolean; mouthOpen: number }>;
  micMouthRef?: React.MutableRefObject<{ active: boolean; mouthOpen: number }>;
  bodyMode?: BodyTrackingMode;
  stageOffsetX?: number;
  combo?: number;
  onLoaded?: (modelName: string) => void;
  onError?: (errMsg: string) => void;
}

interface FingerBoneTriple {
  key: 'index' | 'middle' | 'ring' | 'little';
  bones: [VRMHumanBoneName, VRMHumanBoneName, VRMHumanBoneName];
}

const LEFT_FINGERS: FingerBoneTriple[] = [
  { key: 'index', bones: ['leftIndexProximal', 'leftIndexIntermediate', 'leftIndexDistal'] },
  { key: 'middle', bones: ['leftMiddleProximal', 'leftMiddleIntermediate', 'leftMiddleDistal'] },
  { key: 'ring', bones: ['leftRingProximal', 'leftRingIntermediate', 'leftRingDistal'] },
  { key: 'little', bones: ['leftLittleProximal', 'leftLittleIntermediate', 'leftLittleDistal'] },
];

const RIGHT_FINGERS: FingerBoneTriple[] = [
  { key: 'index', bones: ['rightIndexProximal', 'rightIndexIntermediate', 'rightIndexDistal'] },
  { key: 'middle', bones: ['rightMiddleProximal', 'rightMiddleIntermediate', 'rightMiddleDistal'] },
  { key: 'ring', bones: ['rightRingProximal', 'rightRingIntermediate', 'rightRingDistal'] },
  { key: 'little', bones: ['rightLittleProximal', 'rightLittleIntermediate', 'rightLittleDistal'] },
];

const LEFT_THUMB: [VRMHumanBoneName, VRMHumanBoneName, VRMHumanBoneName] = [
  'leftThumbMetacarpal',
  'leftThumbProximal',
  'leftThumbDistal',
];
const RIGHT_THUMB: [VRMHumanBoneName, VRMHumanBoneName, VRMHumanBoneName] = [
  'rightThumbMetacarpal',
  'rightThumbProximal',
  'rightThumbDistal',
];

// 重複使用的暫存數學物件，避免每幀 GC 配置開銷
const AXIS_X = new THREE.Vector3(1, 0, 0);
const _vRest = new THREE.Vector3();
const _vUpper = new THREE.Vector3();
const _vLower = new THREE.Vector3();
const _vEx = new THREE.Vector3();
const _vEy = new THREE.Vector3();
const _vEz = new THREE.Vector3();
const _vClampAxis = new THREE.Vector3();
const _matBasis = new THREE.Matrix4();
const _eulerTmp = new THREE.Euler();

const _qParentRig = new THREE.Quaternion();
const _qParentViewer = new THREE.Quaternion();
const _qUpperWorld = new THREE.Quaternion();
const _qUpperLocal = new THREE.Quaternion();
const _qLowerBase = new THREE.Quaternion();
const _qLowerWorld = new THREE.Quaternion();
const _qLowerLocal = new THREE.Quaternion();
const _qHandWorld = new THREE.Quaternion();
const _qHandLocal = new THREE.Quaternion();
const _qFootWorld = new THREE.Quaternion();
const _qFootLocal = new THREE.Quaternion();
const _qRel = new THREE.Quaternion();
const _qTwist = new THREE.Quaternion();
const _qTargetRig = new THREE.Quaternion();

function slerpAlpha(lambda: number, dt: number): number {
  return 1 - Math.exp(-lambda * Math.max(0.001, Math.min(dt, 0.1)));
}

/**
 * 將 Viewer Space (+X 畫面右, +Y 向上, +Z 朝鏡頭) 四元數轉換至 VRM Normalized Rig 空間
 * （自動相容 VRM 1.0 (rigSign = +1) 與 VRM 0.0 (rigSign = -1)）
 */
function viewerQuatToRig(q: THREE.Quaternion, rigSign: number, out: THREE.Quaternion): THREE.Quaternion {
  return out.set(q.x * rigSign, q.y, q.z * rigSign, q.w).normalize();
}

function slerpBoneEulerViewer(
  bone: THREE.Object3D | null,
  rx: number,
  ry: number,
  rz: number,
  rigSign: number,
  lambda: number,
  dt: number
) {
  if (!bone) return;
  _eulerTmp.set(rx, ry, rz, 'XYZ');
  _qRel.setFromEuler(_eulerTmp);
  viewerQuatToRig(_qRel, rigSign, _qTargetRig);
  bone.quaternion.slerp(_qTargetRig, slerpAlpha(lambda, dt));
}

/**
 * 限制局部手腕彎折角不超過人體生理極限（避免單幀遮擋造成手腕反向折彎）
 */
function clampQuatAngle(q: THREE.Quaternion, maxAngleRad: number) {
  if (q.w < 0) {
    q.set(-q.x, -q.y, -q.z, -q.w);
  }
  const clampedW = Math.min(1, Math.max(-1, q.w));
  const angle = 2 * Math.acos(clampedW);
  if (angle > maxAngleRad && angle > 1e-4) {
    const sinHalf = Math.sqrt(Math.max(1e-8, 1 - clampedW * clampedW));
    _vClampAxis.set(q.x / sinHalf, q.y / sinHalf, q.z / sinHalf);
    q.setFromAxisAngle(_vClampAxis, maxAngleRad);
  }
}

/**
 * 1:1 連續 3D 四元數驅動單側肩膀、上臂、前臂、手腕與五指共 15 個手指關節
 * 完全依據攝影機即時捕捉到的空間向量與手指彎曲度驅動，無任何寫死預設姿勢或假揮手動畫
 */
function driveArmAndFingers1To1(
  humanoid: VRMHumanoid,
  vrmSide: 'left' | 'right',
  arm: ArmKinematics,
  hand: HandState,
  rigSign: number,
  dt: number
) {
  // VRM 標準面向 +Z 時：leftUpperArm 沿 +X 延伸（畫面右側），rightUpperArm 沿 -X 延伸（畫面左側）
  const sgn = vrmSide === 'left' ? 1 : -1;

  const shoulder = humanoid.getNormalizedBoneNode(
    vrmSide === 'left' ? 'leftShoulder' : 'rightShoulder'
  );
  const upper = humanoid.getNormalizedBoneNode(
    vrmSide === 'left' ? 'leftUpperArm' : 'rightUpperArm'
  );
  const lower = humanoid.getNormalizedBoneNode(
    vrmSide === 'left' ? 'leftLowerArm' : 'rightLowerArm'
  );
  const wristBone = humanoid.getNormalizedBoneNode(
    vrmSide === 'left' ? 'leftHand' : 'rightHand'
  );

  // 1. 鎖骨／肩膀微幅自然聳肩連動
  if (shoulder) {
    slerpBoneEulerViewer(shoulder, 0, 0, sgn * arm.shoulderShrug, rigSign, 14, dt);
  }

  // 更新 Normalized 骨骼階層世界矩陣，以精準抵銷父層軀幹／鎖骨旋轉
  humanoid.normalizedHumanBonesRoot.updateMatrixWorld(true);

  if (upper && lower) {
    if (upper.parent) {
      upper.parent.getWorldQuaternion(_qParentRig);
      _qParentViewer.set(
        _qParentRig.x * rigSign,
        _qParentRig.y,
        _qParentRig.z * rigSign,
        _qParentRig.w
      ).normalize();
    } else {
      _qParentViewer.identity();
    }

    _vRest.set(sgn, 0, 0);
    _vUpper.set(arm.upperDir.x, arm.upperDir.y, arm.upperDir.z).normalize();
    _vLower.set(arm.lowerDir.x, arm.lowerDir.y, arm.lowerDir.z).normalize();

    // 2. 上臂 (UpperArm) 3D 指向四元數
    _qUpperWorld.setFromUnitVectors(_vRest, _vUpper);
    _qUpperLocal.copy(_qParentViewer).invert().multiply(_qUpperWorld);

    // 3. 前臂 (LowerArm) 基礎指向四元數 + 45% 解剖學前臂旋前／旋後扭轉分配
    _qLowerBase.setFromUnitVectors(_vRest, _vLower);

    if (hand.visible && hand.basis.hasOrientation) {
      _vEx.set(
        hand.basis.fingerDir.x * sgn,
        hand.basis.fingerDir.y * sgn,
        hand.basis.fingerDir.z * sgn
      ).normalize();
      _vEy.set(
        hand.basis.dorsalDir.x,
        hand.basis.dorsalDir.y,
        hand.basis.dorsalDir.z
      ).normalize();
      _vEz.set(
        hand.basis.radialDir.x,
        hand.basis.radialDir.y,
        hand.basis.radialDir.z
      ).normalize();

      _matBasis.makeBasis(_vEx, _vEy, _vEz);
      _qHandWorld.setFromRotationMatrix(_matBasis);

      // 分解手掌相對前臂繞骨軸 (+X) 的軸向翻掌角，將 45% 分配給前臂避免手腕皮膚扭曲
      _qRel.copy(_qLowerBase).invert().multiply(_qHandWorld);
      if (_qRel.w < 0) {
        _qRel.set(-_qRel.x, -_qRel.y, -_qRel.z, -_qRel.w);
      }
      const twistAngle = clamp(2 * Math.atan2(_qRel.x, _qRel.w), -1.65, 1.65);
      _qTwist.setFromAxisAngle(AXIS_X, twistAngle * 0.45);
      _qLowerWorld.copy(_qLowerBase).multiply(_qTwist);

      _qHandLocal.copy(_qLowerWorld).invert().multiply(_qHandWorld);
      clampQuatAngle(_qHandLocal, 1.42);
    } else {
      _qLowerWorld.copy(_qLowerBase);
      _qHandLocal.identity();
    }

    _qLowerLocal.copy(_qUpperWorld).invert().multiply(_qLowerWorld);

    const armSpeed = arm.tracked ? 18 : 11;
    viewerQuatToRig(_qUpperLocal, rigSign, _qTargetRig);
    upper.quaternion.slerp(_qTargetRig, slerpAlpha(armSpeed, dt));

    viewerQuatToRig(_qLowerLocal, rigSign, _qTargetRig);
    lower.quaternion.slerp(_qTargetRig, slerpAlpha(armSpeed + 2, dt));

    if (wristBone) {
      viewerQuatToRig(_qHandLocal, rigSign, _qTargetRig);
      wristBone.quaternion.slerp(_qTargetRig, slerpAlpha(20, dt));
    }
  }

  // 4. 四指（食指、中指、無名指、小指）三節關節獨立連續屈曲與分指驅動
  const fingerTriples = vrmSide === 'left' ? LEFT_FINGERS : RIGHT_FINGERS;
  for (const fg of fingerTriples) {
    const angles: FingerJointAngles = hand.fingers[fg.key];
    const curls = [angles.proximal, angles.intermediate, angles.distal];

    for (let jIdx = 0; jIdx < 3; jIdx++) {
      const fb = humanoid.getNormalizedBoneNode(fg.bones[jIdx]);
      if (fb) {
        const rotZ = -sgn * curls[jIdx];
        const rotY = jIdx === 0 ? sgn * angles.splay : 0;
        slerpBoneEulerViewer(fb, 0, rotY, rotZ, rigSign, 24, dt);
      }
    }
  }

  // 5. 大拇指三節關節（對掌收合 Opposition + 外展上翹 Lift + 指間彎曲）
  const thumbBones = vrmSide === 'left' ? LEFT_THUMB : RIGHT_THUMB;
  const { opposition, lift, proximal, distal } = hand.fingers.thumb;

  const tb0 = humanoid.getNormalizedBoneNode(thumbBones[0]);
  if (tb0) {
    slerpBoneEulerViewer(tb0, 0, sgn * opposition * 0.82, sgn * lift, rigSign, 24, dt);
  }
  const tb1 = humanoid.getNormalizedBoneNode(thumbBones[1]);
  if (tb1) {
    slerpBoneEulerViewer(
      tb1,
      0,
      sgn * (opposition * 0.7 + proximal * 0.55),
      sgn * (lift * 0.35 - proximal * 0.22),
      rigSign,
      24,
      dt
    );
  }
  const tb2 = humanoid.getNormalizedBoneNode(thumbBones[2]);
  if (tb2) {
    slerpBoneEulerViewer(
      tb2,
      0,
      sgn * (opposition * 0.32 + distal * 0.8),
      sgn * (-distal * 0.18),
      rigSign,
      24,
      dt
    );
  }
}

/**
 * 1:1 連續 3D 四元數驅動單側大腿 (UpperLeg)、小腿 (LowerLeg) 與腳掌貼地／離地角度 (Foot)
 */
function driveLeg1To1(
  humanoid: VRMHumanoid,
  vrmSide: 'left' | 'right',
  leg: LegKinematics,
  pelvisYaw: number,
  rigSign: number,
  dt: number
) {
  const sgn = vrmSide === 'left' ? 1 : -1;
  const upperLeg = humanoid.getNormalizedBoneNode(
    vrmSide === 'left' ? 'leftUpperLeg' : 'rightUpperLeg'
  );
  const lowerLeg = humanoid.getNormalizedBoneNode(
    vrmSide === 'left' ? 'leftLowerLeg' : 'rightLowerLeg'
  );
  const footBone = humanoid.getNormalizedBoneNode(
    vrmSide === 'left' ? 'leftFoot' : 'rightFoot'
  );

  if (!upperLeg || !lowerLeg) return;

  humanoid.normalizedHumanBonesRoot.updateMatrixWorld(true);

  if (upperLeg.parent) {
    upperLeg.parent.getWorldQuaternion(_qParentRig);
    _qParentViewer.set(
      _qParentRig.x * rigSign,
      _qParentRig.y,
      _qParentRig.z * rigSign,
      _qParentRig.w
    ).normalize();
  } else {
    _qParentViewer.identity();
  }

  // VRM 標準站姿下，大腿與小腿在 T-pose 的靜止延伸方向皆為垂直向下 (0, -1, 0)
  _vRest.set(0, -1, 0);
  _vUpper.set(leg.upperDir.x, leg.upperDir.y, leg.upperDir.z).normalize();
  _vLower.set(leg.lowerDir.x, leg.lowerDir.y, leg.lowerDir.z).normalize();

  _qUpperWorld.setFromUnitVectors(_vRest, _vUpper);
  _qUpperLocal.copy(_qParentViewer).invert().multiply(_qUpperWorld);

  _qLowerWorld.setFromUnitVectors(_vRest, _vLower);
  _qLowerLocal.copy(_qUpperWorld).invert().multiply(_qLowerWorld);

  const legSpeed = leg.tracked ? 16 : 10;
  viewerQuatToRig(_qUpperLocal, rigSign, _qTargetRig);
  upperLeg.quaternion.slerp(_qTargetRig, slerpAlpha(legSpeed, dt));

  viewerQuatToRig(_qLowerLocal, rigSign, _qTargetRig);
  lowerLeg.quaternion.slerp(_qTargetRig, slerpAlpha(legSpeed + 2, dt));

  if (footBone) {
    const footYaw = clamp(pelvisYaw * 0.65 + sgn * 0.07, -0.45, 0.45);
    if (leg.isPlanted) {
      // 支撐腳踩地時：保持鞋底水平貼合木地板，避免深蹲時鞋尖刺入地面
      _eulerTmp.set(0, footYaw, 0, 'YXZ');
      _qFootWorld.setFromEuler(_eulerTmp);
    } else {
      // 抬腿或跳躍離地時：腳踝順著小腿自然微壓腳背 (+0.20 rad)
      _eulerTmp.set(0.2, footYaw * 0.5, 0, 'YXZ');
      _qRel.setFromEuler(_eulerTmp);
      _qFootWorld.copy(_qLowerWorld).multiply(_qRel);
    }

    _qFootLocal.copy(_qLowerWorld).invert().multiply(_qFootWorld);
    clampQuatAngle(_qFootLocal, 0.92);
    viewerQuatToRig(_qFootLocal, rigSign, _qTargetRig);
    footBone.quaternion.slerp(_qTargetRig, slerpAlpha(18, dt));
  }
}

export default function VRMAvatar({
  url,
  trackingRef,
  aiSpeechRef,
  micMouthRef,
  bodyMode = 'half',
  stageOffsetX = 0,
  combo = 0,
  onLoaded,
  onError,
}: VRMAvatarProps) {
  const [vrm, setVrm] = useState<VRM | null>(null);
  const vrmRef = useRef<VRM | null>(null);
  const halfBodyBaseYRef = useRef<number>(-1.0);
  const fullBodyBaseYRef = useRef<number>(STAGE_FLOOR_Y);
  const legLengthRef = useRef<number>(0.78);
  const rigSignRef = useRef<number>(1);
  const bodyModeRef = useRef<BodyTrackingMode>(bodyMode);
  const stageOffsetXRef = useRef<number>(stageOffsetX);

  useEffect(() => {
    bodyModeRef.current = bodyMode;
  }, [bodyMode]);
  useEffect(() => {
    stageOffsetXRef.current = stageOffsetX;
  }, [stageOffsetX]);

  useEffect(() => {
    let cancelled = false;
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));

    loader.load(
      url,
      (gltf) => {
        if (cancelled) return;
        const loadedVrm = gltf.userData.vrm as VRM | undefined;
        if (!loadedVrm) {
          onError?.('此檔案不包含有效的 VRM 模型資料，已自動切回預設角色。');
          return;
        }

        // 偵測 VRM 1.0 (+1) 與 VRM 0.0 (-1) 骨骼空間朝向，確保任何自訂 VRM 皆精準同步
        const leftLowerNode = loadedVrm.humanoid?.getNormalizedBoneNode('leftLowerArm');
        const metaVer = (loadedVrm.meta as { metaVersion?: string } | undefined)?.metaVersion;
        if (metaVer === '0' || (leftLowerNode && leftLowerNode.position.x < 0)) {
          rigSignRef.current = -1;
        } else {
          rigSignRef.current = 1;
        }

        VRMUtils.removeUnnecessaryVertices(gltf.scene);
        VRMUtils.rotateVRM0(loadedVrm);

        loadedVrm.scene.traverse((obj) => {
          obj.frustumCulled = false;
        });

        loadedVrm.scene.position.set(0, 0, 0);
        loadedVrm.scene.updateMatrixWorld(true);

        // 量測鞋底最低點與實際大腿+小腿骨骼總長，確保全身模式下任何身高的 VRM 皆精準站在木地板上！
        const bbox = new THREE.Box3().setFromObject(loadedVrm.scene);
        const soleLocalY = Number.isFinite(bbox.min.y) ? bbox.min.y : 0;
        fullBodyBaseYRef.current = STAGE_FLOOR_Y - soleLocalY;

        const hipJoint = loadedVrm.humanoid?.getNormalizedBoneNode('leftUpperLeg');
        const kneeJoint = loadedVrm.humanoid?.getNormalizedBoneNode('leftLowerLeg');
        const footJoint = loadedVrm.humanoid?.getNormalizedBoneNode('leftFoot');
        if (hipJoint && kneeJoint && footJoint) {
          const pH = new THREE.Vector3();
          const pK = new THREE.Vector3();
          const pF = new THREE.Vector3();
          hipJoint.getWorldPosition(pH);
          kneeJoint.getWorldPosition(pK);
          footJoint.getWorldPosition(pF);
          legLengthRef.current = clamp(pH.distanceTo(pK) + pK.distanceTo(pF), 0.45, 1.15);
        } else {
          legLengthRef.current = 0.78;
        }

        const headNode = loadedVrm.humanoid?.getNormalizedBoneNode('head');
        if (headNode) {
          const headWorldPos = new THREE.Vector3();
          headNode.getWorldPosition(headWorldPos);
          halfBodyBaseYRef.current = 0.30 - headWorldPos.y;
        } else {
          halfBodyBaseYRef.current = -1.0;
        }
        loadedVrm.scene.position.x = stageOffsetXRef.current;
        loadedVrm.scene.position.y =
          bodyModeRef.current === 'full'
            ? fullBodyBaseYRef.current
            : halfBodyBaseYRef.current;

        if (vrmRef.current) {
          VRMUtils.deepDispose(vrmRef.current.scene);
        }

        vrmRef.current = loadedVrm;
        setVrm(loadedVrm);
        const metaName =
          (loadedVrm.meta as { name?: string; title?: string } | undefined)?.name ||
          (loadedVrm.meta as { name?: string; title?: string } | undefined)?.title ||
          '自訂 VRM 角色';
        onLoaded?.(metaName);
      },
      undefined,
      () => {
        if (!cancelled) {
          onError?.('讀取 .vrm 模型檔案失敗，請確認檔案格式是否正確。');
        }
      }
    );

    return () => {
      cancelled = true;
    };
  }, [url, onLoaded, onError]);

  useEffect(() => {
    return () => {
      if (vrmRef.current) {
        VRMUtils.deepDispose(vrmRef.current.scene);
        vrmRef.current = null;
      }
    };
  }, []);

  useFrame((state, delta) => {
    const currentVrm = vrmRef.current;
    if (!currentVrm) return;

    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const rigSign = rigSignRef.current;
    const frame = trackingRef.current;
    const {
      expressions,
      head,
      headPosition,
      torso,
      leftArm,
      rightArm,
      lowerBody,
      leftHand,
      rightHand,
    } = frame;
    const isFullBody = bodyModeRef.current === 'full';

    // 1. 身體 3D 位移（半身模式跟隨頭部構圖；全身模式精準踩在木地板並支援深蹲接地、跳躍與左右走位）
    const celebrateBounce = combo >= 3 ? Math.abs(Math.sin(t * 6.5)) * 0.012 : 0;
    const breathY = Math.sin(t * 2.1) * 0.005 + celebrateBounce;
    const targetY = isFullBody
      ? fullBodyBaseYRef.current +
        breathY -
        lowerBody.crouchRatio * legLengthRef.current +
        lowerBody.jumpOffset
      : halfBodyBaseYRef.current + breathY + headPosition.y * 0.25;
    const localX = isFullBody
      ? lowerBody.tracked
        ? lowerBody.hipOffsetX
        : headPosition.x * 0.55
      : headPosition.x * 0.42;
    const targetX = stageOffsetXRef.current + localX;
    const targetZ = isFullBody ? headPosition.z * 0.25 : headPosition.z * 0.35;

    currentVrm.scene.position.y = damp(currentVrm.scene.position.y, targetY, 14, dt);
    currentVrm.scene.position.x = damp(currentVrm.scene.position.x, targetX, 12, dt);
    currentVrm.scene.position.z = damp(currentVrm.scene.position.z, targetZ, 10, dt);

    // 2. 五官 BlendShape 與 5 母音嘴型 (aa / ih / ou / ee / oh) 即時映射
    const em = currentVrm.expressionManager;
    if (em) {
      em.setValue('blinkRight', expressions.blinkLeft);
      em.setValue('blinkLeft', expressions.blinkRight);

      const aiSpeaking = Boolean(aiSpeechRef?.current?.speaking);
      const aiMouth = aiSpeaking ? aiSpeechRef?.current?.mouthOpen ?? 0 : 0;
      const micActive = Boolean(micMouthRef?.current?.active);
      const micMouth = micActive ? micMouthRef?.current?.mouthOpen ?? 0 : 0;
      const externalVoiceMouth = Math.max(aiMouth, micMouth);

      // 正規化母音總權重，避免大嘴說話時多組母音疊加破圖
      let vAa = Math.max(expressions.mouthOpen * 0.95, externalVoiceMouth * 0.85);
      let vOu = expressions.mouthPucker * 0.88;
      let vOh = Math.max(expressions.mouthOh * 0.72, externalVoiceMouth * 0.26);
      let vIh = expressions.mouthIh * 0.65;
      let vEe = Math.max(
        Math.min(0.62, expressions.mouthSmile * 0.68),
        aiSpeaking || (micActive && micMouth > 0.12) ? 0.2 : 0
      );
      const vowelSum = vAa + vOu + vOh + vIh + vEe;
      if (vowelSum > 1.15) {
        const scale = 1.15 / vowelSum;
        vAa *= scale;
        vOu *= scale;
        vOh *= scale;
        vIh *= scale;
        vEe *= scale;
      }

      em.setValue('aa', vAa);
      em.setValue('ou', vOu);
      em.setValue('oh', vOh);
      em.setValue('ih', vIh);
      em.setValue('ee', vEe);

      const maxBlink = Math.max(expressions.blinkLeft, expressions.blinkRight);
      const laughEyeWeight = Math.max(0, (expressions.mouthSmile - 0.65) / 0.35);
      em.setValue('happy', laughEyeWeight * (1 - maxBlink * 0.88) * 0.85);
      em.setValue('surprised', expressions.browUp * 0.78);
      em.setValue('angry', expressions.browDown * 0.45);
      em.setValue('relaxed', Math.max(0, 0.14 - expressions.mouthOpen * 0.3 - maxBlink * 0.2));
    }

    // 3. 全身／上半身骨骼四元數驅動
    const humanoid = currentVrm.humanoid;
    if (humanoid) {
      const hips = humanoid.getNormalizedBoneNode('hips');
      const spine = humanoid.getNormalizedBoneNode('spine');
      const chest = humanoid.getNormalizedBoneNode('chest');
      const upperChest = humanoid.getNormalizedBoneNode('upperChest');
      const neck = humanoid.getNormalizedBoneNode('neck');
      const headBone = humanoid.getNormalizedBoneNode('head');
      const leftEyeBone = humanoid.getNormalizedBoneNode('leftEye');
      const rightEyeBone = humanoid.getNormalizedBoneNode('rightEye');

      // 骨盆微幅連動（僅全身模式啟用）
      const hipYaw = isFullBody && lowerBody.tracked ? lowerBody.pelvisYaw * 0.5 : 0;
      const hipRoll = isFullBody && lowerBody.tracked ? lowerBody.pelvisRoll * 0.55 : 0;
      if (hips) {
        slerpBoneEulerViewer(hips, 0, hipYaw, -hipRoll, rigSign, 12, dt);
      }

      // 軀幹旋轉：扣除骨盆已承擔的轉角，避免上身雙重疊加
      const torsoPitch = torso.hasPose
        ? torso.pitch + (head.pitch < -0.12 ? head.pitch * 0.2 : 0)
        : head.pitch < -0.1
        ? head.pitch * 0.25
        : 0;
      const rawTorsoYaw = torso.hasPose ? torso.yaw : head.yaw * 0.22;
      const rawTorsoRoll = torso.hasPose ? torso.roll : head.roll * 0.2;
      const torsoYaw = rawTorsoYaw - hipYaw;
      const torsoRoll = rawTorsoRoll - hipRoll;

      slerpBoneEulerViewer(
        spine,
        -torsoPitch * 0.55,
        torsoYaw * 0.55,
        -torsoRoll * 0.55,
        rigSign,
        12,
        dt
      );
      slerpBoneEulerViewer(
        chest,
        -torsoPitch * 0.35 + Math.sin(t * 2.1) * 0.012,
        torsoYaw * 0.35,
        -torsoRoll * 0.35,
        rigSign,
        12,
        dt
      );
      if (upperChest) {
        slerpBoneEulerViewer(
          upperChest,
          -torsoPitch * 0.12,
          torsoYaw * 0.12,
          -torsoRoll * 0.12,
          rigSign,
          12,
          dt
        );
      }

      // 扣除骨盆與軀幹已吸收的旋轉量，確保頸部與頭部呈現真實世界角度不雙倍疊加
      const relPitch = clamp(head.pitch - torsoPitch * 0.55, -0.75, 0.75);
      const relYaw = clamp(head.yaw - (hipYaw + torsoYaw * 0.55), -0.95, 0.95);
      const relRoll = clamp(head.roll - (hipRoll + torsoRoll * 0.55), -0.75, 0.75);

      slerpBoneEulerViewer(neck, -relPitch * 0.36, relYaw * 0.36, -relRoll * 0.36, rigSign, 18, dt);
      slerpBoneEulerViewer(
        headBone,
        -relPitch * 0.64,
        relYaw * 0.64,
        -relRoll * 0.64,
        rigSign,
        22,
        dt
      );

      // 真實眼球虹膜視線驅動
      if (leftEyeBone && rightEyeBone) {
        const eyeYaw = clamp(expressions.eyeGazeX * 0.22 + relYaw * 0.06, -0.26, 0.26);
        const eyePitch = clamp(-expressions.eyeGazeY * 0.16 - relPitch * 0.05, -0.18, 0.18);
        slerpBoneEulerViewer(leftEyeBone, eyePitch, eyeYaw, 0, rigSign, 24, dt);
        slerpBoneEulerViewer(rightEyeBone, eyePitch, eyeYaw, 0, rigSign, 24, dt);
      }

      // 畫面左側 (leftArm / leftHand) 對應角色右臂 ('right')；畫面右側 (rightArm / rightHand) 對應角色左臂 ('left')
      driveArmAndFingers1To1(humanoid, 'right', leftArm, leftHand, rigSign, dt);
      driveArmAndFingers1To1(humanoid, 'left', rightArm, rightHand, rigSign, dt);

      // 下半身雙腿：全身模式即時 1:1 驅動大腿／小腿／腳踝接地，半身模式自動平滑鎖定穩定站姿
      const activeLeftLeg = isFullBody ? lowerBody.leftLeg : createNeutralLegKinematics('right');
      const activeRightLeg = isFullBody ? lowerBody.rightLeg : createNeutralLegKinematics('left');
      const activePelvisYaw = isFullBody ? lowerBody.pelvisYaw : 0;
      driveLeg1To1(humanoid, 'right', activeLeftLeg, activePelvisYaw, rigSign, dt);
      driveLeg1To1(humanoid, 'left', activeRightLeg, activePelvisYaw, rigSign, dt);
    }

    currentVrm.update(dt);
  });

  if (!vrm) return null;
  return <primitive object={vrm.scene} />;
}
