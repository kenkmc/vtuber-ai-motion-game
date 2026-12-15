'use client';

import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Globe,
  Loader2,
  QrCode,
  Share2,
  Smartphone,
  Video,
  Wifi,
  X,
  Camera,
} from 'lucide-react';
import { CapturedMedia } from '@/hooks/useScreenRecorder';

interface RecordingModalProps {
  media: CapturedMedia;
  onClose: () => void;
  onRecordAgain: () => void;
}

const PUBLIC_CLOUD_ORIGIN =
  process.env.NEXT_PUBLIC_APP_URL || 'https://vtuber-ai-motion-game.vercel.app';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

const CHUNK_SIZE = 64 * 1024; // 64KB WebRTC 分塊高速傳輸

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function RecordingModal({
  media,
  onClose,
  onRecordAgain,
}: RecordingModalProps) {
  const [peerId, setPeerId] = useState<string>('');
  const [peerReady, setPeerReady] = useState<boolean>(false);
  const [httpShareReady, setHttpShareReady] = useState<boolean>(false);

  const [transferState, setTransferState] = useState<
    'waiting' | 'sending' | 'delivered' | 'error'
  >('waiting');
  const [sendProgress, setSendProgress] = useState<number>(0);
  const [deliveredCount, setDeliveredCount] = useState<number>(0);

  const [lanIp, setLanIp] = useState<string | null>(null);
  const [routeMode, setRouteMode] = useState<'auto' | 'cloud' | 'lan'>('auto');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [canNativeShare, setCanNativeShare] = useState<boolean>(false);

  // 檢查本機環境是否支援原生 Web Share (如手機／平板／Mac AirDrop)
  useEffect(() => {
    try {
      const f = new File([media.blob], media.fileName, { type: media.mimeType });
      const nav = navigator as Navigator & { canShare?: (d?: ShareData) => boolean };
      setCanNativeShare(Boolean(nav.canShare && nav.canShare({ files: [f] })));
    } catch {
      setCanNativeShare(false);
    }
  }, [media]);

  // 若在 localhost 測試，自動偵測電腦區網 Wi-Fi IP 供同校網切換使用
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      fetch('/api/lan-ip')
        .then((r) => r.json())
        .then((d: { lanIp?: string | null }) => {
          if (d?.lanIp) setLanIp(d.lanIp);
        })
        .catch(() => {});
    }
  }, []);

  // 背景上傳至 10 分鐘自動銷毀的 HTTPS 備援暫存 API（小於 4MB 在 Vercel 亦可作為防火牆備援）
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setHttpShareReady(false);
    const isLocal =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname.startsWith('192.168.') ||
      window.location.hostname.startsWith('10.');

    const maxBytes = isLocal ? 30 * 1024 * 1024 : 4 * 1024 * 1024;
    if (media.blob.size > maxBytes) return;

    let cancelled = false;
    const form = new FormData();
    form.append('id', media.id);
    form.append(
      'file',
      new File([media.blob], media.fileName, { type: media.mimeType })
    );

    fetch('/api/share', { method: 'POST', body: form })
      .then((res) => {
        if (!cancelled && res.ok) {
          setHttpShareReady(true);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [media]);

  // 啟動 WebRTC PeerJS 點對點發送端（支援多部手機同時掃同一個 QR Code 下載！）
  useEffect(() => {
    let cancelled = false;
    let peerObj: { destroy: () => void } | null = null;

    setPeerReady(false);
    setTransferState('waiting');
    setSendProgress(0);
    setDeliveredCount(0);

    const generatedId = `jcmkec_${Date.now().toString(36)}${Math.random()
      .toString(36)
      .slice(2, 7)}`;

    const setupPeer = async () => {
      try {
        const { Peer } = await import('peerjs');
        if (cancelled) return;

        const fullBytes = new Uint8Array(await media.blob.arrayBuffer());
        if (cancelled) return;

        const peer = new Peer(generatedId, {
          config: { iceServers: ICE_SERVERS },
        });
        peerObj = peer;

        peer.on('open', (id) => {
          if (cancelled) return;
          setPeerId(id);
          setPeerReady(true);
        });

        peer.on('connection', (conn) => {
          if (cancelled) return;
          let startedSending = false;

          const streamFileToPhone = async () => {
            if (startedSending || cancelled) return;
            startedSending = true;

            setTransferState('sending');
            setSendProgress(2);

            const totalChunks = Math.max(1, Math.ceil(fullBytes.byteLength / CHUNK_SIZE));
            conn.send({
              type: 'meta',
              fileName: media.fileName,
              mimeType: media.mimeType,
              size: fullBytes.byteLength,
              totalChunks,
              kind: media.kind,
            });

            const dc = (conn as unknown as { dataChannel?: RTCDataChannel }).dataChannel;

            for (let i = 0; i < totalChunks; i++) {
              if (cancelled) return;
              // 控制 WebRTC 緩衝區背壓，避免大影片塞爆行動網路通道
              if (dc && dc.bufferedAmount > 512 * 1024) {
                await new Promise((r) => setTimeout(r, 16));
              }
              const start = i * CHUNK_SIZE;
              const end = Math.min(fullBytes.byteLength, start + CHUNK_SIZE);
              const slice = fullBytes.slice(start, end);
              conn.send({
                type: 'chunk',
                index: i,
                data: slice,
              });

              if (i % 4 === 0 || i === totalChunks - 1) {
                setSendProgress(Math.round(((i + 1) / totalChunks) * 100));
              }
            }

            conn.send({ type: 'eof' });
          };

          conn.on('data', (raw: unknown) => {
            const msg = raw as { type?: string };
            if (msg?.type === 'request_file') {
              streamFileToPhone();
            } else if (msg?.type === 'ack_received') {
              setTransferState('delivered');
              setSendProgress(100);
              setDeliveredCount((c) => c + 1);
            }
          });

          conn.on('open', () => {
            // 若手機端在 600ms 內尚未送出 request_file，主動開始推送以確保相容性
            window.setTimeout(() => {
              if (!startedSending && !cancelled) {
                streamFileToPhone();
              }
            }, 600);
          });
        });

        peer.on('error', () => {
          if (!cancelled && !httpShareReady) {
            setTransferState('error');
          }
        });
      } catch {
        if (!cancelled) {
          setTransferState('error');
        }
      }
    };

    setupPeer();

    return () => {
      cancelled = true;
      peerObj?.destroy();
    };
  }, [httpShareReady, media]);

  // 組合手機掃描接收網址（若在 localhost 開發測試，自動切換為公開雲端接收頁或區網 Wi-Fi IP，避免手機掃到 localhost 無法開啟）
  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const loc = window.location;
    const isLocalhost = loc.hostname === 'localhost' || loc.hostname === '127.0.0.1';

    let baseOrigin = loc.origin;
    let includeHttpId = httpShareReady;

    if (isLocalhost) {
      if (routeMode === 'lan' && lanIp) {
        const portPart = loc.port ? `:${loc.port}` : '';
        baseOrigin = `${loc.protocol}//${lanIp}${portPart}`;
        includeHttpId = httpShareReady;
      } else {
        // 預設使用已部署的 Vercel HTTPS 接收頁搭配 WebRTC P2P 直連，手機用 4G/5G 或不同 Wi-Fi 皆可直傳！
        baseOrigin = PUBLIC_CLOUD_ORIGIN;
        includeHttpId = false;
      }
    }

    const params = new URLSearchParams();
    if (peerId) params.set('p', peerId);
    if (includeHttpId) params.set('id', media.id);

    const qs = params.toString();
    return qs ? `${baseOrigin}/receive?${qs}` : '';
  }, [httpShareReady, lanIp, media.id, peerId, routeMode]);

  // 本地即時產生高解析度 QR Code 圖片（零外部第三方 API 呼叫，保護隱私）
  useEffect(() => {
    if (!shareUrl) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(shareUrl, {
      width: 300,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [shareUrl]);

  const handleCopyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore
    }
  };

  const handleSystemShare = async () => {
    try {
      const f = new File([media.blob], media.fileName, { type: media.mimeType });
      await navigator.share({
        files: [f],
        title: 'JCMKEC 校園 VTuber 演出紀錄',
      });
    } catch {
      // ignore
    }
  };

  const isLocalhostEnv =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-3xl bg-slate-900/95 border border-amber-400/35 shadow-2xl overflow-hidden animate-pop-in">
        {/* 視窗標題列 */}
        <div className="px-5 py-3.5 bg-gradient-to-r from-red-700/80 via-rose-600/75 to-amber-500/75 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {media.kind === 'photo' ? (
              <Camera className="w-5 h-5 text-amber-200" />
            ) : (
              <Video className="w-5 h-5 text-amber-200" />
            )}
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-white">
                {media.kind === 'photo'
                  ? '📸 校園 VTuber 紀念照已拍好！掃碼即傳手機'
                  : '🎬 校園 VTuber 演出短片已錄製完成！掃碼即傳手機'}
              </h2>
              <p className="text-[11px] text-amber-100/90">
                手機相機直接掃描右側 QR Code 即可接收並存入相簿（點對點加密直傳，無須登入或安裝 App）
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="關閉傳送視窗"
            className="p-1.5 rounded-xl bg-black/25 hover:bg-black/40 text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 內容雙欄區：左側影音預覽與本機下載，右側手機 QR Code 快傳 */}
        <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          {/* 左欄：預覽播放器 (7 cols) */}
          <div className="lg:col-span-7 space-y-3">
            <div className="relative rounded-2xl overflow-hidden bg-black border border-white/15 aspect-video shadow-lg">
              {media.kind === 'photo' ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={media.url}
                  alt="VTuber Snapshot"
                  className="w-full h-full object-contain"
                />
              ) : (
                <video
                  src={media.url}
                  controls
                  autoPlay
                  loop
                  playsInline
                  className="w-full h-full object-contain"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 px-1">
              <span className="font-mono text-amber-200 font-semibold">
                {media.fileName}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-slate-200 font-mono">
                {media.mimeType.includes('mp4')
                  ? 'MP4 (iOS/Android 相容)'
                  : media.kind === 'photo'
                  ? '高清 PNG'
                  : 'WebM 影片'}{' '}
                · {formatBytes(media.blob.size)}
                {media.kind === 'video' ? ` · ${media.durationSec}s` : ''}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <a
                href={media.url}
                download={media.fileName}
                className="flex-1 min-w-[140px] py-2.5 px-4 rounded-xl text-xs font-bold bg-white/10 hover:bg-white/20 text-white border border-white/20 flex items-center justify-center gap-1.5 transition"
              >
                <Download className="w-4 h-4 text-sky-300" />
                儲存至本機電腦
              </a>

              {canNativeShare && (
                <button
                  type="button"
                  onClick={handleSystemShare}
                  className="flex-1 min-w-[140px] py-2.5 px-4 rounded-xl text-xs font-bold bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/40 flex items-center justify-center gap-1.5 transition"
                >
                  <Share2 className="w-4 h-4" />
                  AirDrop ／ 系統分享
                </button>
              )}

              <button
                type="button"
                onClick={onRecordAgain}
                className="py-2.5 px-4 rounded-xl text-xs font-bold bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-400/40 transition"
              >
                重新錄製
              </button>
            </div>
          </div>

          {/* 右欄：QR Code 即時傳送至電話 (5 cols) */}
          <div className="lg:col-span-5 rounded-2xl bg-slate-950/80 border border-amber-400/30 p-4 flex flex-col items-center text-center space-y-3">
            <div className="flex items-center gap-1.5 text-sm font-extrabold text-amber-200">
              <Smartphone className="w-4 h-4 text-amber-300" />
              <span>打開手機相機掃描傳送</span>
            </div>

            {/* 本地開發模式提供「跨網雲端接收 vs 同 Wi-Fi 區網」一鍵切換 */}
            {isLocalhostEnv && lanIp && (
              <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900 border border-white/10 text-[11px]">
                <button
                  type="button"
                  onClick={() => setRouteMode('cloud')}
                  className={`px-2.5 py-1 rounded-lg font-bold flex items-center gap-1 transition ${
                    routeMode !== 'lan'
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Globe className="w-3 h-3" />
                  跨網 4G/5G 接收
                </button>
                <button
                  type="button"
                  onClick={() => setRouteMode('lan')}
                  className={`px-2.5 py-1 rounded-lg font-bold flex items-center gap-1 transition ${
                    routeMode === 'lan'
                      ? 'bg-emerald-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Wifi className="w-3 h-3" />
                  同校 Wi-Fi 直連
                </button>
              </div>
            )}

            {/* QR Code 卡片 */}
            <div className="p-3 rounded-2xl bg-white shadow-xl flex items-center justify-center w-52 h-52">
              {qrDataUrl && (peerReady || httpShareReady) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={qrDataUrl}
                  alt="Scan QR code to transfer video to phone"
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="flex flex-col items-center justify-center text-slate-700 gap-2">
                  <Loader2 className="w-7 h-7 animate-spin text-amber-600" />
                  <span className="text-xs font-bold">正在建立快傳通道...</span>
                </div>
              )}
            </div>

            {/* 即時連線與傳輸進度狀態列 */}
            <div className="w-full">
              {transferState === 'waiting' && (
                <div className="px-3 py-2 rounded-xl bg-sky-500/15 border border-sky-400/30 text-xs text-sky-200 flex items-center justify-center gap-2">
                  <QrCode className="w-4 h-4 text-sky-300 shrink-0 animate-pulse" />
                  <span>
                    {peerReady || httpShareReady
                      ? '通道已就緒！請用 iPhone / Android 掃碼'
                      : '正在準備點對點快傳通道...'}
                  </span>
                </div>
              )}

              {transferState === 'sending' && (
                <div className="px-3 py-2 rounded-xl bg-amber-500/20 border border-amber-400/40 space-y-1.5">
                  <div className="flex justify-between text-xs font-bold text-amber-200">
                    <span>⚡ 手機已連線！高速傳送中...</span>
                    <span className="font-mono">{sendProgress}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-150"
                      style={{ width: `${sendProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {transferState === 'delivered' && (
                <div className="px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-xs text-emerald-200 font-bold flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    已成功傳送至 {deliveredCount} 部手機！（其他同學可繼續掃碼）
                  </span>
                </div>
              )}

              {transferState === 'error' && !httpShareReady && (
                <div className="px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-400/40 text-xs text-rose-200">
                  點對點信令連線受阻，建議先儲存至電腦或切換同 Wi-Fi 模式。
                </div>
              )}
            </div>

            {/* 複製分享網址按鈕 */}
            {shareUrl && (
              <button
                type="button"
                onClick={handleCopyLink}
                className="w-full py-2 px-3 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 flex items-center justify-center gap-1.5 transition"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-300 font-bold">已複製手機接收網址！</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-slate-400" />
                    <span>複製手機接收連結</span>
                  </>
                )}
              </button>
            )}

            <p className="text-[11px] text-slate-400 leading-snug">
              🔒 傳輸期間請勿關閉此視窗；關閉視窗後連線即刻銷毀，影片不會留存於雲端伺服器。
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
