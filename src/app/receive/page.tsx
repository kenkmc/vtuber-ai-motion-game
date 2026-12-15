'use client';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  CheckCircle2,
  Download,
  GraduationCap,
  Loader2,
  RefreshCw,
  Share2,
  Smartphone,
  Wifi,
  AlertTriangle,
} from 'lucide-react';

interface IncomingMeta {
  fileName: string;
  mimeType: string;
  size: number;
  totalChunks: number;
  kind: 'video' | 'photo';
}

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function ReceiveContent() {
  const searchParams = useSearchParams();
  const hostPeerId = searchParams.get('p')?.trim() || '';
  const shareId = searchParams.get('id')?.trim() || '';
  const apiBase = searchParams.get('api')?.trim() || '';

  const [phase, setPhase] = useState<'connecting' | 'receiving' | 'ready' | 'error'>('connecting');
  const [statusText, setStatusText] = useState<string>('正在連線至 JCMKEC 校園廣播台電腦...');
  const [progress, setProgress] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [receivedFile, setReceivedFile] = useState<File | null>(null);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mediaKind, setMediaKind] = useState<'video' | 'photo'>('video');
  const [canShareFile, setCanShareFile] = useState<boolean>(false);
  const [retrySeed, setRetrySeed] = useState<number>(0);

  const completedRef = useRef<boolean>(false);

  const finalizeMedia = useCallback((blob: Blob, fileName: string, mimeType: string) => {
    if (completedRef.current) return;
    completedRef.current = true;

    const cleanMime =
      mimeType || (fileName.endsWith('.png') ? 'image/png' : 'video/mp4');
    const file = new File([blob], fileName, { type: cleanMime });
    const url = URL.createObjectURL(blob);

    setReceivedFile(file);
    setMediaUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
    setMediaKind(cleanMime.startsWith('image/') ? 'photo' : 'video');
    setProgress(100);
    setPhase('ready');
    setStatusText('接收完成！可立即播放或儲存至手機相簿');

    try {
      const nav = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };
      if (typeof nav.canShare === 'function' && nav.canShare({ files: [file] })) {
        setCanShareFile(true);
      } else {
        setCanShareFile(false);
      }
    } catch {
      setCanShareFile(false);
    }
  }, []);

  useEffect(() => {
    completedRef.current = false;
    setPhase('connecting');
    setProgress(0);
    setErrorMsg(null);

    if (!hostPeerId && !shareId) {
      setPhase('error');
      setErrorMsg('無效的接收連結。請回到電腦端重新掃描畫面上的 QR Code！');
      return;
    }

    let cancelled = false;
    let fallbackTimer: number | null = null;
    let receivedAnyRtcData = false;
    let peerInstance: { destroy: () => void } | null = null;

    const tryHttpFallback = async (isFinalAttempt: boolean) => {
      if (cancelled || completedRef.current || !shareId) {
        if (isFinalAttempt && !completedRef.current && !cancelled) {
          setPhase('error');
          setErrorMsg(
            '無法連線至電腦端。請確認電腦上的「掃碼傳送視窗」仍保持開啟，然後點擊下方重試！'
          );
        }
        return;
      }

      try {
        setStatusText('正在透過高速 HTTPS 備援通道下載影音...');
        const base = apiBase || '';
        const metaRes = await fetch(`${base}/api/share/${encodeURIComponent(shareId)}?meta=1`, {
          cache: 'no-store',
        });
        if (!metaRes.ok) {
          if (isFinalAttempt && !completedRef.current) {
            setPhase('error');
            setErrorMsg(
              '連線逾時或檔案已過期。請確認電腦端的「QR Code 傳送視窗」保持開啟並點選重試！'
            );
          }
          return;
        }
        const metaJson = (await metaRes.json()) as {
          fileName: string;
          mimeType: string;
          size: number;
        };

        const res = await fetch(`${base}/api/share/${encodeURIComponent(shareId)}`, {
          cache: 'no-store',
        });
        if (!res.ok) throw new Error('HTTPS 下載失敗');

        setPhase('receiving');
        const total = metaJson.size || Number(res.headers.get('Content-Length') || 0);

        if (res.body && total > 0) {
          const reader = res.body.getReader();
          const parts: BlobPart[] = [];
          let loaded = 0;
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (cancelled || completedRef.current) return;
            if (value) {
              parts.push(new Uint8Array(value));
              loaded += value.byteLength;
              setProgress(Math.min(99, Math.round((loaded / total) * 100)));
            }
          }
          if (!cancelled && !completedRef.current) {
            const blob = new Blob(parts, { type: metaJson.mimeType });
            finalizeMedia(blob, metaJson.fileName, metaJson.mimeType);
          }
        } else {
          const blob = await res.blob();
          if (!cancelled && !completedRef.current) {
            finalizeMedia(blob, metaJson.fileName, metaJson.mimeType);
          }
        }
      } catch {
        if (isFinalAttempt && !cancelled && !completedRef.current) {
          setPhase('error');
          setErrorMsg(
            '傳送連線中斷。請確認電腦上的「掃碼傳送視窗」未關閉，並點擊重試按鈕。'
          );
        }
      }
    };

    const startP2P = async () => {
      if (!hostPeerId) {
        await tryHttpFallback(true);
        return;
      }

      // 若 5 秒內 WebRTC 被校園防火牆阻擋尚未收到封包，自動同時啟動 HTTPS 備援下載
      if (shareId) {
        fallbackTimer = window.setTimeout(() => {
          if (!receivedAnyRtcData && !completedRef.current && !cancelled) {
            tryHttpFallback(false);
          }
        }, 5000);
      } else {
        fallbackTimer = window.setTimeout(() => {
          if (!receivedAnyRtcData && !completedRef.current && !cancelled) {
            setPhase('error');
            setErrorMsg(
              '點對點連線逾時。請確認電腦上的「QR Code 視窗」仍保持開啟，並點擊下方「重新連線」！'
            );
          }
        }, 16000);
      }

      try {
        const { Peer } = await import('peerjs');
        if (cancelled) return;

        const peer = new Peer({
          config: { iceServers: ICE_SERVERS },
        });
        peerInstance = peer;

        peer.on('open', () => {
          if (cancelled || completedRef.current) return;
          setStatusText('已找到廣播台電腦，正在建立加密直連通道...');

          const conn = peer.connect(hostPeerId, { reliable: true });
          let meta: IncomingMeta | null = null;
          let chunks: Uint8Array[] = [];
          let receivedChunks = 0;
          let receivedBytes = 0;

          conn.on('data', (raw: unknown) => {
            if (cancelled || completedRef.current) return;
            receivedAnyRtcData = true;

            const msg = raw as {
              type?: string;
              fileName?: string;
              mimeType?: string;
              size?: number;
              totalChunks?: number;
              kind?: 'video' | 'photo';
              index?: number;
              data?: ArrayBuffer | Uint8Array;
            };

            if (msg?.type === 'meta') {
              meta = {
                fileName: msg.fileName || 'JCMKEC-VTuber.mp4',
                mimeType: msg.mimeType || 'video/mp4',
                size: msg.size || 0,
                totalChunks: Math.max(1, msg.totalChunks || 1),
                kind: msg.kind || 'video',
              };
              chunks = new Array(meta.totalChunks);
              receivedChunks = 0;
              receivedBytes = 0;
              setPhase('receiving');
              setStatusText(`正在高速接收 ${meta.fileName} (${formatBytes(meta.size)})...`);
            } else if (msg?.type === 'chunk' && meta && msg.data !== undefined) {
              const idx = msg.index ?? receivedChunks;
              const arr =
                msg.data instanceof Uint8Array
                  ? msg.data
                  : new Uint8Array(msg.data as ArrayBuffer);
              if (!chunks[idx]) {
                chunks[idx] = arr;
                receivedChunks++;
                receivedBytes += arr.byteLength;
              }
              const pct =
                meta.size > 0
                  ? Math.min(99, Math.round((receivedBytes / meta.size) * 100))
                  : Math.min(99, Math.round((receivedChunks / meta.totalChunks) * 100));
              setProgress(pct);
            } else if (msg?.type === 'eof' && meta) {
              const orderedParts: BlobPart[] = [];
              for (let i = 0; i < chunks.length; i++) {
                if (chunks[i]) {
                  orderedParts.push(new Uint8Array(chunks[i]));
                }
              }
              const blob = new Blob(orderedParts, { type: meta.mimeType });
              conn.send({ type: 'ack_received' });
              finalizeMedia(blob, meta.fileName, meta.mimeType);
            }
          });

          conn.on('open', () => {
            if (cancelled || completedRef.current) return;
            setStatusText('直連成功！正在請求電腦傳送錄影檔案...');
            conn.send({ type: 'request_file' });
          });

          conn.on('error', () => {
            if (!completedRef.current) {
              tryHttpFallback(true);
            }
          });
        });

        peer.on('error', () => {
          if (!completedRef.current) {
            tryHttpFallback(true);
          }
        });
      } catch {
        await tryHttpFallback(true);
      }
    };

    startP2P();

    return () => {
      cancelled = true;
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      peerInstance?.destroy();
    };
  }, [apiBase, finalizeMedia, hostPeerId, retrySeed, shareId]);

  useEffect(() => {
    return () => {
      if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    };
  }, [mediaUrl]);

  const handleNativeShare = async () => {
    if (!receivedFile) return;
    try {
      await navigator.share({
        files: [receivedFile],
        title: 'JCMKEC 校園 VTuber 互動演出紀錄',
        text: '看看我在 JCMKEC 校園 VTuber 互動廣播台的 AI 動態捕捉演出！✨',
      });
    } catch {
      // 使用者關閉分享選單不視為錯誤
    }
  };

  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 text-white flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-slate-900/90 backdrop-blur-xl border border-amber-400/30 shadow-2xl overflow-hidden">
        {/* 頂部校園品牌標頭 */}
        <div className="px-5 py-4 bg-gradient-to-r from-red-700/80 via-rose-600/75 to-amber-500/75 flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center shrink-0">
            <GraduationCap className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-base font-extrabold tracking-wide text-white">
              JCMKEC 校園 VTuber 影音快傳
            </h1>
            <p className="text-xs text-amber-100/90 flex items-center gap-1">
              <Smartphone className="w-3.5 h-3.5" />
              點對點加密直傳 · 免安裝 App 直接存入手機
            </p>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {(phase === 'connecting' || phase === 'receiving') && (
            <div className="py-8 flex flex-col items-center text-center space-y-4">
              <div className="relative">
                <div className="w-16 h-16 rounded-full bg-amber-500/15 border border-amber-400/40 flex items-center justify-center">
                  <Loader2 className="w-8 h-8 text-amber-300 animate-spin" />
                </div>
                <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-emerald-500 flex items-center justify-center shadow">
                  <Wifi className="w-3.5 h-3.5 text-slate-950" />
                </span>
              </div>

              <div className="space-y-1">
                <p className="text-sm font-bold text-amber-200">{statusText}</p>
                <p className="text-xs text-slate-400">
                  請保持電腦螢幕上的 QR Code 視窗開啟，幾秒內即可傳輸完成
                </p>
              </div>

              <div className="w-full space-y-1.5 pt-2">
                <div className="flex justify-between text-xs font-mono text-amber-300">
                  <span>{phase === 'connecting' ? '連線握手中...' : '高速接收中'}</span>
                  <span>{progress}%</span>
                </div>
                <div className="w-full h-3 rounded-full bg-slate-800 overflow-hidden border border-white/10">
                  <div
                    className="h-full bg-gradient-to-r from-red-500 via-amber-400 to-emerald-400 transition-all duration-200"
                    style={{ width: `${Math.max(8, progress)}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {phase === 'error' && (
            <div className="py-6 flex flex-col items-center text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-rose-500/20 border border-rose-400/40 flex items-center justify-center">
                <AlertTriangle className="w-7 h-7 text-rose-400" />
              </div>
              <p className="text-sm font-semibold text-rose-200 leading-relaxed">{errorMsg}</p>
              <button
                type="button"
                onClick={() => setRetrySeed((s) => s + 1)}
                className="flex items-center gap-2 px-5 py-2.5 rounded-2xl text-sm font-bold bg-gradient-to-r from-amber-500 to-red-500 text-white shadow-lg active:scale-95 transition"
              >
                <RefreshCw className="w-4 h-4" />
                重新連線接收
              </button>
            </div>
          )}

          {phase === 'ready' && mediaUrl && receivedFile && (
            <div className="space-y-4">
              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-xs text-emerald-200">
                <span className="flex items-center gap-1.5 font-bold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  已成功接收至您的手機！
                </span>
                <span className="font-mono text-emerald-300">
                  {formatBytes(receivedFile.size)}
                </span>
              </div>

              {/* 手機端即時預覽播放器 */}
              <div className="rounded-2xl overflow-hidden bg-black border border-white/15 shadow-inner">
                {mediaKind === 'photo' ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={mediaUrl}
                    alt="JCMKEC VTuber Snapshot"
                    className="w-full h-auto object-contain"
                  />
                ) : (
                  <video
                    src={mediaUrl}
                    controls
                    playsInline
                    autoPlay
                    className="w-full h-auto max-h-[52vh] bg-black"
                  />
                )}
              </div>

              {/* 儲存與分享按鈕區 */}
              <div className="space-y-2.5">
                {canShareFile && (
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="w-full py-3.5 px-4 rounded-2xl font-extrabold text-sm bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-300 text-slate-950 shadow-lg shadow-amber-500/25 flex items-center justify-center gap-2 active:scale-98 transition"
                  >
                    <Share2 className="w-4 h-4" />
                    存入手機相簿 ／ 分享 (AirDrop · WhatsApp · IG)
                  </button>
                )}

                <a
                  href={mediaUrl}
                  download={receivedFile.name}
                  className={`w-full py-3 px-4 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 border transition ${
                    canShareFile
                      ? 'bg-white/10 hover:bg-white/15 text-white border-white/20'
                      : 'bg-gradient-to-r from-red-600 to-amber-500 text-white border-amber-300/40 shadow-lg'
                  }`}
                >
                  <Download className="w-4 h-4" />
                  直接下載檔案 ({receivedFile.name})
                </a>

                <p className="text-[11px] text-slate-400 text-center leading-relaxed">
                  {canShareFile
                    ? '💡 iPhone / iPad 點擊黃色按鈕後選擇「儲存影片 / 儲存影像」，即可直接存入系統「相片」App！'
                    : '💡 點擊下載按鈕即可將檔案儲存至手機「下載項目」或長按畫面直接儲存。'}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

export default function ReceivePage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
          <div className="flex items-center gap-2 text-amber-200 text-sm font-bold">
            <Loader2 className="w-5 h-5 animate-spin" />
            正在準備手機接收頁面...
          </div>
        </main>
      }
    >
      <ReceiveContent />
    </Suspense>
  );
}
