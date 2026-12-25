'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Sparkles as DreiSparkles } from '@react-three/drei';
import * as THREE from 'three';
import { BodyTrackingMode, CampusSceneId, TrackingFrame } from '@/types/tracking';
import { BlackboardContent } from '@/types/ai';
import { damp } from '@/lib/motionFilter';
import ProceduralAvatar from './ProceduralAvatar';
import VRMAvatar from './VRMAvatar';

function wrapChalkText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const chars = Array.from(text);
  const lines: string[] = [];
  let current = '';

  for (const ch of chars) {
    const test = current + ch;
    if (ctx.measureText(test).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch;
      if (lines.length >= maxLines) break;
    } else {
      current = test;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function drawContainedSlide(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
) {
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.fillRect(boxX, boxY, boxW, boxH);
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
  ctx.lineWidth = 4;
  ctx.strokeRect(boxX, boxY, boxW, boxH);

  const iw = Math.max(1, img.naturalWidth || img.width);
  const ih = Math.max(1, img.naturalHeight || img.height);
  const pad = 10;
  const innerW = boxW - pad * 2;
  const innerH = boxH - pad * 2;
  const scale = Math.min(innerW / iw, innerH / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  const dx = boxX + pad + (innerW - dw) * 0.5;
  const dy = boxY + pad + (innerH - dh) * 0.5;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(dx, dy, dw, dh);
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
}

/**
 * 動態產生校園黑板粉筆字、AI 出題與老師／學生上傳之簡報圖片貼圖！
 */
function useChalkboardTexture(sceneId: CampusSceneId, blackboard?: BlackboardContent) {
  return useMemo(() => {
    if (typeof document === 'undefined' || sceneId === 'greenscreen' || sceneId === 'starlight') {
      return null;
    }
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const hasSlide = Boolean(
      blackboard?.slideImage && (blackboard.slideImage.naturalWidth || blackboard.slideImage.width) > 0
    );
    const headerTitle =
      blackboard?.header ||
      (hasSlide
        ? `★ ${blackboard?.slideTitle || 'JCMKEC 虛擬小老師專題簡報講堂'} ★`
        : '★ JCMKEC 校園 VTuber 互動廣播台 ★');

    if (sceneId === 'classroom') {
      const grad = ctx.createLinearGradient(0, 0, 1024, 512);
      grad.addColorStop(0, '#1a4736');
      grad.addColorStop(0.5, '#1f5440');
      grad.addColorStop(1, '#173f30');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1024, 512);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
      for (let i = 0; i < 18; i++) {
        ctx.beginPath();
        ctx.ellipse(
          140 + ((i * 53) % 780),
          110 + ((i * 67) % 300),
          90,
          34,
          (i * 0.3) % Math.PI,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }

      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255, 248, 214, 0.94)';
      ctx.font = 'bold 42px "Segoe UI", "Microsoft JhengHei", sans-serif';
      ctx.fillText(headerTitle, 512, 84);

      ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
      ctx.lineWidth = 3;
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      ctx.moveTo(120, 110);
      ctx.lineTo(904, 110);
      ctx.stroke();
      ctx.setLineDash([]);

      // 若有上傳簡報／圖片：右側 2/3 投影高清簡報畫面，角色自動站立於左側講台區指點講解！
      if (hasSlide && blackboard?.slideImage) {
        ctx.textAlign = 'left';
        ctx.fillStyle = '#fde047';
        ctx.font = 'bold 26px "Segoe UI", "Microsoft JhengHei", sans-serif';
        ctx.fillText(blackboard?.rightTitle || '📌 課堂簡報重點：', 42, 162);

        ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.font = '22px "Segoe UI", "Microsoft JhengHei", sans-serif';
        const notes = blackboard?.rightLines ?? [
          '🖼️ 簡報已投放至 3D 黑板',
          '👉 舉起右手即可指著簡報講解',
          '🎙️ 開啟收音／聲控同步對嘴',
          '🎬 錄製微課短片掃碼傳手機！',
        ];
        notes.slice(0, 4).forEach((line, idx) => {
          const wrapped = wrapChalkText(ctx, line, 275, 2);
          ctx.fillText(wrapped[0] || line, 44, 212 + idx * 54);
        });

        drawContainedSlide(ctx, blackboard.slideImage, 336, 122, 648, 358);
      } else if (blackboard?.quizMode) {
        const qm = blackboard.quizMode;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#fde047';
        ctx.font = 'bold 27px "Segoe UI", "Microsoft JhengHei", sans-serif';
        ctx.fillText('📚 AI 黑板動捕搶答：', 44, 170);

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 24px "Segoe UI", "Microsoft JhengHei", sans-serif';
        const qLines = wrapChalkText(ctx, qm.question, 320, 4);
        qLines.forEach((ln, idx) => {
          ctx.fillText(ln, 44, 214 + idx * 36);
        });

        if (qm.explanation && qm.revealedAnswer) {
          ctx.fillStyle = '#86efac';
          ctx.font = 'bold 20px "Segoe UI", "Microsoft JhengHei", sans-serif';
          const expLines = wrapChalkText(ctx, `💡 ${qm.explanation}`, 325, 3);
          expLines.forEach((ln, idx) => {
            ctx.fillText(ln, 44, 370 + idx * 28);
          });
        } else {
          ctx.fillStyle = 'rgba(186, 230, 253, 0.9)';
          ctx.font = '20px "Segoe UI", "Microsoft JhengHei", sans-serif';
          ctx.fillText('👉 對鏡頭比手勢維持 1 秒作答！', 44, 395);
        }

        // 右翼顯示 A / B / C 三個手勢選項
        ctx.fillStyle = '#fdba74';
        ctx.font = 'bold 26px "Segoe UI", "Microsoft JhengHei", sans-serif';
        ctx.fillText('🎯 比出手勢選答案：', 655, 170);

        const opts: { key: 'A' | 'B' | 'C'; icon: string; label: string }[] = [
          { key: 'A', icon: '✌️ A:', label: qm.optionA },
          { key: 'B', icon: '👍 B:', label: qm.optionB },
          { key: 'C', icon: '👌 C:', label: qm.optionC },
        ];

        opts.forEach((opt, idx) => {
          const yPos = 228 + idx * 62;
          const isCorrect = qm.revealedAnswer === opt.key;
          const isChosen = qm.selected === opt.key;

          if (isCorrect) {
            ctx.fillStyle = 'rgba(34, 197, 94, 0.28)';
            ctx.fillRect(646, yPos - 32, 342, 46);
            ctx.fillStyle = '#86efac';
          } else if (isChosen && qm.revealedAnswer && !isCorrect) {
            ctx.fillStyle = 'rgba(244, 63, 94, 0.25)';
            ctx.fillRect(646, yPos - 32, 342, 46);
            ctx.fillStyle = '#fda4af';
          } else if (isChosen) {
            ctx.fillStyle = 'rgba(250, 204, 21, 0.24)';
            ctx.fillRect(646, yPos - 32, 342, 46);
            ctx.fillStyle = '#fef08a';
          } else {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
          }

          ctx.font = 'bold 24px "Segoe UI", "Microsoft JhengHei", sans-serif';
          const suffix = isCorrect ? ' ⭕' : '';
          ctx.fillText(`${opt.icon} ${opt.label}${suffix}`, 655, yPos);
        });
      } else {
        ctx.textAlign = 'left';
        ctx.fillStyle = 'rgba(186, 230, 253, 0.9)';
        ctx.font = 'bold 28px "Segoe UI", "Microsoft JhengHei", sans-serif';
        ctx.fillText(blackboard?.leftTitle || '📋 今日互動任務：', 52, 185);
        ctx.font = '24px "Segoe UI", "Microsoft JhengHei", sans-serif';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
        const leftItems = blackboard?.leftLines ?? [
          '✌️ 比出勝利 V 手勢',
          '👍 給同學熱情比讚',
          '👋 揮揮手打招呼',
          '😄 保持陽光笑容！',
        ];
        leftItems.slice(0, 4).forEach((line, idx) => {
          ctx.fillText(line, 60, 232 + idx * 42);
        });

        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(253, 186, 116, 0.92)';
        ctx.font = 'bold 28px "Segoe UI", "Microsoft JhengHei", sans-serif';
        ctx.fillText(blackboard?.rightTitle || '🏫 CAMPUS LIVE', 968, 185);
        ctx.font = '24px "Segoe UI", "Microsoft JhengHei", sans-serif';
        const rightItems = blackboard?.rightLines ?? [
          '開放日 AI 動捕體驗 ✨',
          '歡迎全校師生同樂！',
          '♪ 活力滿分 100% ♪',
        ];
        rightItems.slice(0, 4).forEach((line, idx) => {
          ctx.fillStyle =
            idx === 2 ? 'rgba(253, 224, 71, 0.88)' : 'rgba(254, 205, 211, 0.9)';
          ctx.fillText(line, 968, 232 + idx * 44);
        });
      }
    } else if (sceneId === 'auditorium') {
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
      ctx.font = 'bold 46px "Segoe UI", "Microsoft JhengHei", sans-serif';
      ctx.fillText(
        hasSlide
          ? blackboard?.slideTitle || '🏆 JCMKEC 禮堂專題發表大舞台 🏆'
          : blackboard?.rightTitle || '🏆 JCMKEC 校慶活力大舞台 🏆',
        512,
        96
      );
      if (hasSlide && blackboard?.slideImage) {
        drawContainedSlide(ctx, blackboard.slideImage, 332, 118, 636, 344);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#fef3c7';
        ctx.font = 'bold 24px "Segoe UI", "Microsoft JhengHei", sans-serif';
        ctx.fillText('🎤 禮堂簡報展演中', 64, 210);
        ctx.fillStyle = '#ffffff';
        ctx.font = '20px "Segoe UI", "Microsoft JhengHei", sans-serif';
        ctx.fillText('歡迎師生站在講台左側講解', 64, 255);
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 26px "Segoe UI", "Microsoft JhengHei", sans-serif';
        ctx.fillText(
          blackboard?.quizMode?.question || 'SCHOOL SPIRIT • AI VTUBER SHOWCASE',
          512,
          156
        );
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }, [sceneId, blackboard]);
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
  blackboard,
}: {
  sceneId: CampusSceneId;
  hype: number;
  blackboard?: BlackboardContent;
}) {
  const ringRef = useRef<THREE.Mesh>(null);
  const boardTex = useChalkboardTexture(sceneId, blackboard);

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

type OrbitControlsHandle = React.ComponentRef<typeof OrbitControls>;

/**
 * 切換「半身／全身」、「單人／雙人同台」或「黑板投影片」時平滑推進／拉遠 3D 攝影機
 */
function CameraModeRig({
  bodyMode,
  wideStage,
  controlsRef,
}: {
  bodyMode: BodyTrackingMode;
  wideStage: boolean;
  controlsRef: React.RefObject<OrbitControlsHandle | null>;
}) {
  const transitionRemainRef = useRef<number>(0);
  const prevKeyRef = useRef<string>(`${bodyMode}-${wideStage}`);

  useEffect(() => {
    const nextKey = `${bodyMode}-${wideStage}`;
    if (prevKeyRef.current !== nextKey) {
      prevKeyRef.current = nextKey;
      transitionRemainRef.current = 1.15;
    }
  }, [bodyMode, wideStage]);

  useFrame(({ camera }, delta) => {
    if (transitionRemainRef.current <= 0) return;
    const dt = Math.min(delta, 0.05);
    transitionRemainRef.current = Math.max(0, transitionRemainRef.current - dt);

    const goalCam =
      bodyMode === 'full'
        ? { x: 0, y: -0.16, z: wideStage ? 3.35 : 3.05 }
        : { x: 0, y: 0.14, z: wideStage ? 2.3 : 1.9 };
    const goalTarget =
      bodyMode === 'full'
        ? { x: 0, y: -0.24, z: 0 }
        : { x: 0, y: 0.12, z: 0 };

    camera.position.x = damp(camera.position.x, goalCam.x, 7.5, dt);
    camera.position.y = damp(camera.position.y, goalCam.y, 7.5, dt);
    camera.position.z = damp(camera.position.z, goalCam.z, 7.5, dt);

    const ctrl = controlsRef.current;
    if (ctrl) {
      ctrl.target.x = damp(ctrl.target.x, goalTarget.x, 7.5, dt);
      ctrl.target.y = damp(ctrl.target.y, goalTarget.y, 7.5, dt);
      ctrl.target.z = damp(ctrl.target.z, goalTarget.z, 7.5, dt);
      ctrl.update();
    }
  });

  return null;
}

interface VTuberCanvasProps {
  trackingRef: React.MutableRefObject<TrackingFrame>;
  secondTrackingRef?: React.MutableRefObject<TrackingFrame>;
  aiSpeechRef?: React.MutableRefObject<{ speaking: boolean; mouthOpen: number }>;
  micMouthRef?: React.MutableRefObject<{ active: boolean; mouthOpen: number }>;
  vrmUrl: string | null;
  partnerVrmUrl?: string | null;
  sceneId: CampusSceneId;
  bodyMode?: BodyTrackingMode;
  duetMode?: boolean;
  blackboard?: BlackboardContent;
  combo: number;
  hype: number;
  burstSeed: number;
  onVrmLoaded: (name: string) => void;
  onVrmError: (msg: string) => void;
}

export default function VTuberCanvas({
  trackingRef,
  secondTrackingRef,
  aiSpeechRef,
  micMouthRef,
  vrmUrl,
  partnerVrmUrl,
  sceneId,
  bodyMode = 'half',
  duetMode = false,
  blackboard,
  combo,
  hype,
  burstSeed,
  onVrmLoaded,
  onVrmError,
}: VTuberCanvasProps) {
  const isGreenScreen = sceneId === 'greenscreen';
  const isDaylight = sceneId === 'classroom' || sceneId === 'auditorium' || isGreenScreen;
  const controlsRef = useRef<OrbitControlsHandle | null>(null);

  const hasSlideOnBoard = Boolean(
    blackboard?.slideImage && (sceneId === 'classroom' || sceneId === 'auditorium')
  );
  const wideStage = duetMode || hasSlideOnBoard;
  const primaryOffsetX = duetMode ? -0.52 : hasSlideOnBoard ? -0.56 : 0;
  const partnerOffsetX = 0.52;

  return (
    <div className="w-full h-full relative">
      <Canvas
        dpr={[1, 1.5]}
        camera={{ position: [0, 0.14, 1.9], fov: 38 }}
        gl={{
          antialias: true,
          alpha: true,
          preserveDrawingBuffer: true,
          powerPreference: 'high-performance',
        }}
        onCreated={({ gl }) => {
          gl.domElement.dataset.vtuberCanvas = 'true';
        }}
      >
        {/* OBS 綠幕直播模式採用標準廣播級純綠底 (#00b140)，並隱藏背景與粒子方便一鍵 Chroma Key 去背 */}
        {isGreenScreen && <color attach="background" args={['#00b140']} />}

        {/* 陽光教室／禮堂採用明亮柔和自然打光，晚會模式採用舞台輪廓光 */}
        <ambientLight intensity={isDaylight ? 1.45 : 1.15} />
        <directionalLight
          position={[1.6, 2.4, 2.6]}
          intensity={isDaylight ? 1.35 : 1.3}
          color={isDaylight ? '#fffbeb' : '#fff7ed'}
        />
        <pointLight
          position={[-1.8, 1.2, 0.4]}
          intensity={isGreenScreen ? 0.45 : isDaylight ? 0.65 : 1.4}
          color={isGreenScreen ? '#ffffff' : isDaylight ? '#bae6fd' : '#f43f5e'}
        />
        <pointLight
          position={[1.8, 1.0, 0.4]}
          intensity={isGreenScreen ? 0.45 : isDaylight ? 0.55 : 1.4}
          color={isGreenScreen ? '#ffffff' : isDaylight ? '#fde68a' : '#38bdf8'}
        />

        {!isGreenScreen && (
          <CampusStageBackdrop sceneId={sceneId} hype={hype} blackboard={blackboard} />
        )}

        {!isGreenScreen && (
          <DreiSparkles
            count={isDaylight ? 26 : 45}
            scale={[3.8, 2.6, 2]}
            size={isDaylight ? 1.8 : 2.4}
            speed={0.38}
            color={sceneId === 'classroom' ? '#fde047' : '#fbbf24'}
            opacity={isDaylight ? 0.45 : 0.65}
          />
        )}

        <ComboBurstParticles burstSeed={burstSeed} />

        {vrmUrl ? (
          <VRMAvatar
            url={vrmUrl}
            trackingRef={trackingRef}
            aiSpeechRef={aiSpeechRef}
            micMouthRef={micMouthRef}
            bodyMode={bodyMode}
            stageOffsetX={primaryOffsetX}
            combo={combo}
            onLoaded={onVrmLoaded}
            onError={onVrmError}
          />
        ) : (
          <ProceduralAvatar
            trackingRef={trackingRef}
            aiSpeechRef={aiSpeechRef}
            micMouthRef={micMouthRef}
            bodyMode={bodyMode}
            stageOffsetX={primaryOffsetX}
            combo={combo}
          />
        )}

        {duetMode && secondTrackingRef && (
          partnerVrmUrl ? (
            <VRMAvatar
              url={partnerVrmUrl}
              trackingRef={secondTrackingRef}
              bodyMode={bodyMode}
              stageOffsetX={partnerOffsetX}
              combo={combo}
            />
          ) : (
            <ProceduralAvatar
              trackingRef={secondTrackingRef}
              bodyMode={bodyMode}
              stageOffsetX={partnerOffsetX}
              combo={combo}
            />
          )
        )}

        <CameraModeRig bodyMode={bodyMode} wideStage={wideStage} controlsRef={controlsRef} />

        <OrbitControls
          ref={controlsRef}
          enablePan={true}
          minDistance={0.85}
          maxDistance={5.2}
          minPolarAngle={Math.PI * 0.25}
          maxPolarAngle={Math.PI * 0.72}
          minAzimuthAngle={-Math.PI * 0.45}
          maxAzimuthAngle={Math.PI * 0.45}
          target={[0, 0.12, 0]}
        />
      </Canvas>
    </div>
  );
}
