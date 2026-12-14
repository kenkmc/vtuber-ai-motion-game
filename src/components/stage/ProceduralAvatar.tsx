'use client';

import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { TrackingFrame } from '@/types/tracking';
import { damp } from '@/lib/motionFilter';

interface ProceduralAvatarProps {
  trackingRef: React.MutableRefObject<TrackingFrame>;
  combo: number;
}

/**
 * 內建預設二次元 3D VTuber 角色「星野愛莉絲 (Hoshino Iris)」
 * 純程式化 Three.js 幾何建模與骨骼階層驅動，無需任何外部檔案即可開箱即玩，
 * 完整支援左右獨立眨眼、微笑臉紅、張嘴／嘟嘴、挑眉、3D 轉頭歪頭、雙馬尾物理擺動與雙手揮動！
 */
export default function ProceduralAvatar({ trackingRef, combo }: ProceduralAvatarProps) {
  const rootRef = useRef<THREE.Group>(null);
  const headGroupRef = useRef<THREE.Group>(null);
  const leftTailRef = useRef<THREE.Group>(null);
  const rightTailRef = useRef<THREE.Group>(null);

  const leftEyeGroupRef = useRef<THREE.Group>(null);
  const rightEyeGroupRef = useRef<THREE.Group>(null);
  const leftPupilRef = useRef<THREE.Group>(null);
  const rightPupilRef = useRef<THREE.Group>(null);

  const leftBrowRef = useRef<THREE.Mesh>(null);
  const rightBrowRef = useRef<THREE.Mesh>(null);
  const mouthRef = useRef<THREE.Mesh>(null);
  const leftBlushRef = useRef<THREE.Mesh>(null);
  const rightBlushRef = useRef<THREE.Mesh>(null);

  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftForearmRef = useRef<THREE.Group>(null);
  const rightForearmRef = useRef<THREE.Group>(null);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    const t = state.clock.elapsedTime;
    const frame = trackingRef.current;
    const { expressions, head, headPosition, leftHand, rightHand } = frame;

    // 1. 身體呼吸與微幅跟隨傾斜
    if (rootRef.current) {
      const celebrateBounce = combo >= 3 ? Math.abs(Math.sin(t * 7)) * 0.025 : 0;
      const breathY = Math.sin(t * 2.2) * 0.012 + celebrateBounce;
      rootRef.current.position.x = damp(rootRef.current.position.x, headPosition.x * 0.7, 10, dt);
      rootRef.current.position.y = damp(
        rootRef.current.position.y,
        -0.52 + breathY + headPosition.y * 0.35,
        10,
        dt
      );
      rootRef.current.rotation.z = damp(rootRef.current.rotation.z, -head.roll * 0.22, 10, dt);
      rootRef.current.rotation.y = damp(rootRef.current.rotation.y, head.yaw * 0.25, 10, dt);
    }

    // 2. 頭部 3D 旋轉（Pitch 上下、Yaw 左右轉、Roll 左右歪頭）
    if (headGroupRef.current) {
      headGroupRef.current.rotation.x = damp(headGroupRef.current.rotation.x, -head.pitch * 0.85, 16, dt);
      headGroupRef.current.rotation.y = damp(headGroupRef.current.rotation.y, head.yaw * 0.9, 16, dt);
      headGroupRef.current.rotation.z = damp(headGroupRef.current.rotation.z, -head.roll * 0.9, 16, dt);
    }

    // 3. 雙馬尾擬真慣性搖擺
    if (leftTailRef.current && rightTailRef.current) {
      const sway = Math.sin(t * 3.1) * 0.06;
      leftTailRef.current.rotation.z = damp(
        leftTailRef.current.rotation.z,
        0.28 + head.roll * 0.45 + sway,
        8,
        dt
      );
      rightTailRef.current.rotation.z = damp(
        rightTailRef.current.rotation.z,
        -0.28 + head.roll * 0.45 - sway,
        8,
        dt
      );
    }

    // 4. 左右眼獨立眨眼與笑眼彎度
    const smileSquint = expressions.mouthSmile * 0.22;
    if (leftEyeGroupRef.current) {
      const openL = Math.max(0.06, 1 - expressions.blinkLeft * 0.94 - smileSquint);
      leftEyeGroupRef.current.scale.y = damp(leftEyeGroupRef.current.scale.y, openL, 26, dt);
    }
    if (rightEyeGroupRef.current) {
      const openR = Math.max(0.06, 1 - expressions.blinkRight * 0.94 - smileSquint);
      rightEyeGroupRef.current.scale.y = damp(rightEyeGroupRef.current.scale.y, openR, 26, dt);
    }

    // 瞳孔微幅視線跟隨
    if (leftPupilRef.current && rightPupilRef.current) {
      const gx = head.yaw * 0.018;
      const gy = head.pitch * 0.014;
      leftPupilRef.current.position.x = gx;
      leftPupilRef.current.position.y = gy;
      rightPupilRef.current.position.x = gx;
      rightPupilRef.current.position.y = gy;
    }

    // 5. 眉毛高低與情緒角度
    if (leftBrowRef.current && rightBrowRef.current) {
      const browY = 0.145 + expressions.browUp * 0.055 - expressions.browDown * 0.025;
      const browTilt = expressions.mouthSmile * 0.14 + expressions.browUp * 0.12 - expressions.browDown * 0.25;
      leftBrowRef.current.position.y = damp(leftBrowRef.current.position.y, browY, 18, dt);
      rightBrowRef.current.position.y = damp(rightBrowRef.current.position.y, browY, 18, dt);
      leftBrowRef.current.rotation.z = damp(leftBrowRef.current.rotation.z, 0.08 + browTilt, 18, dt);
      rightBrowRef.current.rotation.z = damp(rightBrowRef.current.rotation.z, -0.08 - browTilt, 18, dt);
    }

    // 6. 嘴巴動態（張嘴、大笑加寬、嘟嘴收攏）
    if (mouthRef.current) {
      const targetScaleX =
        1 + expressions.mouthSmile * 0.55 - expressions.mouthPucker * 0.52;
      const targetScaleY =
        0.22 + expressions.mouthOpen * 1.15 + expressions.mouthPucker * 0.32 + expressions.mouthSmile * 0.15;
      mouthRef.current.scale.x = damp(mouthRef.current.scale.x, Math.max(0.35, targetScaleX), 24, dt);
      mouthRef.current.scale.y = damp(mouthRef.current.scale.y, Math.max(0.18, targetScaleY), 24, dt);
    }

    // 7. 臉頰紅暈隨笑容發亮
    const blushOpacity = 0.25 + expressions.mouthSmile * 0.6;
    if (leftBlushRef.current) {
      (leftBlushRef.current.material as THREE.MeshBasicMaterial).opacity = blushOpacity;
    }
    if (rightBlushRef.current) {
      (rightBlushRef.current.material as THREE.MeshBasicMaterial).opacity = blushOpacity;
    }

    // 8. 雙手驅動（支援攝影機揮手追蹤與自然待機呼吸擺動）
    if (leftArmRef.current && leftForearmRef.current) {
      if (leftHand.visible && leftHand.isRaised) {
        const wave = Math.sin(t * 14) * leftHand.waveIntensity * 0.45;
        const liftZ = -2.35 + (leftHand.wrist.y - 0.3) * 0.8 + wave * 0.4;
        leftArmRef.current.rotation.z = damp(leftArmRef.current.rotation.z, liftZ, 15, dt);
        leftArmRef.current.rotation.x = damp(leftArmRef.current.rotation.x, -0.25, 15, dt);
        leftForearmRef.current.rotation.z = damp(leftForearmRef.current.rotation.z, -0.35 + wave, 18, dt);
      } else {
        leftArmRef.current.rotation.z = damp(
          leftArmRef.current.rotation.z,
          -0.38 - Math.sin(t * 2.2) * 0.04,
          10,
          dt
        );
        leftArmRef.current.rotation.x = damp(leftArmRef.current.rotation.x, 0.08, 10, dt);
        leftForearmRef.current.rotation.z = damp(leftForearmRef.current.rotation.z, 0.18, 10, dt);
      }
    }

    if (rightArmRef.current && rightForearmRef.current) {
      if (rightHand.visible && rightHand.isRaised) {
        const wave = Math.sin(t * 14) * rightHand.waveIntensity * 0.45;
        const liftZ = 2.35 - (rightHand.wrist.y - 0.3) * 0.8 + wave * 0.4;
        rightArmRef.current.rotation.z = damp(rightArmRef.current.rotation.z, liftZ, 15, dt);
        rightArmRef.current.rotation.x = damp(rightArmRef.current.rotation.x, -0.25, 15, dt);
        rightForearmRef.current.rotation.z = damp(rightForearmRef.current.rotation.z, 0.35 + wave, 18, dt);
      } else {
        rightArmRef.current.rotation.z = damp(
          rightArmRef.current.rotation.z,
          0.38 + Math.sin(t * 2.2) * 0.04,
          10,
          dt
        );
        rightArmRef.current.rotation.x = damp(rightArmRef.current.rotation.x, 0.08, 10, dt);
        rightForearmRef.current.rotation.z = damp(rightForearmRef.current.rotation.z, -0.18, 10, dt);
      }
    }
  });

  return (
    <group ref={rootRef} position={[0, -0.52, 0]}>
      {/* === 偶像實況主服裝軀幹 === */}
      <group position={[0, 0.18, 0]}>
        {/* 主上衣 */}
        <mesh position={[0, 0, 0]} castShadow>
          <cylinderGeometry args={[0.17, 0.24, 0.56, 24]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.5} />
        </mesh>
        {/* 雙側霓虹紫背心外套 */}
        <mesh position={[0, 0.01, -0.01]}>
          <cylinderGeometry args={[0.185, 0.255, 0.54, 24, 1, false, 0.45, Math.PI * 1.1]} />
          <meshStandardMaterial color="#6d28d9" roughness={0.45} />
        </mesh>
        {/* 百褶裙擺 */}
        <mesh position={[0, -0.34, 0]}>
          <cylinderGeometry args={[0.24, 0.35, 0.24, 24]} />
          <meshStandardMaterial color="#312e81" roughness={0.55} />
        </mesh>
        {/* 領口蝴蝶結 */}
        <group position={[0, 0.21, 0.17]}>
          <mesh position={[-0.055, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <coneGeometry args={[0.045, 0.1, 12]} />
            <meshStandardMaterial color="#ec4899" emissive="#be185d" emissiveIntensity={0.25} />
          </mesh>
          <mesh position={[0.055, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
            <coneGeometry args={[0.045, 0.1, 12]} />
            <meshStandardMaterial color="#ec4899" emissive="#be185d" emissiveIntensity={0.25} />
          </mesh>
          <mesh>
            <sphereGeometry args={[0.032, 14, 14]} />
            <meshStandardMaterial color="#38bdf8" emissive="#0284c7" emissiveIntensity={0.45} />
          </mesh>
        </group>
      </group>

      {/* === 畫面左側手臂 (-X) === */}
      <group ref={leftArmRef} position={[-0.21, 0.41, 0]}>
        <mesh position={[0, -0.13, 0]}>
          <capsuleGeometry args={[0.052, 0.18, 8, 16]} />
          <meshStandardMaterial color="#ede9fe" roughness={0.5} />
        </mesh>
        <group ref={leftForearmRef} position={[0, -0.26, 0]}>
          <mesh position={[0, -0.11, 0]}>
            <capsuleGeometry args={[0.046, 0.15, 8, 16]} />
            <meshStandardMaterial color="#ffe4d6" roughness={0.45} />
          </mesh>
          {/* 手掌 */}
          <mesh position={[0, -0.23, 0]} scale={[1.1, 1.2, 0.7]}>
            <sphereGeometry args={[0.056, 16, 16]} />
            <meshStandardMaterial color="#ffe4d6" roughness={0.45} />
          </mesh>
        </group>
      </group>

      {/* === 畫面右側手臂 (+X) === */}
      <group ref={rightArmRef} position={[0.21, 0.41, 0]}>
        <mesh position={[0, -0.13, 0]}>
          <capsuleGeometry args={[0.052, 0.18, 8, 16]} />
          <meshStandardMaterial color="#ede9fe" roughness={0.5} />
        </mesh>
        <group ref={rightForearmRef} position={[0, -0.26, 0]}>
          <mesh position={[0, -0.11, 0]}>
            <capsuleGeometry args={[0.046, 0.15, 8, 16]} />
            <meshStandardMaterial color="#ffe4d6" roughness={0.45} />
          </mesh>
          {/* 手掌 */}
          <mesh position={[0, -0.23, 0]} scale={[1.1, 1.2, 0.7]}>
            <sphereGeometry args={[0.056, 16, 16]} />
            <meshStandardMaterial color="#ffe4d6" roughness={0.45} />
          </mesh>
        </group>
      </group>

      {/* === 頸部 === */}
      <mesh position={[0, 0.5, 0]}>
        <cylinderGeometry args={[0.068, 0.078, 0.14, 16]} />
        <meshStandardMaterial color="#ffe4d6" roughness={0.45} />
      </mesh>

      {/* === 頭部與五官總成 === */}
      <group ref={headGroupRef} position={[0, 0.8, 0]}>
        {/* 臉部基底 */}
        <mesh scale={[1.02, 0.98, 0.92]} castShadow>
          <sphereGeometry args={[0.33, 32, 32]} />
          <meshStandardMaterial color="#ffe6d8" roughness={0.42} />
        </mesh>

        {/* 後腦勺主髮絲（向後偏移，讓正面露出柔和膚色臉龐） */}
        <mesh position={[0, 0.04, -0.09]} scale={[1.08, 1.06, 0.88]}>
          <sphereGeometry args={[0.34, 32, 32]} />
          <meshStandardMaterial color="#a855f7" roughness={0.4} />
        </mesh>

        {/* 頭頂髮蓋（僅覆蓋額頭上方） */}
        <mesh position={[0, 0.08, -0.02]} rotation={[-0.38, 0, 0]} scale={[1.06, 1.04, 0.98]}>
          <sphereGeometry args={[0.335, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.42]} />
          <meshStandardMaterial color="#a855f7" roughness={0.4} />
        </mesh>

        {/* 前瀏海層次 */}
        <mesh position={[0, 0.21, 0.22]} rotation={[0.28, 0, 0]} scale={[1.25, 0.55, 0.5]}>
          <sphereGeometry args={[0.24, 24, 16]} />
          <meshStandardMaterial color="#c084fc" roughness={0.38} />
        </mesh>
        <mesh position={[-0.17, 0.15, 0.23]} rotation={[0.15, 0.2, 0.35]}>
          <coneGeometry args={[0.085, 0.24, 12]} />
          <meshStandardMaterial color="#c084fc" roughness={0.38} />
        </mesh>
        <mesh position={[0.17, 0.15, 0.23]} rotation={[0.15, -0.2, -0.35]}>
          <coneGeometry args={[0.085, 0.24, 12]} />
          <meshStandardMaterial color="#c084fc" roughness={0.38} />
        </mesh>
        {/* 呆毛 (Ahoge) */}
        <mesh position={[0.03, 0.4, 0.05]} rotation={[0, 0, -0.35]}>
          <coneGeometry args={[0.035, 0.16, 10]} />
          <meshStandardMaterial color="#e879f9" roughness={0.35} />
        </mesh>

        {/* 雙馬尾（具慣性擺動） */}
        <group ref={leftTailRef} position={[-0.33, 0.12, -0.05]}>
          <mesh position={[-0.07, -0.24, 0]} rotation={[0, 0, -0.18]}>
            <capsuleGeometry args={[0.085, 0.36, 8, 16]} />
            <meshStandardMaterial color="#a855f7" roughness={0.4} />
          </mesh>
          <mesh position={[-0.11, -0.48, 0]}>
            <coneGeometry args={[0.08, 0.2, 12]} />
            <meshStandardMaterial color="#ec4899" roughness={0.4} />
          </mesh>
        </group>

        <group ref={rightTailRef} position={[0.33, 0.12, -0.05]}>
          <mesh position={[0.07, -0.24, 0]} rotation={[0, 0, 0.18]}>
            <capsuleGeometry args={[0.085, 0.36, 8, 16]} />
            <meshStandardMaterial color="#a855f7" roughness={0.4} />
          </mesh>
          <mesh position={[0.11, -0.48, 0]}>
            <coneGeometry args={[0.08, 0.2, 12]} />
            <meshStandardMaterial color="#ec4899" roughness={0.4} />
          </mesh>
        </group>

        {/* 發光貓耳實況耳機 */}
        <group position={[0, 0.04, 0]}>
          <mesh rotation={[0, 0, 0]}>
            <torusGeometry args={[0.355, 0.022, 12, 36, Math.PI]} />
            <meshStandardMaterial color="#1e1b4b" metalness={0.5} roughness={0.3} />
          </mesh>
          {/* 左貓耳 */}
          <group position={[-0.23, 0.32, 0.02]} rotation={[0, 0, 0.38]}>
            <mesh>
              <coneGeometry args={[0.1, 0.19, 4]} />
              <meshStandardMaterial color="#1e1b4b" roughness={0.3} />
            </mesh>
            <mesh position={[0, -0.01, 0.035]} scale={[0.65, 0.65, 0.5]}>
              <coneGeometry args={[0.09, 0.16, 4]} />
              <meshStandardMaterial color="#f472b6" emissive="#ec4899" emissiveIntensity={0.7} />
            </mesh>
          </group>
          {/* 右貓耳 */}
          <group position={[0.23, 0.32, 0.02]} rotation={[0, 0, -0.38]}>
            <mesh>
              <coneGeometry args={[0.1, 0.19, 4]} />
              <meshStandardMaterial color="#1e1b4b" roughness={0.3} />
            </mesh>
            <mesh position={[0, -0.01, 0.035]} scale={[0.65, 0.65, 0.5]}>
              <coneGeometry args={[0.09, 0.16, 4]} />
              <meshStandardMaterial color="#38bdf8" emissive="#06b6d4" emissiveIntensity={0.7} />
            </mesh>
          </group>
          {/* 耳罩光環 */}
          <mesh position={[-0.35, -0.02, 0.02]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.075, 0.018, 12, 24]} />
            <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={0.85} />
          </mesh>
          <mesh position={[0.35, -0.02, 0.02]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.075, 0.018, 12, 24]} />
            <meshStandardMaterial color="#f472b6" emissive="#f472b6" emissiveIntensity={0.85} />
          </mesh>
        </group>

        {/* === 畫面左眼 (-X) === */}
        <group ref={leftEyeGroupRef} position={[-0.125, 0.02, 0.285]}>
          {/* 眼白 */}
          <mesh scale={[1, 1.15, 0.3]}>
            <sphereGeometry args={[0.068, 20, 20]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
          <group ref={leftPupilRef}>
            {/* 虹膜 */}
            <mesh position={[0, 0, 0.015]} scale={[0.82, 0.98, 0.25]}>
              <sphereGeometry args={[0.058, 20, 20]} />
              <meshBasicMaterial color="#7c3aed" />
            </mesh>
            {/* 下半漸層亮色虹膜 */}
            <mesh position={[0, -0.012, 0.022]} scale={[0.65, 0.55, 0.2]}>
              <sphereGeometry args={[0.05, 16, 16]} />
              <meshBasicMaterial color="#38bdf8" />
            </mesh>
            {/* 瞳孔 */}
            <mesh position={[0, 0.004, 0.026]} scale={[0.45, 0.55, 0.2]}>
              <sphereGeometry args={[0.05, 16, 16]} />
              <meshBasicMaterial color="#1e1b4b" />
            </mesh>
            {/* 眼神高光 */}
            <mesh position={[-0.018, 0.024, 0.035]}>
              <sphereGeometry args={[0.015, 12, 12]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
            <mesh position={[0.016, -0.018, 0.035]}>
              <sphereGeometry args={[0.008, 10, 10]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
          </group>
          {/* 上眼線 */}
          <mesh position={[0, 0.058, 0.018]} rotation={[0, 0, 0.06]} scale={[1.15, 0.18, 0.2]}>
            <sphereGeometry args={[0.068, 16, 12]} />
            <meshBasicMaterial color="#2e1065" />
          </mesh>
        </group>

        {/* === 畫面右眼 (+X) === */}
        <group ref={rightEyeGroupRef} position={[0.125, 0.02, 0.285]}>
          <mesh scale={[1, 1.15, 0.3]}>
            <sphereGeometry args={[0.068, 20, 20]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
          <group ref={rightPupilRef}>
            <mesh position={[0, 0, 0.015]} scale={[0.82, 0.98, 0.25]}>
              <sphereGeometry args={[0.058, 20, 20]} />
              <meshBasicMaterial color="#7c3aed" />
            </mesh>
            <mesh position={[0, -0.012, 0.022]} scale={[0.65, 0.55, 0.2]}>
              <sphereGeometry args={[0.05, 16, 16]} />
              <meshBasicMaterial color="#38bdf8" />
            </mesh>
            <mesh position={[0, 0.004, 0.026]} scale={[0.45, 0.55, 0.2]}>
              <sphereGeometry args={[0.05, 16, 16]} />
              <meshBasicMaterial color="#1e1b4b" />
            </mesh>
            <mesh position={[-0.018, 0.024, 0.035]}>
              <sphereGeometry args={[0.015, 12, 12]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
            <mesh position={[0.016, -0.018, 0.035]}>
              <sphereGeometry args={[0.008, 10, 10]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
          </group>
          <mesh position={[0, 0.058, 0.018]} rotation={[0, 0, -0.06]} scale={[1.15, 0.18, 0.2]}>
            <sphereGeometry args={[0.068, 16, 12]} />
            <meshBasicMaterial color="#2e1065" />
          </mesh>
        </group>

        {/* 眉毛 */}
        <mesh ref={leftBrowRef} position={[-0.125, 0.145, 0.29]} rotation={[0, 0, 0.08]}>
          <capsuleGeometry args={[0.011, 0.085, 6, 10]} />
          <meshBasicMaterial color="#581c87" />
        </mesh>
        <mesh ref={rightBrowRef} position={[0.125, 0.145, 0.29]} rotation={[0, 0, -0.08]}>
          <capsuleGeometry args={[0.011, 0.085, 6, 10]} />
          <meshBasicMaterial color="#581c87" />
        </mesh>

        {/* 小巧鼻尖 */}
        <mesh position={[0, -0.035, 0.318]}>
          <sphereGeometry args={[0.012, 10, 10]} />
          <meshStandardMaterial color="#f5bfa8" roughness={0.6} />
        </mesh>

        {/* 雙頰害羞紅暈 */}
        <mesh ref={leftBlushRef} position={[-0.18, -0.06, 0.275]} scale={[1.3, 0.7, 0.2]}>
          <sphereGeometry args={[0.038, 14, 14]} />
          <meshBasicMaterial color="#fb7185" transparent opacity={0.35} />
        </mesh>
        <mesh ref={rightBlushRef} position={[0.18, -0.06, 0.275]} scale={[1.3, 0.7, 0.2]}>
          <sphereGeometry args={[0.038, 14, 14]} />
          <meshBasicMaterial color="#fb7185" transparent opacity={0.35} />
        </mesh>

        {/* 動態立體嘴巴 */}
        <mesh ref={mouthRef} position={[0, -0.115, 0.298]} scale={[1, 0.25, 0.35]}>
          <sphereGeometry args={[0.055, 20, 20]} />
          <meshBasicMaterial color="#f43f5e" />
        </mesh>
      </group>
    </group>
  );
}
