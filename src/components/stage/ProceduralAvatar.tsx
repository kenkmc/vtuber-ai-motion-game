'use client';

import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BodyTrackingMode, TrackingFrame } from '@/types/tracking';
import { damp } from '@/lib/motionFilter';
import { createNeutralLegKinematics } from '@/lib/kinematics';

const _downAxis = new THREE.Vector3(0, -1, 0);
const _vDir = new THREE.Vector3();
const _qUpper = new THREE.Quaternion();
const _qLowerWorld = new THREE.Quaternion();
const _qLowerLocal = new THREE.Quaternion();

interface ProceduralAvatarProps {
  trackingRef: React.MutableRefObject<TrackingFrame>;
  aiSpeechRef?: React.MutableRefObject<{ speaking: boolean; mouthOpen: number }>;
  micMouthRef?: React.MutableRefObject<{ active: boolean; mouthOpen: number }>;
  bodyMode?: BodyTrackingMode;
  stageOffsetX?: number;
  combo: number;
}

export default function ProceduralAvatar({
  trackingRef,
  aiSpeechRef,
  micMouthRef,
  bodyMode = 'half',
  stageOffsetX = 0,
  combo,
}: ProceduralAvatarProps) {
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
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftShinRef = useRef<THREE.Group>(null);
  const rightShinRef = useRef<THREE.Group>(null);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    const t = state.clock.elapsedTime;
    const frame = trackingRef.current;
    const { expressions, head, headPosition, torso, leftArm, rightArm, lowerBody } = frame;
    const isFullBody = bodyMode === 'full';

    // 1. 身體呼吸與即時軀幹傾斜／轉身（全身模式支援深蹲接地、跳躍與左右踏步）
    if (rootRef.current) {
      const celebrateBounce = combo >= 3 ? Math.abs(Math.sin(t * 7)) * 0.02 : 0;
      const breathY = Math.sin(t * 2.2) * 0.01 + celebrateBounce;
      const tYaw = torso.hasPose ? torso.yaw : head.yaw * 0.25;
      const tRoll = torso.hasPose ? torso.roll : head.roll * 0.22;
      const tPitch = torso.hasPose ? torso.pitch : 0;
      const localX = isFullBody
        ? lowerBody.tracked
          ? lowerBody.hipOffsetX
          : headPosition.x * 0.7
        : headPosition.x * 0.7;
      const targetX = stageOffsetX + localX;
      const targetY = isFullBody
        ? -0.32 + breathY - lowerBody.crouchRatio * 0.58 + lowerBody.jumpOffset
        : -0.52 + breathY + headPosition.y * 0.35;

      rootRef.current.position.x = damp(rootRef.current.position.x, targetX, 12, dt);
      rootRef.current.position.y = damp(rootRef.current.position.y, targetY, 12, dt);
      rootRef.current.rotation.x = damp(rootRef.current.rotation.x, -tPitch * 0.6, 10, dt);
      rootRef.current.rotation.z = damp(rootRef.current.rotation.z, -tRoll * 0.7, 10, dt);
      rootRef.current.rotation.y = damp(rootRef.current.rotation.y, tYaw * 0.7, 10, dt);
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

    // 瞳孔真實虹膜視線跟隨
    if (leftPupilRef.current && rightPupilRef.current) {
      const gx = expressions.eyeGazeX * 0.024 + head.yaw * 0.01;
      const gy = expressions.eyeGazeY * 0.018 + head.pitch * 0.008;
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

    // 6. 嘴巴動態（張嘴、大笑加寬、嘟嘴收攏 + AI 語音自動對嘴）
    if (mouthRef.current) {
      const aiMouth = aiSpeechRef?.current?.speaking ? aiSpeechRef.current.mouthOpen : 0;
      const micMouth = micMouthRef?.current?.active ? micMouthRef.current.mouthOpen : 0;
      const openVal = Math.max(expressions.mouthOpen, aiMouth, micMouth);
      const targetScaleX =
        1 + expressions.mouthSmile * 0.55 - expressions.mouthPucker * 0.52;
      const targetScaleY =
        0.22 + openVal * 1.15 + expressions.mouthPucker * 0.32 + expressions.mouthSmile * 0.15;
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

    // 8. 雙臂 1:1 3D 向量四元數驅動（完全跟隨玩家即時肩肘腕位置，無預設動作）
    const armAlpha = 1 - Math.exp(-16 * dt);
    if (leftArmRef.current && leftForearmRef.current) {
      _vDir.set(leftArm.upperDir.x, leftArm.upperDir.y, leftArm.upperDir.z).normalize();
      _qUpper.setFromUnitVectors(_downAxis, _vDir);
      _vDir.set(leftArm.lowerDir.x, leftArm.lowerDir.y, leftArm.lowerDir.z).normalize();
      _qLowerWorld.setFromUnitVectors(_downAxis, _vDir);
      _qLowerLocal.copy(_qUpper).invert().multiply(_qLowerWorld);

      leftArmRef.current.quaternion.slerp(_qUpper, armAlpha);
      leftForearmRef.current.quaternion.slerp(_qLowerLocal, armAlpha);
    }

    if (rightArmRef.current && rightForearmRef.current) {
      _vDir.set(rightArm.upperDir.x, rightArm.upperDir.y, rightArm.upperDir.z).normalize();
      _qUpper.setFromUnitVectors(_downAxis, _vDir);
      _vDir.set(rightArm.lowerDir.x, rightArm.lowerDir.y, rightArm.lowerDir.z).normalize();
      _qLowerWorld.setFromUnitVectors(_downAxis, _vDir);
      _qLowerLocal.copy(_qUpper).invert().multiply(_qLowerWorld);

      rightArmRef.current.quaternion.slerp(_qUpper, armAlpha);
      rightForearmRef.current.quaternion.slerp(_qLowerLocal, armAlpha);
    }

    // 9. 雙腿 1:1 3D 向量四元數驅動
    const activeLeftLeg = isFullBody ? lowerBody.leftLeg : createNeutralLegKinematics('right');
    const activeRightLeg = isFullBody ? lowerBody.rightLeg : createNeutralLegKinematics('left');

    if (leftLegRef.current && leftShinRef.current) {
      _vDir.set(activeLeftLeg.upperDir.x, activeLeftLeg.upperDir.y, activeLeftLeg.upperDir.z).normalize();
      _qUpper.setFromUnitVectors(_downAxis, _vDir);
      _vDir.set(activeLeftLeg.lowerDir.x, activeLeftLeg.lowerDir.y, activeLeftLeg.lowerDir.z).normalize();
      _qLowerWorld.setFromUnitVectors(_downAxis, _vDir);
      _qLowerLocal.copy(_qUpper).invert().multiply(_qLowerWorld);

      leftLegRef.current.quaternion.slerp(_qUpper, armAlpha);
      leftShinRef.current.quaternion.slerp(_qLowerLocal, armAlpha);
    }

    if (rightLegRef.current && rightShinRef.current) {
      _vDir.set(activeRightLeg.upperDir.x, activeRightLeg.upperDir.y, activeRightLeg.upperDir.z).normalize();
      _qUpper.setFromUnitVectors(_downAxis, _vDir);
      _vDir.set(activeRightLeg.lowerDir.x, activeRightLeg.lowerDir.y, activeRightLeg.lowerDir.z).normalize();
      _qLowerWorld.setFromUnitVectors(_downAxis, _vDir);
      _qLowerLocal.copy(_qUpper).invert().multiply(_qLowerWorld);

      rightLegRef.current.quaternion.slerp(_qUpper, armAlpha);
      rightShinRef.current.quaternion.slerp(_qLowerLocal, armAlpha);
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

      {/* === 畫面左側腿部 (-X) === */}
      <group ref={leftLegRef} position={[-0.1, -0.2, 0]}>
        <mesh position={[0, -0.14, 0]}>
          <capsuleGeometry args={[0.064, 0.2, 8, 16]} />
          <meshStandardMaterial color="#ffe4d6" roughness={0.45} />
        </mesh>
        <group ref={leftShinRef} position={[0, -0.29, 0]}>
          <mesh position={[0, -0.13, 0]}>
            <capsuleGeometry args={[0.054, 0.2, 8, 16]} />
            <meshStandardMaterial color="#1e1b4b" roughness={0.5} />
          </mesh>
          {/* 白色校園運動鞋 */}
          <mesh position={[0, -0.27, 0.035]} scale={[1.05, 0.72, 1.55]}>
            <sphereGeometry args={[0.068, 16, 16]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.45} />
          </mesh>
        </group>
      </group>

      {/* === 畫面右側腿部 (+X) === */}
      <group ref={rightLegRef} position={[0.1, -0.2, 0]}>
        <mesh position={[0, -0.14, 0]}>
          <capsuleGeometry args={[0.064, 0.2, 8, 16]} />
          <meshStandardMaterial color="#ffe4d6" roughness={0.45} />
        </mesh>
        <group ref={rightShinRef} position={[0, -0.29, 0]}>
          <mesh position={[0, -0.13, 0]}>
            <capsuleGeometry args={[0.054, 0.2, 8, 16]} />
            <meshStandardMaterial color="#1e1b4b" roughness={0.5} />
          </mesh>
          {/* 白色校園運動鞋 */}
          <mesh position={[0, -0.27, 0.035]} scale={[1.05, 0.72, 1.55]}>
            <sphereGeometry args={[0.068, 16, 16]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.45} />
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
