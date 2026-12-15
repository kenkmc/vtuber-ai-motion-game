'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Eye, EyeOff, Sparkles, AlertTriangle } from 'lucide-react';
import { CameraStatus, TrackingFrame } from '@/types/tracking';

const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

// debugPosePoints 順序：[0:左肩, 1:右肩, 2:左肘, 3:右肘, 4:左腕, 5:右腕]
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
  const [collapsed, setCollapsed] = useState(false);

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

            // 上半身肩肘腕骨架連線
            if (frame.debugPosePoints && frame.debugPosePoints.length >= 6) {
              ctx.strokeStyle = '#34d399';
              ctx.lineWidth = 2.5;
              ctx.shadowColor = '#10b981';
              ctx.shadowBlur = 5;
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
                ctx.arc(pt.x * w, pt.y * h, 3.2, 0, Math.PI * 2);
                ctx.fill();
              }
            }

            if (frame.debugFacePoints.length > 0) {
              ctx.fillStyle = '#38bdf8';
              ctx.shadowColor = '#38bdf8';
              ctx.shadowBlur = 4;
              for (const pt of frame.debugFacePoints) {
                ctx.beginPath();
                ctx.arc(pt.x * w, pt.y * h, 2, 0, Math.PI * 2);
                ctx.fill();
              }
            }

            if (frame.debugHandsPoints.length > 0) {
              ctx.strokeStyle = '#fbbf24';
              ctx.lineWidth = 2;
              ctx.shadowColor = '#f59e0b';
              ctx.shadowBlur = 5;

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
                  ctx.arc(pt.x * w, pt.y * h, 2.6, 0, Math.PI * 2);
                  ctx.fill();
                }
              }
            }
            ctx.shadowBlur = 0;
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
      <div className="w-56 sm:w-64 rounded-2xl bg-slate-950/85 backdrop-blur-xl border border-white/15 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-3 py-2 bg-white/5 border-b border-white/10">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <span
              className={`inline-block w-2 h-2 rounded-full ${
                status === 'streaming'
                  ? 'bg-emerald-400 animate-pulse'
                  : status === 'demo'
                  ? 'bg-amber-400 animate-pulse'
                  : status === 'loading_model' || status === 'requesting_camera'
                  ? 'bg-cyan-400 animate-ping'
                  : 'bg-slate-500'
              }`}
            />
            <span className="text-slate-200">
              {status === 'streaming'
                ? 'AI 鏡頭追蹤中'
                : status === 'demo'
                ? '模擬測試模式'
                : status === 'loading_model'
                ? '載入 AI 模型...'
                : status === 'requesting_camera'
                ? '請求鏡頭權限...'
                : '動捕預覽視窗'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {showFps && (status === 'streaming' || status === 'demo') && (
              <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-cyan-500/20 text-cyan-300 border border-cyan-400/30">
                {fps} FPS
              </span>
            )}
            <button
              type="button"
              onClick={onToggleSkeleton}
              title={showSkeleton ? '隱藏除錯骨架' : '顯示除錯骨架'}
              className={`p-1 rounded-md transition ${
                showSkeleton
                  ? 'bg-amber-500/25 text-amber-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {showSkeleton ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className="px-1.5 py-0.5 text-[10px] rounded bg-white/10 text-slate-300 hover:bg-white/20"
            >
              {collapsed ? '展開' : '收合'}
            </button>
          </div>
        </div>

        {/* 即時手勢辨識徽章（收合或展開皆可一目了然） */}
        {gestureBadge && (
          <div className="px-3 py-1 bg-gradient-to-r from-amber-500/25 via-red-500/20 to-amber-500/25 border-b border-amber-400/30 text-[11px] font-extrabold text-amber-200 flex items-center justify-between">
            <span>AI 手勢識別：</span>
            <span className="text-white">{gestureBadge}</span>
          </div>
        )}

        <div className={`relative aspect-[4/3] bg-slate-900 ${collapsed ? 'hidden' : 'block'}`}>
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={`w-full h-full object-cover transition-opacity duration-300 ${
              status === 'streaming' ? 'opacity-90' : 'opacity-0'
            } ${mirror ? '-scale-x-100' : ''}`}
          />

          <canvas
            ref={canvasRef}
            width={320}
            height={240}
            className="absolute inset-0 w-full h-full pointer-events-none"
          />

          {status === 'streaming' && (
            <div className="absolute bottom-2 left-2 flex flex-wrap items-center gap-1">
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium backdrop-blur-md border ${
                  hasFace
                    ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/40'
                    : 'bg-rose-500/30 text-rose-200 border-rose-400/40'
                }`}
              >
                {hasFace ? '臉部 1:1' : '未見臉部'}
              </span>
              {hasPose && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-medium backdrop-blur-md border bg-sky-500/25 text-sky-200 border-sky-400/40">
                  肩肘 1:1
                </span>
              )}
              {hasHands && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-medium backdrop-blur-md border bg-amber-500/25 text-amber-200 border-amber-400/40">
                  五指 1:1
                </span>
              )}
            </div>
          )}

          {status === 'demo' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-3 text-center bg-gradient-to-br from-slate-900/95 via-red-950/60 to-slate-950/95">
              <Sparkles className="w-6 h-6 text-amber-300 mb-1 animate-bounce" />
              <p className="text-xs font-bold text-amber-200">校園模擬測試模式</p>
              <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
                點選下方快捷面板即可預覽「✌️ 比V、👍 比讚、👌 OK、✊ 握拳、🙌 歡呼」等動作！
              </p>
              <button
                type="button"
                onClick={onStartCamera}
                className="mt-2 px-3 py-1 rounded-full text-[11px] font-semibold bg-red-500/25 hover:bg-red-500/35 text-amber-100 border border-amber-400/40 transition"
              >
                啟動真實攝影機
              </button>
            </div>
          )}

          {status !== 'streaming' && status !== 'demo' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-3 text-center bg-slate-950/90">
              {status === 'loading_model' || status === 'requesting_camera' ? (
                <>
                  <div className="w-7 h-7 rounded-full border-2 border-t-amber-400 border-red-400/30 animate-spin mb-2" />
                  <p className="text-xs text-amber-200 font-medium">
                    {status === 'loading_model'
                      ? '正在載入瀏覽器端 AI 動捕模型...'
                      : '請在瀏覽器彈窗允許攝影機權限...'}
                  </p>
                </>
              ) : status === 'denied' || status === 'no_device' || status === 'error' ? (
                <>
                  <AlertTriangle className="w-6 h-6 text-rose-400 mb-1" />
                  <p className="text-[11px] text-rose-200 leading-snug line-clamp-3 mb-2">
                    {errorMessage || '無法存取攝影機'}
                  </p>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={onStartCamera}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/40"
                    >
                      重試鏡頭
                    </button>
                    <button
                      type="button"
                      onClick={onStartDemo}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-500/25 hover:bg-amber-500/35 text-amber-200 border border-amber-400/40"
                    >
                      模擬模式
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <CameraOff className="w-6 h-6 text-slate-400 mb-1.5" />
                  <p className="text-[11px] text-slate-300 mb-2">開啟鏡頭即可驅動校園 VTuber</p>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={onStartCamera}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-gradient-to-r from-red-600 to-amber-500 text-white shadow hover:opacity-95"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      啟動鏡頭
                    </button>
                    <button
                      type="button"
                      onClick={onStartDemo}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white/10 hover:bg-white/20 text-amber-200 border border-white/15"
                    >
                      模擬測試
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
