'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Camera, Eye, EyeOff, AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react';
import { CameraStatus, TrackingFrame } from '@/types/tracking';

const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const POSE_UPPER_CONNECTIONS: [number, number][] = [
  [0, 1],
  [0, 2],
  [2, 4],
  [1, 3],
  [3, 5],
];

interface CameraPreviewProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  trackingRef: React.MutableRefObject<TrackingFrame>;
  status: CameraStatus;
  errorMessage: string | null;
  mirror: boolean;
  showSkeleton: boolean;
  showFps: boolean;
  fps: number;
  hasFace: boolean;
  hasPose?: boolean;
  hasHands?: boolean;
  gestureBadge: string | null;
  onStartCamera: () => void;
  onStartDemo: () => void;
  onToggleSkeleton: () => void;
}

export default function CameraPreview({
  videoRef,
  trackingRef,
  status,
  errorMessage,
  mirror,
  showSkeleton,
  showFps,
  fps,
  hasFace,
  hasPose = false,
  hasHands = false,
  gestureBadge,
  onStartCamera,
  onStartDemo,
  onToggleSkeleton,
}: CameraPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // 預設在未開啟真實鏡頭（如模擬模式／待機）時自動收合為極簡膠囊，不遮擋黑板與角色視野！
  const [manualCollapsed, setManualCollapsed] = useState<boolean | null>(null);

  // 當切換至真實鏡頭串流時預設展開小預覽窗，其他狀態預設收合避免黑框擋畫面
  const isCollapsed =
    manualCollapsed !== null ? manualCollapsed : status !== 'streaming' && status !== 'denied' && status !== 'error';

  useEffect(() => {
    if (status === 'streaming') {
      setManualCollapsed(false);
    } else if (status === 'demo' || status === 'idle') {
      setManualCollapsed(true);
    }
  }, [status]);

  useEffect(() => {
    let rafId = 0;

    const drawOverlay = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);

          if (showSkeleton && status === 'streaming') {
            const frame = trackingRef.current;

            if (frame.debugPosePoints && frame.debugPosePoints.length >= 6) {
              ctx.strokeStyle = '#34d399';
              ctx.lineWidth = 2.2;
              for (const [a, b] of POSE_UPPER_CONNECTIONS) {
                const pa = frame.debugPosePoints[a];
                const pb = frame.debugPosePoints[b];
                if (pa && pb) {
                  ctx.beginPath();
                  ctx.moveTo(pa.x * w, pa.y * h);
                  ctx.lineTo(pb.x * w, pb.y * h);
                  ctx.stroke();
                }
              }
              ctx.fillStyle = '#6ee7b7';
              for (const pt of frame.debugPosePoints) {
                if (!pt) continue;
                ctx.beginPath();
                ctx.arc(pt.x * w, pt.y * h, 2.8, 0, Math.PI * 2);
                ctx.fill();
              }
            }

            if (frame.debugFacePoints.length > 0) {
              ctx.fillStyle = '#38bdf8';
              for (const pt of frame.debugFacePoints) {
                ctx.beginPath();
                ctx.arc(pt.x * w, pt.y * h, 1.8, 0, Math.PI * 2);
                ctx.fill();
              }
            }

            if (frame.debugHandsPoints.length > 0) {
              ctx.strokeStyle = '#fbbf24';
              ctx.lineWidth = 1.8;
              for (const hand of frame.debugHandsPoints) {
                for (const [a, b] of HAND_CONNECTIONS) {
                  if (hand[a] && hand[b]) {
                    ctx.beginPath();
                    ctx.moveTo(hand[a].x * w, hand[a].y * h);
                    ctx.lineTo(hand[b].x * w, hand[b].y * h);
                    ctx.stroke();
                  }
                }
                ctx.fillStyle = '#ef4444';
                for (const pt of hand) {
                  ctx.beginPath();
                  ctx.arc(pt.x * w, pt.y * h, 2.2, 0, Math.PI * 2);
                  ctx.fill();
                }
              }
            }
          }
        }
      }
      rafId = requestAnimationFrame(drawOverlay);
    };

    rafId = requestAnimationFrame(drawOverlay);
    return () => cancelAnimationFrame(rafId);
  }, [showSkeleton, status, trackingRef]);

  return (
    <div className="relative z-20 select-none">
      {/* 注意：即使收合，video 元素仍須保留於 DOM (設為 sr-only 隱藏) 供 MediaPipe 持續讀取影格！ */}
      <div
        className={`rounded-2xl bg-slate-950/65 backdrop-blur-md border border-white/15 shadow-lg overflow-hidden transition-all ${
          isCollapsed ? 'w-auto max-w-xs' : 'w-40 sm:w-44'
        }`}
      >
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold">
            <span
              className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                status === 'streaming'
                  ? 'bg-emerald-400 animate-pulse'
                  : status === 'demo'
                  ? 'bg-amber-400'
                  : status === 'loading_model' || status === 'requesting_camera'
                  ? 'bg-cyan-400 animate-ping'
                  : 'bg-slate-500'
              }`}
            />
            <span className="text-slate-100 whitespace-nowrap">
              {status === 'streaming'
                ? '鏡頭動捕'
                : status === 'demo'
                ? '模擬模式'
                : status === 'loading_model'
                ? '載入 AI...'
                : status === 'requesting_camera'
                ? '授權中...'
                : '鏡頭待機'}
            </span>
          </div>

          <div className="flex items-center gap-1">
            {showFps && (status === 'streaming' || status === 'demo') && (
              <span className="px-1 py-0.5 text-[10px] font-mono rounded bg-cyan-500/20 text-cyan-200">
                {fps}fps
              </span>
            )}

            {status !== 'streaming' && status !== 'loading_model' && status !== 'requesting_camera' && (
              <button
                type="button"
                onClick={onStartCamera}
                className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-500/25 hover:bg-emerald-500/40 text-emerald-200 border border-emerald-400/40 flex items-center gap-1 transition"
              >
                <Camera className="w-3 h-3" />
                開鏡頭
              </button>
            )}

            {status === 'streaming' && (
              <button
                type="button"
                onClick={onToggleSkeleton}
                title={showSkeleton ? '隱藏骨架線' : '顯示骨架線'}
                className={`p-0.5 rounded transition ${
                  showSkeleton ? 'text-amber-300' : 'text-slate-400 hover:text-white'
                }`}
              >
                {showSkeleton ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              </button>
            )}

            <button
              type="button"
              onClick={() => setManualCollapsed(!isCollapsed)}
              title={isCollapsed ? '展開鏡頭小窗' : '收合小窗以騰出畫面'}
              className="p-0.5 rounded bg-white/10 text-slate-300 hover:bg-white/20"
            >
              {isCollapsed ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* 即時手勢小標籤 */}
        {gestureBadge && (
          <div className="px-2.5 py-0.5 bg-amber-500/20 border-t border-amber-400/25 text-[10px] font-bold text-amber-200 truncate">
            {gestureBadge}
          </div>
        )}

        {/* 精巧角落子母畫面 (僅展開時顯示 w-40/w-44，收合時以 w-px h-px 保持串流不佔空間) */}
        <div
          className={
            isCollapsed
              ? 'w-px h-px opacity-0 pointer-events-none overflow-hidden absolute'
              : 'relative aspect-[4/3] bg-slate-900/90 border-t border-white/10'
          }
        >
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={`w-full h-full object-cover ${
              status === 'streaming' ? 'opacity-90' : 'opacity-0'
            } ${mirror ? '-scale-x-100' : ''}`}
          />

          <canvas
            ref={canvasRef}
            width={240}
            height={180}
            className="absolute inset-0 w-full h-full pointer-events-none"
          />

          {status === 'streaming' && (
            <div className="absolute bottom-1 left-1 flex flex-wrap items-center gap-0.5">
              <span
                className={`px-1 py-0.2 rounded text-[9px] font-semibold backdrop-blur-sm ${
                  hasFace ? 'bg-emerald-500/35 text-emerald-100' : 'bg-rose-500/40 text-rose-100'
                }`}
              >
                {hasFace ? '臉1:1' : '無臉部'}
              </span>
              {hasPose && (
                <span className="px-1 py-0.2 rounded text-[9px] font-semibold bg-sky-500/35 text-sky-100">
                  肩肘
                </span>
              )}
              {hasHands && (
                <span className="px-1 py-0.2 rounded text-[9px] font-semibold bg-amber-500/35 text-amber-100">
                  五指
                </span>
              )}
            </div>
          )}

          {(status === 'denied' || status === 'no_device' || status === 'error') && !isCollapsed && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-2 text-center bg-slate-950/90">
              <AlertTriangle className="w-4 h-4 text-rose-400 mb-1" />
              <p className="text-[10px] text-rose-200 line-clamp-2 mb-1.5">
                {errorMessage || '無法存取攝影機'}
              </p>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={onStartCamera}
                  className="px-2 py-0.5 rounded text-[10px] font-semibold bg-cyan-500/25 text-cyan-200"
                >
                  重試
                </button>
                <button
                  type="button"
                  onClick={onStartDemo}
                  className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/25 text-amber-200"
                >
                  模擬
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
