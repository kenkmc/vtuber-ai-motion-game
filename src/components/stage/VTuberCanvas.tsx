'use client';

import React, { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Sparkles as DreiSparkles } from '@react-three/drei';
import * as THREE from 'three';
import { CampusSceneId, TrackingFrame } from '@/types/tracking';
import ProceduralAvatar from './ProceduralAvatar';
import VRMAvatar from './VRMAvatar';

/**
 * 動態產生校園黑板粉筆字與插畫貼圖（免外部字型檔，純客戶端 Canvas 渲染）
 */
function useChalkboardTexture(sceneId: CampusSceneId) {
  return useMemo(() => {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    if (sceneId === 'classroom') {
      // 經典墨綠教室黑板底色與粉筆擦痕質感
      const grad = ctx.createLinearGradient(0, 0, 1024, 512);
      grad.addColorStop(0, '#1a4736');
      grad.addColorStop(0.5, '#1f5440');
      grad.addColorStop(1, '#173f30');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1024, 512);

      // 柔和粉筆板擦霧面紋理
      ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
      for (let i = 0; i < 18; i++) {
        ctx.beginPath();
        ctx.ellipse(
          140 + (i * 53) % 780,
          110 + (i * 67) % 300,
          90,
          34,
          (i * 0.3) % Math.PI,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }

      // 頂部校園電視台標題粉筆字
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255, 248, 214, 0.92)';
      ctx.font = 'bold 44px "Segoe UI", "Microsoft JhengHei", sans-serif';
      ctx.fillText('★ JCMKEC 校園 VTuber 互動廣播台 ★', 512, 86);

      ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
      ctx.lineWidth = 3;
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      ctx.moveTo(150, 112);
      ctx.lineTo(874, 112);
      ctx.stroke();
      ctx.setLineDash([]);

      // 左右兩側可愛校園粉筆塗鴉（避開中間角色站位！）
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(186, 230, 253, 0.88)';
      ctx.font = 'bold 28px "Segoe UI", "Microsoft JhengHei", sans-serif';
      ctx.fillText('📋 今日互動任務：', 56, 185);
      ctx.font = '24px "Segoe UI", "Microsoft JhengHei", sans-serif';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.fillText('✌️ 比出勝利 V 手勢', 66, 232);
      ctx.fillText('👍 給同學熱情比讚', 66, 274);
      ctx.fillText('👋 揮揮手打招呼', 66, 316);
      ctx.fillText('😄 保持陽光笑容！', 66, 358);

      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(253, 186, 116, 0.9)';
      ctx.font = 'bold 28px "Segoe UI", "Microsoft JhengHei", sans-serif';
      ctx.fillText('🏫 CAMPUS LIVE', 966, 185);
      ctx.font = '24px "Segoe UI", "Microsoft JhengHei", sans-serif';
      ctx.fillStyle = 'rgba(254, 205, 211, 0.88)';
      ctx.fillText('開放日 AI 動捕體驗 ✨', 966, 232);
      ctx.fillText('歡迎全校師生同樂！', 966, 274);
      ctx.fillStyle = 'rgba(253, 224, 71, 0.85)';
      ctx.fillText('♪ 活力滿分 100% ♪', 966, 322);
    } else if (sceneId === 'auditorium') {
      // 校慶禮堂紅金榮譽背板
      const grad = ctx.createLinearGradient(0, 0, 1024, 512);
      grad.addColorStop(0, '#7f1d1d');
      grad.addColorStop(0.5, '#991b1b');
      grad.addColorStop(1, '#6b141a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1024, 512);

      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 10;
      ctx.strokeRect(24, 24, 976, 464);
      ctx.lineWidth = 3;
      ctx.strokeRect(42, 42, 940, 428);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 50px "Segoe UI", "Microsoft JhengHei", sans-serif';
      ctx.fillText('🏆 JCMKEC 校慶活力大舞台 🏆', 512, 105);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 28px "Segoe UI", "Microsoft JhengHei", sans-serif';
      ctx.fillText('SCHOOL SPIRIT • AI VTUBER SHOWCASE', 512, 156);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }, [sceneId]);
}

function ComboBurstParticles({ burstSeed }: { burstSeed: number }) {
  const groupRef = useRef<THREE.Group>(null);
  const progressRef = useRef(2);
  const prevSeedRef = useRef(burstSeed);

  const particles = useMemo(() => {
    return Array.from({ length: 22 }, (_, i) => {
      const angle = (i / 22) * Math.PI * 2;
      const speed = 0.9 + (i % 4) * 0.35;
      const color = i % 3 === 0 ? '#f59e0b' : i % 3 === 1 ? '#ef4444' : '#38bdf8';
      return {
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed + 0.4,
        vz: ((i % 5) - 2) * 0.2,
        color,
        size: 0.032 + (i % 3) * 0.014,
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
 * 3D 校園場景背景（支援：陽光教室廣播台 / 校慶禮堂舞台 / 星光才藝晚會）
 */
function CampusStageBackdrop({
  sceneId,
  hype,
}: {
  sceneId: CampusSceneId;
  hype: number;
}) {
  const ringRef = useRef<THREE.Mesh>(null);
  const boardTex = useChalkboardTexture(sceneId);

  useFrame((_, delta) => {
    if (ringRef.current) {
      ringRef.current.rotation.z += delta * (0.2 + (hype / 100) * 0.5);
    }
  });

  if (sceneId === 'classroom') {
    return (
      <group>
        {/* 溫暖米白教室背牆 */}
        <mesh position={[0, 0.4, -1.45]} receiveShadow>
          <planeGeometry args={[7.5, 4.5]} />
          <meshStandardMaterial color="#f5efe6" roughness={0.85} />
        </mesh>
        {/* 教室下半部木質護牆板 */}
        <mesh position={[0, -0.95, -1.43]}>
          <planeGeometry args={[7.5, 1.4]} />
          <meshStandardMaterial color="#d6b588" roughness={0.75} />
        </mesh>

        {/* 溫暖木紋教室地板 */}
        <mesh position={[0, -1.12, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[7.5, 5.5]} />
          <meshStandardMaterial color="#c99a6b" roughness={0.65} />
        </mesh>
        {/* 地板校園紅金站位圓環 */}
        <mesh position={[0, -1.11, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.52, 0.64, 48]} />
          <meshBasicMaterial color="#dc2626" transparent opacity={0.55} side={THREE.DoubleSide} />
        </mesh>

        {/* 3D 教室大黑板 + 實木邊框 + 粉筆槽 */}
        <group position={[0, 0.34, -1.36]}>
          {/* 木框底板 */}
          <mesh>
            <boxGeometry args={[3.16, 1.62, 0.05]} />
            <meshStandardMaterial color="#9c6635" roughness={0.6} />
          </mesh>
          {/* 墨綠粉筆黑板面 */}
          <mesh position={[0, 0, 0.03]}>
            <planeGeometry args={[2.98, 1.46]} />
            {boardTex ? (
              <meshBasicMaterial map={boardTex} />
            ) : (
              <meshStandardMaterial color="#1d4d3a" roughness={0.8} />
            )}
          </mesh>
          {/* 底部粉筆溝槽與板擦、彩色粉筆 */}
          <mesh position={[0, -0.78, 0.06]}>
            <boxGeometry args={[3.16, 0.05, 0.1]} />
            <meshStandardMaterial color="#855327" roughness={0.6} />
          </mesh>
          <mesh position={[-0.75, -0.73, 0.08]}>
            <boxGeometry args={[0.16, 0.055, 0.07]} />
            <meshStandardMaterial color="#2563eb" roughness={0.5} />
          </mesh>
          <mesh position={[0.62, -0.745, 0.08]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.012, 0.012, 0.09, 10]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
          <mesh position={[0.74, -0.745, 0.08]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.012, 0.012, 0.09, 10]} />
            <meshBasicMaterial color="#fde047" />
          </mesh>
        </group>

        {/* 左側陽光教室窗框光影 */}
        <group position={[-2.15, 0.55, -1.38]}>
          <mesh>
            <planeGeometry args={[0.85, 1.35]} />
            <meshBasicMaterial color="#e0f2fe" />
          </mesh>
        </group>
      </group>
    );
  }

  if (sceneId === 'auditorium') {
    return (
      <group>
        {/* 校慶禮堂深紅布幕與榮譽主背板 */}
        <mesh position={[0, 0.45, -1.5]}>
          <planeGeometry args={[8, 4.8]} />
          <meshStandardMaterial color="#450a0a" roughness={0.75} />
        </mesh>
        {/* 左右舞台紅絲絨布幕柱 */}
        <mesh position={[-1.95, 0.4, -1.25]}>
          <cylinderGeometry args={[0.28, 0.32, 3.4, 20]} />
          <meshStandardMaterial color="#991b1b" roughness={0.55} />
        </mesh>
        <mesh position={[1.95, 0.4, -1.25]}>
          <cylinderGeometry args={[0.28, 0.32, 3.4, 20]} />
          <meshStandardMaterial color="#991b1b" roughness={0.55} />
        </mesh>

        {/* 校慶中央榮譽背板 */}
        <mesh position={[0, 0.35, -1.36]}>
          <planeGeometry args={[3.1, 1.55]} />
          {boardTex ? (
            <meshBasicMaterial map={boardTex} />
          ) : (
            <meshStandardMaterial color="#7f1d1d" />
          )}
        </mesh>

        {/* 禮堂楓木體育館舞台地板 */}
        <mesh position={[0, -1.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[8, 5.5]} />
          <meshStandardMaterial color="#d9a066" roughness={0.45} />
        </mesh>
        <mesh ref={ringRef} position={[0, -1.11, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.58, 0.72, 48]} />
          <meshBasicMaterial color="#fbbf24" transparent opacity={0.7} side={THREE.DoubleSide} />
        </mesh>
      </group>
    );
  }

  // 星光才藝晚會舞台 (starlight)
  return (
    <group position={[0, 0.25, -1.15]}>
      <mesh ref={ringRef}>
        <torusGeometry args={[1.15, 0.018, 12, 64]} />
        <meshBasicMaterial color="#f59e0b" transparent opacity={0.5} />
      </mesh>
      <mesh>
        <torusGeometry args={[0.88, 0.01, 12, 64]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.4} />
      </mesh>
      <mesh position={[0, -1.36, 1.15]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.55, 0.72, 48]} />
        <meshBasicMaterial color="#ef4444" transparent opacity={0.45} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

interface VTuberCanvasProps {
  trackingRef: React.MutableRefObject<TrackingFrame>;
  vrmUrl: string | null;
  sceneId: CampusSceneId;
  combo: number;
  hype: number;
  burstSeed: number;
  onVrmLoaded: (name: string) => void;
  onVrmError: (msg: string) => void;
}

export default function VTuberCanvas({
  trackingRef,
  vrmUrl,
  sceneId,
  combo,
  hype,
  burstSeed,
  onVrmLoaded,
  onVrmError,
}: VTuberCanvasProps) {
  const isDaylight = sceneId === 'classroom' || sceneId === 'auditorium';

  return (
    <div className="w-full h-full relative">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [0, 0.16, 1.72], fov: 37 }}
        gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }}
        onCreated={({ gl }) => {
          gl.domElement.dataset.vtuberCanvas = 'true';
        }}
      >
        {/* 陽光教室／禮堂採用明亮柔和自然打光，晚會模式採用舞台輪廓光 */}
        <ambientLight intensity={isDaylight ? 1.45 : 1.15} />
        <directionalLight
          position={[1.6, 2.4, 2.6]}
          intensity={isDaylight ? 1.35 : 1.3}
          color={isDaylight ? '#fffbeb' : '#fff7ed'}
          castShadow
        />
        <pointLight
          position={[-1.8, 1.2, 0.4]}
          intensity={isDaylight ? 0.65 : 1.4}
          color={isDaylight ? '#bae6fd' : '#f43f5e'}
        />
        <pointLight
          position={[1.8, 1.0, 0.4]}
          intensity={isDaylight ? 0.55 : 1.4}
          color={isDaylight ? '#fde68a' : '#38bdf8'}
        />

        <CampusStageBackdrop sceneId={sceneId} hype={hype} />

        <DreiSparkles
          count={isDaylight ? 26 : 45}
          scale={[3.8, 2.6, 2]}
          size={isDaylight ? 1.8 : 2.4}
          speed={0.38}
          color={sceneId === 'classroom' ? '#fde047' : '#fbbf24'}
          opacity={isDaylight ? 0.45 : 0.65}
        />

        <ComboBurstParticles burstSeed={burstSeed} />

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
          enablePan={true}
          minDistance={0.85}
          maxDistance={4.2}
          minPolarAngle={Math.PI * 0.28}
          maxPolarAngle={Math.PI * 0.68}
          minAzimuthAngle={-Math.PI * 0.45}
          maxAzimuthAngle={Math.PI * 0.45}
          target={[0, 0.12, 0]}
        />
      </Canvas>
    </div>
  );
}
