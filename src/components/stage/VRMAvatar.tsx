'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRM, VRMUtils } from '@pixiv/three-vrm';
import { TrackingFrame } from '@/types/tracking';
import { damp } from '@/lib/motionFilter';

interface VRMAvatarProps {
  url: string;
  trackingRef: React.MutableRefObject<TrackingFrame>;
  onLoaded?: (modelName: string) => void;
  onError?: (errMsg: string) => void;
}

/**
 * 自訂 .vrm 模型載入與即時 AI 驅動元件
 * 相容 VRM 0.x 與 VRM 1.0 標準規格，內建頭部高度自動對齊與骨骼／表情阻尼平滑
 */
export default function VRMAvatar({
  url,
  trackingRef,
  onLoaded,
  onError,
}: VRMAvatarProps) {
  const [vrm, setVrm] = useState<VRM | null>(null);
  const vrmRef = useRef<VRM | null>(null);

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

        // 自動偵測角色頭部世界高度並將視角置中於胸口至頭頂範圍
        loadedVrm.scene.updateMatrixWorld(true);
        const headNode = loadedVrm.humanoid?.getNormalizedBoneNode('head');
        if (headNode) {
          const headWorldPos = new THREE.Vector3();
          headNode.getWorldPosition(headWorldPos);
          // 將角色頭部對齊至舞台 y = 0.42 左右，適配各種身高比例（Q 版或寫實比例）
          loadedVrm.scene.position.y = 0.42 - headWorldPos.y;
        } else {
          loadedVrm.scene.position.y = -1.0;
        }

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

    const dt = Math.min(delta, 0.1);
    const t = state.clock.elapsedTime;
    const frame = trackingRef.current;
    const { expressions, head, leftHand, rightHand } = frame;

    // 1. 驅動 VRM 表情權重（角色面向 +Z 時，畫面左側對應角色的解剖學右眼 blinkRight）
    const em = currentVrm.expressionManager;
    if (em) {
      em.setValue('blinkRight', expressions.blinkLeft);
      em.setValue('blinkLeft', expressions.blinkRight);
      em.setValue('aa', expressions.mouthOpen * 0.95);
      em.setValue('ou', expressions.mouthPucker * 0.9);
      // 眨單眼時自動降低 happy 閉眼權重，避免 VRM 的笑眼覆蓋單眼 Wink
      const maxWink = Math.max(expressions.blinkLeft, expressions.blinkRight);
      em.setValue('happy', expressions.mouthSmile * (1 - maxWink * 0.75) * 0.85);
      em.setValue('surprised', expressions.browUp * 0.65);
    }

    // 2. 驅動 VRM 人形骨骼（頸部、頭部、脊椎與雙手）
    const humanoid = currentVrm.humanoid;
    if (humanoid) {
      const neck = humanoid.getNormalizedBoneNode('neck');
      const headBone = humanoid.getNormalizedBoneNode('head');
      const spine = humanoid.getNormalizedBoneNode('spine');
      const chest = humanoid.getNormalizedBoneNode('chest');

      if (spine) {
        spine.rotation.z = damp(spine.rotation.z, -head.roll * 0.15, 10, dt);
        spine.rotation.y = damp(spine.rotation.y, head.yaw * 0.15, 10, dt);
      }
      if (chest) {
        chest.rotation.x = Math.sin(t * 2.2) * 0.015;
      }
      if (neck) {
        neck.rotation.x = damp(neck.rotation.x, -head.pitch * 0.35, 15, dt);
        neck.rotation.y = damp(neck.rotation.y, head.yaw * 0.35, 15, dt);
        neck.rotation.z = damp(neck.rotation.z, -head.roll * 0.35, 15, dt);
      }
      if (headBone) {
        headBone.rotation.x = damp(headBone.rotation.x, -head.pitch * 0.55, 18, dt);
        headBone.rotation.y = damp(headBone.rotation.y, head.yaw * 0.55, 18, dt);
        headBone.rotation.z = damp(headBone.rotation.z, -head.roll * 0.55, 18, dt);
      }

      // 畫面左側手 (leftHand) 對應面向鏡頭角色的右臂 (rightUpperArm / rightLowerArm)
      const rUpper = humanoid.getNormalizedBoneNode('rightUpperArm');
      const rLower = humanoid.getNormalizedBoneNode('rightLowerArm');
      if (rUpper && rLower) {
        if (leftHand.visible && leftHand.isRaised) {
          const wave = Math.sin(t * 14) * leftHand.waveIntensity * 0.45;
          rUpper.rotation.z = damp(rUpper.rotation.z, 0.55 + wave * 0.25, 14, dt);
          rUpper.rotation.x = damp(rUpper.rotation.x, 0.25, 14, dt);
          rLower.rotation.z = damp(rLower.rotation.z, 0.55 + wave, 16, dt);
        } else {
          rUpper.rotation.z = damp(rUpper.rotation.z, -1.18, 10, dt);
          rUpper.rotation.x = damp(rUpper.rotation.x, 0.08, 10, dt);
          rLower.rotation.z = damp(rLower.rotation.z, -0.15, 10, dt);
        }
      }

      // 畫面右側手 (rightHand) 對應面向鏡頭角色的左臂 (leftUpperArm / leftLowerArm)
      const lUpper = humanoid.getNormalizedBoneNode('leftUpperArm');
      const lLower = humanoid.getNormalizedBoneNode('leftLowerArm');
      if (lUpper && lLower) {
        if (rightHand.visible && rightHand.isRaised) {
          const wave = Math.sin(t * 14) * rightHand.waveIntensity * 0.45;
          lUpper.rotation.z = damp(lUpper.rotation.z, -0.55 + wave * 0.25, 14, dt);
          lUpper.rotation.x = damp(lUpper.rotation.x, 0.25, 14, dt);
          lLower.rotation.z = damp(lLower.rotation.z, -0.55 + wave, 16, dt);
        } else {
          lUpper.rotation.z = damp(lUpper.rotation.z, 1.18, 10, dt);
          lUpper.rotation.x = damp(lUpper.rotation.x, 0.08, 10, dt);
          lLower.rotation.z = damp(lLower.rotation.z, 0.15, 10, dt);
        }
      }
    }

    currentVrm.update(dt);
  });

  if (!vrm) return null;
  return <primitive object={vrm.scene} />;
}
