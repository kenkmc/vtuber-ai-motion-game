'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type CaptureSource = 'stage' | 'screen';

export interface CapturedMedia {
  id: string;
  kind: 'video' | 'photo';
  blob: Blob;
  url: string;
  fileName: string;
  mimeType: string;
  durationSec: number;
  createdAt: number;
}

interface OverlayInfo {
  avatarName: string;
  score: number;
  combo: number;
  cheerStars: number;
  mode: 'freecam' | 'game';
}

const MAX_RECORD_DURATION_SEC = 60;

function pickSupportedVideoMime(): { mimeType: string; ext: 'mp4' | 'webm' } {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: '', ext: 'mp4' };
  }
  const candidates: { mime: string; ext: 'mp4' | 'webm' }[] = [
    { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mime: 'video/mp4;codecs=avc1', ext: 'mp4' },
    { mime: 'video/mp4', ext: 'mp4' },
    { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mime)) {
      return { mimeType: c.mime, ext: c.ext };
    }
  }
  return { mimeType: '', ext: 'webm' };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function renderStageCompositeFrame(
  ctx: CanvasRenderingContext2D,
  sourceCanvas: HTMLCanvasElement,
  width: number,
  height: number,
  overlay: OverlayInfo,
  isPhoto: boolean
) {
  // 1. 底色漸層（確保半透明舞台背景也不會變黑底）
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#1e1b4b');
  bg.addColorStop(0.5, '#1f2937');
  bg.addColorStop(1, '#0f172a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // 2. 等比例滿版繪製 Three.js 3D 舞台 (object-fit: cover)
  const sw = Math.max(1, sourceCanvas.width);
  const sh = Math.max(1, sourceCanvas.height);
  const scale = Math.max(width / sw, height / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  const dx = (width - dw) * 0.5;
  const dy = (height - dh) * 0.5;
  ctx.drawImage(sourceCanvas, dx, dy, dw, dh);

  // 3. 左上角校園電視台品牌浮水印膠囊
  ctx.save();
  drawRoundedRect(ctx, 24, 22, 410, 52, 16);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
  ctx.stroke();

  // 紅色錄影／紀念圓點
  ctx.beginPath();
  ctx.arc(48, 48, 7, 0, Math.PI * 2);
  ctx.fillStyle = isPhoto ? '#fbbf24' : '#ef4444';
  ctx.fill();

  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 20px "Segoe UI", "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('JCMKEC 校園 VTuber 互動廣播台', 66, 41);

  ctx.fillStyle = '#bae6fd';
  ctx.font = '13px "Segoe UI", "Microsoft JhengHei", sans-serif';
  ctx.fillText(`演出角色：${overlay.avatarName} · AI 1:1 動態捕捉`, 66, 61);

  // 4. 右上角成績徽章（挑戰模式或已有分數時顯示）
  if (overlay.mode === 'game' || overlay.score > 0) {
    const scoreText = `🏆 ${overlay.score.toLocaleString()} 分   🔥 ${overlay.combo}x 連擊   ⭐ ${overlay.cheerStars}`;
    ctx.font = 'bold 18px "Segoe UI", "Microsoft JhengHei", sans-serif';
    const textW = ctx.measureText(scoreText).width;
    const boxW = textW + 36;
    drawRoundedRect(ctx, width - boxW - 24, 22, boxW, 44, 14);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
    ctx.stroke();

    ctx.fillStyle = '#fde68a';
    ctx.textAlign = 'right';
    ctx.fillText(scoreText, width - 42, 45);
  }

  // 5. 右下角日期時間紀念章
  const nowStr = new Date().toLocaleString('zh-HK', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  ctx.font = 'bold 14px "Segoe UI", "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
  ctx.shadowBlur = 6;
  ctx.fillText(`🏫 JCMKEC CAMPUS LIVE · ${nowStr}`, width - 26, height - 22);
  ctx.restore();
}

export function useScreenRecorder(overlayInfo: OverlayInfo) {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [captureSource, setCaptureSource] = useState<CaptureSource>('stage');
  const [includeMic, setIncludeMic] = useState<boolean>(false);
  const [capturedMedia, setCapturedMedia] = useState<CapturedMedia | null>(null);
  const [isShareModalOpen, setIsShareModalOpen] = useState<boolean>(false);
  const [recorderError, setRecorderError] = useState<string | null>(null);

  const overlayRef = useRef(overlayInfo);
  useEffect(() => {
    overlayRef.current = overlayInfo;
  }, [overlayInfo]);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const activeStreamsRef = useRef<MediaStream[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const drawTimerRef = useRef<number | null>(null);
  const secTimerRef = useRef<number | null>(null);
  const recordStartTimeRef = useRef<number>(0);

  const cleanupRecordingResources = useCallback(() => {
    if (drawTimerRef.current !== null) {
      window.clearInterval(drawTimerRef.current);
      drawTimerRef.current = null;
    }
    if (secTimerRef.current !== null) {
      window.clearInterval(secTimerRef.current);
      secTimerRef.current = null;
    }
    activeStreamsRef.current.forEach((s) => {
      s.getTracks().forEach((t) => t.stop());
    });
    activeStreamsRef.current = [];
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  const replaceCapturedMedia = useCallback((next: CapturedMedia) => {
    setCapturedMedia((prev) => {
      if (prev?.url) {
        URL.revokeObjectURL(prev.url);
      }
      return next;
    });
    setIsShareModalOpen(true);
  }, []);

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      cleanupRecordingResources();
      setIsRecording(false);
    }
  }, [cleanupRecordingResources]);

  const startRecording = useCallback(
    async (overrideSource?: CaptureSource) => {
      setRecorderError(null);
      const source = overrideSource ?? captureSource;

      if (typeof MediaRecorder === 'undefined') {
        setRecorderError('目前瀏覽器不支援 MediaRecorder 錄影功能，請使用 Chrome / Edge / Safari。');
        return;
      }

      try {
        cleanupRecordingResources();
        chunksRef.current = [];

        let finalStream: MediaStream;

        if (source === 'stage') {
          const stageCanvas = document.querySelector(
            'canvas[data-vtuber-canvas="true"]'
          ) as HTMLCanvasElement | null;
          if (!stageCanvas) {
            setRecorderError('找不到 3D 舞台畫布，請稍候再試。');
            return;
          }

          const compCanvas = document.createElement('canvas');
          compCanvas.width = 1280;
          compCanvas.height = 720;
          const ctx = compCanvas.getContext('2d');
          if (!ctx) {
            setRecorderError('無法建立錄影合成畫布。');
            return;
          }

          // 先立即繪製首幀，再以 30 FPS 持續更新合成畫面
          renderStageCompositeFrame(ctx, stageCanvas, 1280, 720, overlayRef.current, false);
          drawTimerRef.current = window.setInterval(() => {
            renderStageCompositeFrame(ctx, stageCanvas, 1280, 720, overlayRef.current, false);
          }, 1000 / 30);

          const canvasStream = compCanvas.captureStream(30);
          activeStreamsRef.current.push(canvasStream);

          const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

          if (includeMic && navigator.mediaDevices?.getUserMedia) {
            try {
              const micStream = await navigator.mediaDevices.getUserMedia({
                audio: true,
                video: false,
              });
              activeStreamsRef.current.push(micStream);
              tracks.push(...micStream.getAudioTracks());
            } catch {
              // 若未授權麥克風則自動降級為純畫面錄製，不中斷錄影體驗
            }
          }

          finalStream = new MediaStream(tracks);
        } else {
          // 全螢幕／瀏覽器分頁錄製 (getDisplayMedia)
          if (!navigator.mediaDevices?.getDisplayMedia) {
            setRecorderError('此裝置瀏覽器不支援全螢幕擷取，已建議改用「舞台直錄」模式！');
            return;
          }

          const displayStream = await navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: 30 },
            audio: true,
          });
          activeStreamsRef.current.push(displayStream);

          const videoTrack = displayStream.getVideoTracks()[0];
          if (videoTrack) {
            videoTrack.onended = () => {
              stopRecording();
            };
          }

          if (includeMic && navigator.mediaDevices?.getUserMedia) {
            try {
              const micStream = await navigator.mediaDevices.getUserMedia({
                audio: true,
                video: false,
              });
              activeStreamsRef.current.push(micStream);

              if (displayStream.getAudioTracks().length > 0) {
                const audioCtx = new AudioContext();
                audioCtxRef.current = audioCtx;
                const dest = audioCtx.createMediaStreamDestination();
                audioCtx.createMediaStreamSource(displayStream).connect(dest);
                audioCtx.createMediaStreamSource(micStream).connect(dest);
                finalStream = new MediaStream([
                  ...displayStream.getVideoTracks(),
                  ...dest.stream.getAudioTracks(),
                ]);
              } else {
                finalStream = new MediaStream([
                  ...displayStream.getVideoTracks(),
                  ...micStream.getAudioTracks(),
                ]);
              }
            } catch {
              finalStream = displayStream;
            }
          } else {
            finalStream = displayStream;
          }
        }

        const { mimeType, ext } = pickSupportedVideoMime();
        const options: MediaRecorderOptions = mimeType
          ? { mimeType, videoBitsPerSecond: 2_400_000 }
          : { videoBitsPerSecond: 2_400_000 };

        const recorder = new MediaRecorder(finalStream, options);
        mediaRecorderRef.current = recorder;
        recordStartTimeRef.current = Date.now();
        setRecordingSec(0);

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = () => {
          const durationSec = Math.max(
            1,
            Math.round((Date.now() - recordStartTimeRef.current) / 1000)
          );
          const actualMime =
            recorder.mimeType || mimeType || (ext === 'mp4' ? 'video/mp4' : 'video/webm');
          const finalExt = actualMime.includes('mp4') ? 'mp4' : 'webm';
          const blob = new Blob(chunksRef.current, { type: actualMime });
          chunksRef.current = [];

          cleanupRecordingResources();
          setIsRecording(false);

          if (blob.size > 0) {
            const id = `vid_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
            const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
            replaceCapturedMedia({
              id,
              kind: 'video',
              blob,
              url: URL.createObjectURL(blob),
              fileName: `JCMKEC-VTuber-${stamp}.${finalExt}`,
              mimeType: actualMime,
              durationSec,
              createdAt: Date.now(),
            });
          }
        };

        recorder.start(250);
        setIsRecording(true);

        secTimerRef.current = window.setInterval(() => {
          const elapsed = Math.floor((Date.now() - recordStartTimeRef.current) / 1000);
          setRecordingSec(elapsed);
          if (elapsed >= MAX_RECORD_DURATION_SEC) {
            stopRecording();
          }
        }, 500);
      } catch (err: unknown) {
        cleanupRecordingResources();
        setIsRecording(false);
        const domErr = err as { name?: string; message?: string };
        if (domErr?.name === 'NotAllowedError') {
          setRecorderError('已取消螢幕分享授權；若不想跳出權限視窗，可使用預設「舞台直錄」一鍵錄影！');
        } else {
          setRecorderError(`啟動錄製失敗：${domErr?.message || '未知錯誤'}`);
        }
      }
    },
    [captureSource, cleanupRecordingResources, includeMic, replaceCapturedMedia, stopRecording]
  );

  const takeSnapshot = useCallback(() => {
    setRecorderError(null);
    const stageCanvas = document.querySelector(
      'canvas[data-vtuber-canvas="true"]'
    ) as HTMLCanvasElement | null;
    if (!stageCanvas) {
      setRecorderError('找不到 3D 舞台畫布，請稍候再試。');
      return;
    }

    const compCanvas = document.createElement('canvas');
    compCanvas.width = 1280;
    compCanvas.height = 720;
    const ctx = compCanvas.getContext('2d');
    if (!ctx) return;

    renderStageCompositeFrame(ctx, stageCanvas, 1280, 720, overlayRef.current, true);
    compCanvas.toBlob((blob) => {
      if (!blob) return;
      const id = `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
      replaceCapturedMedia({
        id,
        kind: 'photo',
        blob,
        url: URL.createObjectURL(blob),
        fileName: `JCMKEC-VTuber-Photo-${stamp}.png`,
        mimeType: 'image/png',
        durationSec: 0,
        createdAt: Date.now(),
      });
    }, 'image/png');
  }, [replaceCapturedMedia]);

  useEffect(() => {
    return () => {
      cleanupRecordingResources();
    };
  }, [cleanupRecordingResources]);

  return {
    isRecording,
    recordingSec,
    captureSource,
    setCaptureSource,
    includeMic,
    setIncludeMic,
    capturedMedia,
    isShareModalOpen,
    setIsShareModalOpen,
    recorderError,
    clearRecorderError: () => setRecorderError(null),
    startRecording,
    stopRecording,
    takeSnapshot,
  };
}
