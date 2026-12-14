'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRM, VRMHumanBoneName, VRMHumanoid, VRMUtils } from '@pixiv/three-vrm';
import { HandGesture, HandState, TrackingFrame } from '@/types/tracking';
import { damp } from '@/lib/motionFilter';

interface VRMAvatarProps {
  url: string;
  trackingRef: React.MutableRefObject<TrackingFrame>;
  combo?: number;
  onLoaded?: (modelName: string) => void;
  onError?: (errMsg: string) => void;
}

interface FingerGroupSpec {
  key: 'index' | 'middle' | 'ring' | 'little';
  bones: VRMHumanBoneName[];
  restWeight: number;
}

const LEFT_FINGERS: FingerGroupSpec[] = [
  { key: 'index', bones: ['leftIndexProximal', 'leftIndexIntermediate', 'leftIndexDistal'], restWeight: 0.7 },
  { key: 'middle', bones: ['leftMiddleProximal', 'leftMiddleIntermediate', 'leftMiddleDistal'], restWeight: 0.85 },
  { key: 'ring', bones: ['leftRingProximal', 'leftRingIntermediate', 'leftRingDistal'], restWeight: 1.0 },
  { key: 'little', bones: ['leftLittleProximal', 'leftLittleIntermediate', 'leftLittleDistal'], restWeight: 1.15 },
];

const RIGHT_FINGERS: FingerGroupSpec[] = [
  { key: 'index', bones: ['rightIndexProximal', 'rightIndexIntermediate', 'rightIndexDistal'], restWeight: 0.7 },
  { key: 'middle', bones: ['rightMiddleProximal', 'rightMiddleIntermediate', 'rightMiddleDistal'], restWeight: 0.85 },
  { key: 'ring', bones: ['rightRingProximal', 'rightRingIntermediate', 'rightRingDistal'], restWeight: 1.0 },
  { key: 'little', bones: ['rightLittleProximal', 'rightLittleIntermediate', 'rightLittleDistal'], restWeight: 1.15 },
];

const LEFT_THUMB: VRMHumanBoneName[] = ['leftThumbMetacarpal', 'leftThumbProximal', 'leftThumbDistal'];
const RIGHT_THUMB: VRMHumanBoneName[] = ['rightThumbMetacarpal', 'rightThumbProximal', 'rightThumbDistal'];

/**
 * 依據 AI 手勢類別計算單指彎曲度與分指開合角（支援 ✌️ V字、👍 比讚、👌 OK、✊ 握拳、👋 揮手張掌）
 */
function getFingerTargetPose(
  gesture: HandGesture,
  fingerKey: FingerGroupSpec['key'],
  openness: number,
  visible: boolean,
  restWeight: number
): { curl: number; splay: number } {
  if (!visible) {
    return { curl: 0.22 * restWeight, splay: 0 };
  }
  switch (gesture) {
    case 'peace':
      // ✌️ 食指與中指伸直並張開成 V 字，無名指與小指收攏進掌心
      if (fingerKey === 'index') return { curl: 0.02, splay: -0.22 };
      if (fingerKey === 'middle') return { curl: 0.02, splay: 0.18 };
      return { curl: 1.28, splay: 0 };
    case 'thumbs_up':
      // 👍 四指緊握成拳（由大拇指單獨朝上豎起）
      return { curl: 1.32, splay: 0 };
    case 'ok_sign':
      // 👌 食指彎曲與拇指捏圈，中指／無名指／小指優雅伸展微張
      if (fingerKey === 'index') return { curl: 0.92, splay: -0.06 };
      if (fingerKey === 'middle') return { curl: 0.06, splay: 0.06 };
      if (fingerKey === 'ring') return { curl: 0.08, splay: 0.12 };
      return { curl: 0.1, splay: 0.18 };
    case 'fist':
      // ✊ 握拳加油
      return { curl: 1.32, splay: 0 };
    case 'wave':
    case 'open_palm':
      return {
        curl: 0.05,
        splay:
          fingerKey === 'index'
            ? -0.1
            : fingerKey === 'middle'
            ? -0.03
            : fingerKey === 'ring'
            ? 0.04
            : 0.11,
      };
    default:
      return { curl: (1 - openness) * 0.65 * restWeight, splay: 0 };
  }
}

function driveArmAndFingers(
  humanoid: VRMHumanoid,
  vrmSide: 'left' | 'right',
  hand: HandState,
  t: number,
  dt: number
) {
  // VRM 標準面向 +Z 時：leftUpperArm 沿 +X 延伸（對應畫面右側手），rightUpperArm 沿 -X 延伸（對應畫面左側手）
  const sgn = vrmSide === 'left' ? 1 : -1;
  const upper = humanoid.getNormalizedBoneNode(
    vrmSide === 'left' ? 'leftUpperArm' : 'rightUpperArm'
  );
  const lower = humanoid.getNormalizedBoneNode(
    vrmSide === 'left' ? 'leftLowerArm' : 'rightLowerArm'
  );
  const wristBone = humanoid.getNormalizedBoneNode(
    vrmSide === 'left' ? 'leftHand' : 'rightHand'
  );

  if (upper && lower) {
    if (hand.visible && hand.isRaised) {
      const g = hand.gesture;
      if (g === 'peace' || g === 'ok_sign') {
        // ✌️ / 👌：手肘自然彎曲抬至臉頰肩膀旁，手心朝向正面鏡頭展示清晰手勢！
        const gentleBob = Math.sin(t * 4.5) * 0.03;
        upper.rotation.z = damp(upper.rotation.z, sgn * (-0.32 + gentleBob), 15, dt);
        upper.rotation.y = damp(upper.rotation.y, sgn * -0.34, 15, dt);
        lower.rotation.z = damp(lower.rotation.z, sgn * 1.42, 16, dt);
        lower.rotation.y = damp(lower.rotation.y, sgn * -0.22, 15, dt);
        if (wristBone) {
          wristBone.rotation.x = damp(wristBone.rotation.x, -1.45, 18, dt);
          wristBone.rotation.z = damp(wristBone.rotation.z, sgn * -0.12, 16, dt);
          wristBone.rotation.y = damp(wristBone.rotation.y, 0, 16, dt);
        }
      } else if (g === 'thumbs_up') {
        // 👍：前臂抬至胸前，手腕轉正讓大拇指朝正上方 (+Y) 豎起！
        const pump = Math.sin(t * 5) * 0.025;
        upper.rotation.z = damp(upper.rotation.z, sgn * -0.58, 15, dt);
        upper.rotation.y = damp(upper.rotation.y, sgn * -0.48, 15, dt);
        lower.rotation.z = damp(lower.rotation.z, sgn * (0.68 + pump), 16, dt);
        lower.rotation.y = damp(lower.rotation.y, sgn * -0.62, 15, dt);
        if (wristBone) {
          wristBone.rotation.x = damp(wristBone.rotation.x, -1.52, 18, dt);
          wristBone.rotation.z = damp(wristBone.rotation.z, sgn * -0.08, 16, dt);
          wristBone.rotation.y = damp(wristBone.rotation.y, 0, 16, dt);
        }
      } else if (g === 'fist') {
        // ✊：活力握拳打氣姿勢（手肘彎曲輕快上下打氣）
        const cheerPump = Math.sin(t * 9) * 0.08;
        upper.rotation.z = damp(upper.rotation.z, sgn * (-0.22 + cheerPump), 15, dt);
        upper.rotation.y = damp(upper.rotation.y, sgn * -0.32, 15, dt);
        lower.rotation.z = damp(lower.rotation.z, sgn * (1.35 + cheerPump * 0.5), 16, dt);
        lower.rotation.y = damp(lower.rotation.y, sgn * -0.2, 15, dt);
        if (wristBone) {
          wristBone.rotation.x = damp(wristBone.rotation.x, -1.35, 16, dt);
          wristBone.rotation.z = damp(wristBone.rotation.z, 0, 16, dt);
        }
      } else {
        // 👋 揮手 / 🙌 高舉歡呼
        const wave = Math.sin(t * 13) * (0.14 + hand.waveIntensity * 0.45);
        upper.rotation.z = damp(
          upper.rotation.z,
          sgn * (0.32 - (hand.wrist.y - 0.35) * 0.5),
          14,
          dt
        );
        upper.rotation.y = damp(upper.rotation.y, sgn * -0.28, 14, dt);
        lower.rotation.z = damp(lower.rotation.z, sgn * 1.05 + wave, 18, dt);
        lower.rotation.y = damp(lower.rotation.y, sgn * -0.15, 14, dt);
        if (wristBone) {
          wristBone.rotation.x = damp(wristBone.rotation.x, -1.28, 16, dt);
          wristBone.rotation.z = damp(wristBone.rotation.z, wave * 0.45, 18, dt);
        }
      }
    } else {
      // 自然放鬆垂放於身體兩側
      const idleSway = Math.sin(t * 1.8) * 0.025;
      upper.rotation.z = damp(upper.rotation.z, sgn * (-0.96 - idleSway), 10, dt);
      upper.rotation.y = damp(upper.rotation.y, sgn * -0.12, 10, dt);
      lower.rotation.z = damp(lower.rotation.z, sgn * -0.14, 10, dt);
      lower.rotation.y = damp(lower.rotation.y, sgn * -0.3, 10, dt);
      if (wristBone) {
        wristBone.rotation.x = damp(wristBone.rotation.x, 0, 10, dt);
        wristBone.rotation.z = damp(wristBone.rotation.z, sgn * -0.12, 10, dt);
        wristBone.rotation.y = damp(wristBone.rotation.y, 0, 10, dt);
      }
    }
  }

  // 四指關節驅動
  const fingerGroups = vrmSide === 'left' ? LEFT_FINGERS : RIGHT_FINGERS;
  for (const fg of fingerGroups) {
    const { curl, splay } = getFingerTargetPose(
      hand.gesture,
      fg.key,
      hand.openness,
      hand.visible && hand.isRaised,
      fg.restWeight
    );
    fg.bones.forEach((bname, jIdx) => {
      const fb = humanoid.getNormalizedBoneNode(bname);
      if (fb) {
        fb.rotation.z = damp(fb.rotation.z, -sgn * curl, 18, dt);
        if (jIdx === 0) {
          fb.rotation.y = damp(fb.rotation.y, sgn * splay, 18, dt);
        }
      }
    });
  }

  // 大拇指關節驅動（比讚時完全伸直上翹；比 V / 握拳 / OK 時向掌心收合）
  const thumbBones = vrmSide === 'left' ? LEFT_THUMB : RIGHT_THUMB;
  const g = hand.visible && hand.isRaised ? hand.gesture : 'none';
  let thumbFoldY = 0.15;
  let thumbLiftZ = 0.0;
  if (g === 'thumbs_up') {
    thumbFoldY = -0.15;
    thumbLiftZ = 0.32;
  } else if (g === 'peace' || g === 'fist') {
    thumbFoldY = 0.72;
    thumbLiftZ = -0.22;
  } else if (g === 'ok_sign') {
    thumbFoldY = 0.58;
    thumbLiftZ = -0.12;
  }
  thumbBones.forEach((tbName, idx) => {
    const tb = humanoid.getNormalizedBoneNode(tbName);
    if (tb) {
      tb.rotation.y = damp(tb.rotation.y, sgn * thumbFoldY * (idx === 0 ? 0.8 : 1.0), 18, dt);
      tb.rotation.z = damp(tb.rotation.z, sgn * thumbLiftZ * (idx === 0 ? 1.0 : 0.35), 18, dt);
    }
  });
}

export default function VRMAvatar({
  url,
  trackingRef,
  combo = 0,
  onLoaded,
  onError,
}: VRMAvatarProps) {
  const [vrm, setVrm] = useState<VRM | null>(null);
  const vrmRef = useRef<VRM | null>(null);
  const baseYRef = useRef<number>(-1.0);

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

        VRMUtils.removeUnnecessaryVertices(gltf.scene);
        VRMUtils.rotateVRM0(loadedVrm);

        loadedVrm.scene.traverse((obj) => {
          obj.frustumCulled = false;
        });

        loadedVrm.scene.updateMatrixWorld(true);
        const headNode = loadedVrm.humanoid?.getNormalizedBoneNode('head');
        if (headNode) {
          const headWorldPos = new THREE.Vector3();
          headNode.getWorldPosition(headWorldPos);
          baseYRef.current = 0.30 - headWorldPos.y;
        } else {
          baseYRef.current = -1.0;
        }
        loadedVrm.scene.position.y = baseYRef.current;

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
    const frame = trackingRef.current;
    const { expressions, head, headPosition, leftHand, rightHand } = frame;

    const celebrateBounce = combo >= 3 ? Math.abs(Math.sin(t * 6.5)) * 0.016 : 0;
    const breathY = Math.sin(t * 2.1) * 0.007 + celebrateBounce;
    currentVrm.scene.position.y = damp(
      currentVrm.scene.position.y,
      baseYRef.current + breathY + headPosition.y * 0.22,
      10,
      dt
    );
    currentVrm.scene.position.x = damp(
      currentVrm.scene.position.x,
      headPosition.x * 0.35,
      10,
      dt
    );

    const em = currentVrm.expressionManager;
    if (em) {
      em.setValue('blinkRight', expressions.blinkLeft);
      em.setValue('blinkLeft', expressions.blinkRight);
      em.setValue('aa', expressions.mouthOpen * 0.95);
      em.setValue('ou', expressions.mouthPucker * 0.92);
      const maxBlink = Math.max(expressions.blinkLeft, expressions.blinkRight);
      const laughEyeWeight = Math.max(0, (expressions.mouthSmile - 0.62) / 0.38);
      em.setValue('happy', laughEyeWeight * (1 - maxBlink * 0.85) * 0.92);
      em.setValue('ee', Math.min(0.65, expressions.mouthSmile * 0.72));
      em.setValue('surprised', expressions.browUp * 0.78);
      em.setValue('relaxed', Math.max(0, 0.18 - expressions.mouthOpen * 0.3 - maxBlink * 0.2));
    }

    const humanoid = currentVrm.humanoid;
    if (humanoid) {
      const spine = humanoid.getNormalizedBoneNode('spine');
      const chest = humanoid.getNormalizedBoneNode('chest');
      const neck = humanoid.getNormalizedBoneNode('neck');
      const headBone = humanoid.getNormalizedBoneNode('head');
      const leftEyeBone = humanoid.getNormalizedBoneNode('leftEye');
      const rightEyeBone = humanoid.getNormalizedBoneNode('rightEye');

      if (spine) {
        spine.rotation.z = damp(spine.rotation.z, -head.roll * 0.16, 10, dt);
        spine.rotation.y = damp(spine.rotation.y, head.yaw * 0.18, 10, dt);
        // 低頭敬禮時脊椎微幅前傾，呈現自然校園問候禮儀
        spine.rotation.x = damp(
          spine.rotation.x,
          head.pitch < -0.1 ? -head.pitch * 0.22 : 0,
          10,
          dt
        );
      }
      if (chest) {
        chest.rotation.x = Math.sin(t * 2.1) * 0.015;
        chest.rotation.z = damp(chest.rotation.z, -head.roll * 0.1, 10, dt);
      }
      if (neck) {
        neck.rotation.x = damp(neck.rotation.x, -head.pitch * 0.35, 15, dt);
        neck.rotation.y = damp(neck.rotation.y, head.yaw * 0.35, 15, dt);
        neck.rotation.z = damp(neck.rotation.z, -head.roll * 0.35, 15, dt);
      }
      if (headBone) {
        headBone.rotation.x = damp(headBone.rotation.x, -head.pitch * 0.58, 18, dt);
        headBone.rotation.y = damp(headBone.rotation.y, head.yaw * 0.58, 18, dt);
        headBone.rotation.z = damp(headBone.rotation.z, -head.roll * 0.58, 18, dt);
      }

      if (leftEyeBone && rightEyeBone) {
        const eyeYaw = head.yaw * 0.14;
        const eyePitch = -head.pitch * 0.1;
        leftEyeBone.rotation.y = damp(leftEyeBone.rotation.y, eyeYaw, 20, dt);
        leftEyeBone.rotation.x = damp(leftEyeBone.rotation.x, eyePitch, 20, dt);
        rightEyeBone.rotation.y = damp(rightEyeBone.rotation.y, eyeYaw, 20, dt);
        rightEyeBone.rotation.x = damp(rightEyeBone.rotation.x, eyePitch, 20, dt);
      }

      // 畫面左側手 (leftHand) 對應面向鏡頭角色的右臂 ('right')；畫面右側手 (rightHand) 對應角色左臂 ('left')
      driveArmAndFingers(humanoid, 'right', leftHand, t, dt);
      driveArmAndFingers(humanoid, 'left', rightHand, t, dt);
    }

    currentVrm.update(dt);
  });

  if (!vrm) return null;
  return <primitive object={vrm.scene} />;
}
