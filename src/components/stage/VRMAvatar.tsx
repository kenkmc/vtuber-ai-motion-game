'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRM, VRMHumanBoneName, VRMUtils } from '@pixiv/three-vrm';
import { TrackingFrame } from '@/types/tracking';
import { damp } from '@/lib/motionFilter';

interface VRMAvatarProps {
  url: string;
  trackingRef: React.MutableRefObject<TrackingFrame>;
  combo?: number;
  onLoaded?: (modelName: string) => void;
  onError?: (errMsg: string) => void;
}

const LEFT_FINGERS: { bones: VRMHumanBoneName[]; restWeight: number }[] = [
  { bones: ['leftIndexProximal', 'leftIndexIntermediate', 'leftIndexDistal'], restWeight: 0.7 },
  { bones: ['leftMiddleProximal', 'leftMiddleIntermediate', 'leftMiddleDistal'], restWeight: 0.85 },
  { bones: ['leftRingProximal', 'leftRingIntermediate', 'leftRingDistal'], restWeight: 1.0 },
  { bones: ['leftLittleProximal', 'leftLittleIntermediate', 'leftLittleDistal'], restWeight: 1.15 },
];

const RIGHT_FINGERS: { bones: VRMHumanBoneName[]; restWeight: number }[] = [
  { bones: ['rightIndexProximal', 'rightIndexIntermediate', 'rightIndexDistal'], restWeight: 0.7 },
  { bones: ['rightMiddleProximal', 'rightMiddleIntermediate', 'rightMiddleDistal'], restWeight: 0.85 },
  { bones: ['rightRingProximal', 'rightRingIntermediate', 'rightRingDistal'], restWeight: 1.0 },
  { bones: ['rightLittleProximal', 'rightLittleIntermediate', 'rightLittleDistal'], restWeight: 1.15 },
];

/**
 * VRM 0.x / VRM 1.0 角色載入與即時 AI 驅動元件
 * 完整支援 MToon 動漫賽璐璐材質、SpringBone 頭髮／裙擺物理飄動、眼球視線追蹤與五指自然彎曲連動
 */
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
          onError?.('此檔案不包含有效的 VRM 模型資料，已自動切回內建預設角色。');
          return;
        }

        VRMUtils.removeUnnecessaryVertices(gltf.scene);
        VRMUtils.rotateVRM0(loadedVrm);

        loadedVrm.scene.traverse((obj) => {
          obj.frustumCulled = false;
        });

        // 自動偵測角色頭部世界高度並將半身／胸口至頭頂置於最佳實況構圖位置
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

    // 輕微呼吸起伏與高連擊歡呼律動（帶動 SpringBone 雙馬尾與絲帶自然飄動！）
    const celebrateBounce = combo >= 3 ? Math.abs(Math.sin(t * 6.5)) * 0.018 : 0;
    const breathY = Math.sin(t * 2.1) * 0.008 + celebrateBounce;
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

    // 1. 驅動 VRM 表情權重（角色面向 +Z 時：畫面左側 -X 為角色的解剖學右眼 blinkRight，畫面右側 +X 為角色左眼 blinkLeft）
    const em = currentVrm.expressionManager;
    if (em) {
      em.setValue('blinkRight', expressions.blinkLeft);
      em.setValue('blinkLeft', expressions.blinkRight);
      em.setValue('aa', expressions.mouthOpen * 0.95);
      em.setValue('ou', expressions.mouthPucker * 0.92);
      // 輕微微笑時保持寶石雙眸閃亮張開（搭配 ee 露齒微笑），燦爛大笑時才彎成 ^ ^ 笑眼！
      const maxBlink = Math.max(expressions.blinkLeft, expressions.blinkRight);
      const laughEyeWeight = Math.max(0, (expressions.mouthSmile - 0.62) / 0.38);
      em.setValue('happy', laughEyeWeight * (1 - maxBlink * 0.85) * 0.92);
      em.setValue('ee', Math.min(0.65, expressions.mouthSmile * 0.72));
      em.setValue('surprised', expressions.browUp * 0.78);
      em.setValue('relaxed', Math.max(0, 0.18 - expressions.mouthOpen * 0.3 - maxBlink * 0.2));
    }

    // 2. 驅動 VRM 人形骨骼（脊椎、胸口、頸部、頭部、眼球視線、手臂與五指關節）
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
      }
      if (chest) {
        chest.rotation.x = Math.sin(t * 2.1) * 0.016;
        chest.rotation.z = damp(chest.rotation.z, -head.roll * 0.10, 10, dt);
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

      // 眼球微幅靈動視線跟隨
      if (leftEyeBone && rightEyeBone) {
        const eyeYaw = head.yaw * 0.14;
        const eyePitch = -head.pitch * 0.10;
        leftEyeBone.rotation.y = damp(leftEyeBone.rotation.y, eyeYaw, 20, dt);
        leftEyeBone.rotation.x = damp(leftEyeBone.rotation.x, eyePitch, 20, dt);
        rightEyeBone.rotation.y = damp(rightEyeBone.rotation.y, eyeYaw, 20, dt);
        rightEyeBone.rotation.x = damp(rightEyeBone.rotation.x, eyePitch, 20, dt);
      }

      // === 畫面左側手 (frame.leftHand, -X) -> 角色解剖學右臂 (rightUpperArm, 沿 -X 延伸) ===
      // 對 (-1, 0, 0) 而言：+Z 旋轉正值 (+1.12) 為自然垂放於腰側；負值 (-0.35) 為高舉揮手！
      const rUpper = humanoid.getNormalizedBoneNode('rightUpperArm');
      const rLower = humanoid.getNormalizedBoneNode('rightLowerArm');
      const rHand = humanoid.getNormalizedBoneNode('rightHand');
      if (rUpper && rLower) {
        if (leftHand.visible && leftHand.isRaised) {
          const wave = Math.sin(t * 13) * (0.15 + leftHand.waveIntensity * 0.45);
          rUpper.rotation.z = damp(rUpper.rotation.z, -0.32 + (leftHand.wrist.y - 0.35) * 0.5, 14, dt);
          rUpper.rotation.y = damp(rUpper.rotation.y, 0.28, 14, dt);
          rLower.rotation.z = damp(rLower.rotation.z, -1.05 + wave, 18, dt);
          rLower.rotation.y = damp(rLower.rotation.y, 0.15, 14, dt);
          if (rHand) {
            rHand.rotation.x = damp(rHand.rotation.x, -1.25, 16, dt); // 手心朝向鏡頭觀眾
            rHand.rotation.z = damp(rHand.rotation.z, wave * 0.45, 18, dt);
          }
        } else {
          const idleSway = Math.sin(t * 1.8) * 0.03;
          rUpper.rotation.z = damp(rUpper.rotation.z, 0.96 + idleSway, 10, dt);
          rUpper.rotation.y = damp(rUpper.rotation.y, 0.12, 10, dt);
          rLower.rotation.z = damp(rLower.rotation.z, 0.14, 10, dt);
          rLower.rotation.y = damp(rLower.rotation.y, 0.32, 10, dt);
          if (rHand) {
            rHand.rotation.x = damp(rHand.rotation.x, 0, 10, dt);
            rHand.rotation.z = damp(rHand.rotation.z, 0.12, 10, dt);
          }
        }
      }

      // === 畫面右側手 (frame.rightHand, +X) -> 角色解剖學左臂 (leftUpperArm, 沿 +X 延伸) ===
      // 對 (+1, 0, 0) 而言：+Z 旋轉負值 (-1.12) 為自然垂放於腰側；正值 (+0.35) 為高舉揮手！
      const lUpper = humanoid.getNormalizedBoneNode('leftUpperArm');
      const lLower = humanoid.getNormalizedBoneNode('leftLowerArm');
      const lHand = humanoid.getNormalizedBoneNode('leftHand');
      if (lUpper && lLower) {
        if (rightHand.visible && rightHand.isRaised) {
          const wave = Math.sin(t * 13) * (0.15 + rightHand.waveIntensity * 0.45);
          lUpper.rotation.z = damp(lUpper.rotation.z, 0.32 - (rightHand.wrist.y - 0.35) * 0.5, 14, dt);
          lUpper.rotation.y = damp(lUpper.rotation.y, -0.28, 14, dt);
          lLower.rotation.z = damp(lLower.rotation.z, 1.05 + wave, 18, dt);
          lLower.rotation.y = damp(lLower.rotation.y, -0.15, 14, dt);
          if (lHand) {
            lHand.rotation.x = damp(lHand.rotation.x, -1.25, 16, dt); // 手心朝向鏡頭觀眾
            lHand.rotation.z = damp(lHand.rotation.z, wave * 0.45, 18, dt);
          }
        } else {
          const idleSway = Math.sin(t * 1.8) * 0.03;
          lUpper.rotation.z = damp(lUpper.rotation.z, -0.96 - idleSway, 10, dt);
          lUpper.rotation.y = damp(lUpper.rotation.y, -0.12, 10, dt);
          lLower.rotation.z = damp(lLower.rotation.z, -0.14, 10, dt);
          lLower.rotation.y = damp(lLower.rotation.y, -0.32, 10, dt);
          if (lHand) {
            lHand.rotation.x = damp(lHand.rotation.x, 0, 10, dt);
            lHand.rotation.z = damp(lHand.rotation.z, -0.12, 10, dt);
          }
        }
      }

      // 五指優雅微彎與即時手掌開合連動
      const rCurlBase = leftHand.visible ? (1 - leftHand.openness) * 0.65 : 0.22;
      for (const fg of RIGHT_FINGERS) {
        for (const bname of fg.bones) {
          const fb = humanoid.getNormalizedBoneNode(bname);
          if (fb) {
            fb.rotation.z = damp(fb.rotation.z, rCurlBase * fg.restWeight, 14, dt);
          }
        }
      }
      const lCurlBase = rightHand.visible ? (1 - rightHand.openness) * 0.65 : 0.22;
      for (const fg of LEFT_FINGERS) {
        for (const bname of fg.bones) {
          const fb = humanoid.getNormalizedBoneNode(bname);
          if (fb) {
            fb.rotation.z = damp(fb.rotation.z, -lCurlBase * fg.restWeight, 14, dt);
          }
        }
      }
    }

    currentVrm.update(dt);
  });

  if (!vrm) return null;
  return <primitive object={vrm.scene} />;
}
