'use client';

import React, { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Sparkles as DreiSparkles } from '@react-three/drei';
import * as THREE from 'three';
import { TrackingFrame } from '@/types/tracking';
import ProceduralAvatar from './ProceduralAvatar';
import VRMAvatar from './VRMAvatar';

interface ComboBurstParticlesProps {
  burstSeed: number;
}

/**
 * 挑戰成功時的 3D 舞台粒子爆發特效
 */
function ComboBurstParticles({ burstSeed }: ComboBurstParticlesProps) {
  const groupRef = useRef<THREE.Group>(null);
  const progressRef = useRef(2);
  const prevSeedRef = useRef(burstSeed);

  const particles = useMemo(() => {
    return Array.from({ length: 22 }, (_, i) => {
      const angle = (i / 22) * Math.PI * 2;
      const speed = 0.9 + (i % 4) * 0.35;
      const color = i % 3 === 0 ? '#f472b6' : i % 3 === 1 ? '#38bdf8' : '#facc15';
      return {
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed + 0.4,
        vz: ((i % 5) - 2) * 0.2,
        color,
        size: 0.03 + (i % 3) * 0.014,
      };
    });
  }, []);

  if (burstSeed !== prevSeedRef.current) {
    prevSeedRef.current = burstSeed;
    progressRef.current = 0;
  }

  useFrame((_, delta) => {
    if (!groupRef.current) return;
    if (progressRef.current > 1.2) {
      groupRef.current.visible = false;
      return;
    }
    groupRef.current.visible = true;
    progressRef.current += delta * 1.35;
    const p = progressRef.current;

    groupRef.current.children.forEach((child, idx) => {
      const cfg = particles[idx];
      if (!cfg) return;
      child.position.set(
        cfg.vx * p,
        0.35 + cfg.vy * p - 0.8 * p * p,
        -0.2 + cfg.vz * p
      );
      const scale = Math.max(0.001, 1 - p * 0.85);
      child.scale.setScalar(scale);
      child.rotation.z += delta * 4;
      child.rotation.y += delta * 3;
    });
  });

  return (
    <group ref={groupRef} visible={false}>
      {particles.map((cfg, idx) => (
        <mesh key={idx}>
          <octahedronGeometry args={[cfg.size, 0]} />
          <meshBasicMaterial color={cfg.color} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * 舞台霓虹背景光環
 */
function StageBackdrop({ hype }: { hype: number }) {
  const ringRef = useRef<THREE.Mesh>(null);
  useFrame((_, delta) => {
    if (ringRef.current) {
      ringRef.current.rotation.z += delta * (0.25 + (hype / 100) * 0.6);
    }
  });

  return (
    <group position={[0, 0.25, -1.1]}>
      <mesh ref={ringRef}>
        <torusGeometry args={[1.15, 0.018, 12, 64]} />
        <meshBasicMaterial color="#c084fc" transparent opacity={0.45} />
      </mesh>
      <mesh>
        <torusGeometry args={[0.88, 0.01, 12, 64]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.35} />
      </mesh>
      {/* 底部舞台光盤 */}
      <mesh position={[0, -1.05, 0.9]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.55, 0.72, 48]} />
        <meshBasicMaterial color="#ec4899" transparent opacity={0.35} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

interface VTuberCanvasProps {
  trackingRef: React.MutableRefObject<TrackingFrame>;
  vrmUrl: string | null;
  combo: number;
  hype: number;
  burstSeed: number;
  onVrmLoaded: (name: string) => void;
  onVrmError: (msg: string) => void;
}

export default function VTuberCanvas({
  trackingRef,
  vrmUrl,
  combo,
  hype,
  burstSeed,
  onVrmLoaded,
  onVrmError,
}: VTuberCanvasProps) {
  return (
    <div className="w-full h-full relative">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [0, 0.22, 1.48], fov: 35 }}
        gl={{ antialias: true, alpha: true }}
      >
        {/* 實況攝影棚三點式柔光與霓虹輪廓光 */}
        <ambientLight intensity={1.15} />
        <directionalLight position={[1.5, 2.2, 2.5]} intensity={1.4} color="#fff7ed" castShadow />
        <pointLight position={[-1.8, 1.2, -0.5]} intensity={1.6} color="#ec4899" />
        <pointLight position={[1.8, 1.0, -0.5]} intensity={1.5} color="#38bdf8" />

        <StageBackdrop hype={hype} />

        {/* 漂浮星塵粒子 */}
        <DreiSparkles
          count={45}
          scale={[3.6, 2.6, 2]}
          size={2.4}
          speed={0.45}
          color="#f0abfc"
          opacity={0.65}
        />

        {/* 成功連擊 3D 爆發粒子 */}
        <ComboBurstParticles burstSeed={burstSeed} />

        {/* 角色渲染：若有上傳自訂 .vrm 則載入 VRM，否則渲染內建 3D 角色 */}
        {vrmUrl ? (
          <VRMAvatar
            url={vrmUrl}
            trackingRef={trackingRef}
            combo={combo}
            onLoaded={onVrmLoaded}
            onError={onVrmError}
          />
        ) : (
          <ProceduralAvatar trackingRef={trackingRef} combo={combo} />
        )}

        <OrbitControls
          enablePan={false}
          minDistance={0.85}
          maxDistance={2.8}
          minPolarAngle={Math.PI * 0.30}
          maxPolarAngle={Math.PI * 0.65}
          minAzimuthAngle={-Math.PI * 0.38}
          maxAzimuthAngle={Math.PI * 0.38}
          target={[0, 0.20, 0]}
        />
      </Canvas>
    </div>
  );
}
