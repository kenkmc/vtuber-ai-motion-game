'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Camera as CameraPhotoIcon,
  CircleDot,
  GraduationCap,
  Mic,
  MicOff,
  Smartphone,
  Square,
  Trophy,
  UploadCloud,
} from 'lucide-react';
import { AppMode, CampusSceneId } from '@/types/tracking';
import { useMotionTracking } from '@/hooks/useMotionTracking';
import { useGameEngine } from '@/hooks/useGameEngine';
import { CaptureSource, useScreenRecorder } from '@/hooks/useScreenRecorder';
import { soundFX } from '@/lib/soundEffects';
import VTuberCanvas from '@/components/stage/VTuberCanvas';
import CameraPreview from '@/components/camera/CameraPreview';
import ChallengeBanner from '@/components/hud/ChallengeBanner';
import LiveChatPanel from '@/components/hud/LiveChatPanel';
import ControlBar from '@/components/hud/ControlBar';
import ResultModal from '@/components/hud/ResultModal';
import RecordingModal from '@/components/hud/RecordingModal';

export interface PresetAvatarOption {
  id: string;
  label: string;
  url: string | null;
}

export const PRESET_AVATARS: PresetAvatarOption[] = [
  {
    id: 'jcmkec-girl',
    label: '🏃‍♀️ JCMKEC 女同學 (運動服)',
    url: '/models/jcmkec-girl.vrm',
  },
  {
    id: 'jcmkec-boy',
    label: '🏃‍♂️ JCMKEC 男同學 (運動服)',
    url: '/models/jcmkec-boy.vrm',
  },
  {
    id: 'vroid-luna',
    label: '🌟 才藝晚會造型 (天音露娜)',
    url: '/models/vroid-amane-luna.vrm',
  },
  {
    id: 'starlight-aria',
    label: '💜 音樂社造型 (星宮亞莉亞)',
    url: '/models/starlight-aria.vrm',
  },
  {
    id: 'procedural-iris',
    label: '🎀 輕量 3D 小助手',
    url: null,
  },
];

const BUILTIN_VRM_URL = PRESET_AVATARS[0].url!;
const DEFAULT_AVATAR_NAME = 'JCMKEC 女同學 (運動服)';

export default function VTuberGameApp() {
  const [mode, setMode] = useState<AppMode>('game');
  const [sceneId, setSceneId] = useState<CampusSceneId>('classroom');
  const [mirror, setMirror] = useState<boolean>(true);
  const [sensitivity, setSensitivity] = useState<number>(1.0);
  const [showSkeleton, setShowSkeleton] = useState<boolean>(true);
  const [showFps, setShowFps] = useState<boolean>(true);
  const [muted, setMuted] = useState<boolean>(false);

  const [vrmUrl, setVrmUrl] = useState<string | null>(
    process.env.NEXT_PUBLIC_DEFAULT_VRM_URL || BUILTIN_VRM_URL
  );
  const [isCustomUserVrm, setIsCustomUserVrm] = useState<boolean>(false);
  const [avatarName, setAvatarName] = useState<string>(DEFAULT_AVATAR_NAME);
  const [vrmNotice, setVrmNotice] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);

  const {
    videoRef,
    trackingRef,
    status,
    errorMessage,
    fps,
    hasFace,
    hasPose,
    hasHands,
    gestureBadge,
    demoPose,
    setDemoPose,
    startCamera,
    stopCamera,
    startDemoMode,
  } = useMotionTracking({ mirror, sensitivity });

  const {
    gamePhase,
    currentChallenge,
    roundTimeLeft,
    taskTimeLeft,
    matchRatio,
    holdProgress,
    burstSeed,
    feedback,
    activeCheerCard,
    messages,
    stats,
    startGame,
    skipChallenge,
    sendUserChat,
  } = useGameEngine({ mode, trackingRef, sensitivity });

  const {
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
    clearRecorderError,
    startRecording,
    stopRecording,
    takeSnapshot,
  } = useScreenRecorder({
    avatarName,
    score: stats.score,
    combo: stats.combo,
    cheerStars: stats.cheerStarsTotal,
    mode,
  });

  const formatRecordTimer = (sec: number) => {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  useEffect(() => {
    if (!recorderError) return;
    const timer = window.setTimeout(() => clearRecorderError(), 5000);
    return () => window.clearTimeout(timer);
  }, [recorderError, clearRecorderError]);

  useEffect(() => {
    startDemoMode();
  }, [startDemoMode]);

  useEffect(() => {
    return () => {
      if (vrmUrl && vrmUrl.startsWith('blob:')) {
        URL.revokeObjectURL(vrmUrl);
      }
    };
  }, [vrmUrl]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundFX.muted = next;
      return next;
    });
  }, []);

  const handleUploadVrm = useCallback((file: File) => {
    if (!file.name.toLowerCase().endsWith('.vrm')) {
      setVrmNotice('請選擇副檔名為 .vrm 的 3D 角色模型檔案！');
      return;
    }
    setVrmUrl((prev) => {
      if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    setIsCustomUserVrm(true);
    setAvatarName(file.name.replace(/\.vrm$/i, ''));
    setVrmNotice(`正在載入自訂 VRM 模型：${file.name}...`);
  }, []);

  const handleSelectPresetAvatar = useCallback((presetId: string) => {
    const found = PRESET_AVATARS.find((p) => p.id === presetId) ?? PRESET_AVATARS[0];
    setVrmUrl((prev) => {
      if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
      return found.url;
    });
    setIsCustomUserVrm(false);
    setAvatarName(found.label);
    setVrmNotice(`正在切換角色：${found.label}`);
  }, []);

  const handleResetAvatar = useCallback(() => {
    handleSelectPresetAvatar(PRESET_AVATARS[0].id);
  }, [handleSelectPresetAvatar]);

  const handleVrmLoaded = useCallback((loadedName: string) => {
    setAvatarName(loadedName);
    setVrmNotice(`✅ 已載入角色：${loadedName}`);
  }, []);

  const handleVrmError = useCallback((msg: string) => {
    setIsCustomUserVrm(false);
    setVrmUrl((prev) => (prev && prev !== BUILTIN_VRM_URL ? BUILTIN_VRM_URL : null));
    setAvatarName(DEFAULT_AVATAR_NAME);
    setVrmNotice(`⚠️ ${msg}`);
  }, []);

  useEffect(() => {
    if (!vrmNotice) return;
    const timer = window.setTimeout(() => setVrmNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [vrmNotice]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(true);
  };
  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
  };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleUploadVrm(file);
    }
  };

  return (
    <main
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="min-h-screen lg:h-screen flex flex-col p-2.5 sm:p-4 gap-3 overflow-x-hidden lg:overflow-hidden relative"
    >
      {isDraggingFile && (
        <div className="fixed inset-0 z-50 bg-red-950/80 backdrop-blur-md border-4 border-dashed border-amber-400 flex flex-col items-center justify-center gap-3 pointer-events-none">
          <UploadCloud className="w-16 h-16 text-amber-300 animate-bounce" />
          <p className="text-2xl font-extrabold text-white">放開滑鼠以載入自訂 .VRM 校園角色！</p>
        </div>
      )}

      {/* 頂部校園電視台品牌列 */}
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 rounded-2xl bg-slate-950/80 backdrop-blur-xl border border-white/15 shadow-lg shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-red-600 via-rose-500 to-amber-400 flex items-center justify-center shadow shadow-red-600/40">
            <GraduationCap className="w-4 h-4 text-white" />
          </div>
          <div>
            <h1 className="text-sm sm:text-base font-extrabold tracking-wide bg-gradient-to-r from-amber-200 via-white to-sky-200 bg-clip-text text-transparent">
              JCMKEC 校園 VTuber 互動廣播台
            </h1>
            <p className="text-[11px] text-slate-300 hidden sm:block">
              1:1 真實全身與五指即時動捕（五官視線 · 肩肘手腕 3D · 單指獨立彎曲與翻掌全同步）
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {recorderError && (
            <span className="px-3 py-1 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-200 font-medium animate-pop-in">
              {recorderError}
            </span>
          )}
          {vrmNotice && (
            <span className="px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 font-medium animate-pop-in">
              {vrmNotice}
            </span>
          )}

          {/* 錄製屏幕與即時傳送至電話控制列 */}
          <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-slate-900/95 border border-white/15">
            <select
              aria-label="選擇錄製範圍"
              disabled={isRecording}
              value={captureSource}
              onChange={(e) => setCaptureSource(e.target.value as CaptureSource)}
              className="px-2 py-1 rounded-xl text-[11px] font-bold bg-slate-800 text-slate-200 border border-white/10 focus:outline-none disabled:opacity-50 cursor-pointer"
              title="舞台直錄：免彈窗一鍵錄製 3D 角色與浮水印；全螢幕：錄製完整網頁或桌面"
            >
              <option value="stage">🎬 舞台直錄</option>
              <option value="screen">🖥️ 全螢幕錄製</option>
            </select>

            <button
              type="button"
              disabled={isRecording}
              onClick={() => setIncludeMic((m) => !m)}
              title={includeMic ? '已開啟麥克風收音' : '點擊開啟麥克風同步收音'}
              className={`px-2 py-1 rounded-xl text-[11px] font-bold border flex items-center gap-1 transition disabled:opacity-50 ${
                includeMic
                  ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                  : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
              }`}
            >
              {includeMic ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
              <span className="hidden md:inline">收音</span>
            </button>

            {isRecording ? (
              <button
                type="button"
                onClick={stopRecording}
                className="px-3 py-1 rounded-xl text-xs font-extrabold bg-gradient-to-r from-red-600 to-rose-500 text-white shadow shadow-red-500/40 flex items-center gap-1.5 animate-pulse"
              >
                <Square className="w-3.5 h-3.5 fill-white" />
                <span>停止 {formatRecordTimer(recordingSec)}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => startRecording()}
                className="px-3 py-1 rounded-xl text-xs font-extrabold bg-gradient-to-r from-red-600 via-rose-500 to-amber-500 hover:opacity-95 text-white shadow flex items-center gap-1.5 transition"
              >
                <CircleDot className="w-3.5 h-3.5" />
                <span>錄製屏幕</span>
              </button>
            )}

            <button
              type="button"
              disabled={isRecording}
              onClick={takeSnapshot}
              title="拍攝高清紀念照並掃碼傳至電話"
              className="px-2.5 py-1 rounded-xl text-xs font-bold bg-white/10 hover:bg-white/20 text-amber-200 border border-white/15 flex items-center gap-1 transition disabled:opacity-40"
            >
              <CameraPhotoIcon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">拍照</span>
            </button>

            {capturedMedia && !isRecording && (
              <button
                type="button"
                onClick={() => setIsShareModalOpen(true)}
                className="px-2.5 py-1 rounded-xl text-xs font-extrabold bg-amber-400 hover:bg-amber-300 text-slate-950 shadow flex items-center gap-1 transition"
                title="開啟 QR Code 將最新錄影／紀念照即時傳送至手機"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>傳至電話</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-200 font-semibold">
            <Trophy className="w-3.5 h-3.5 text-amber-300" />
            <span>校內最高分：{stats.highScore.toLocaleString()}</span>
          </div>
        </div>
      </header>

      {/* 主舞台 + 右側師生互動留言板 */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3">
        <section className="relative flex-1 min-h-[460px] lg:min-h-0 rounded-3xl bg-gradient-to-b from-slate-900/80 via-slate-900/85 to-slate-950/95 border border-white/15 shadow-2xl overflow-hidden flex flex-col justify-between">
          <div className="absolute inset-0">
            <VTuberCanvas
              trackingRef={trackingRef}
              vrmUrl={vrmUrl}
              sceneId={sceneId}
              combo={stats.combo}
              hype={stats.hype}
              burstSeed={burstSeed}
              onVrmLoaded={handleVrmLoaded}
              onVrmError={handleVrmError}
            />
          </div>

          <div className="relative z-10 p-3 sm:p-4 flex flex-col sm:flex-row items-start justify-between gap-3 pointer-events-none">
            <div className="pointer-events-auto">
              <CameraPreview
                videoRef={videoRef}
                trackingRef={trackingRef}
                status={status}
                errorMessage={errorMessage}
                mirror={mirror}
                showSkeleton={showSkeleton}
                showFps={showFps}
                fps={fps}
                hasFace={hasFace}
                hasPose={hasPose}
                hasHands={hasHands}
                gestureBadge={gestureBadge}
                onStartCamera={startCamera}
                onStartDemo={startDemoMode}
                onToggleSkeleton={() => setShowSkeleton((s) => !s)}
              />
            </div>

            {mode === 'game' ? (
              <div className="flex-1 w-full pointer-events-auto">
                <ChallengeBanner
                  gamePhase={gamePhase}
                  challenge={currentChallenge}
                  roundTimeLeft={roundTimeLeft}
                  taskTimeLeft={taskTimeLeft}
                  matchRatio={matchRatio}
                  holdProgress={holdProgress}
                  stats={stats}
                  feedback={feedback}
                  onStartGame={startGame}
                  onSkip={skipChallenge}
                />
              </div>
            ) : (
              <div className="pointer-events-auto ml-auto px-3.5 py-2 rounded-2xl bg-slate-950/80 backdrop-blur-md border border-amber-400/35 text-xs text-amber-200 shadow-lg">
                <span className="font-bold">🏫 1:1 自由全身動捕模式</span>
                <span className="text-slate-300 ml-2">
                  開啟鏡頭後角色會完全跟隨您的肩肘、手腕翻轉與每根手指彎曲同步動作（非預設罐頭姿勢）
                </span>
              </div>
            )}
          </div>

          {isRecording && (
            <div className="absolute top-3 right-3 z-20 px-3 py-1 rounded-full bg-red-600/90 backdrop-blur-md border border-red-300/50 text-xs font-extrabold text-white shadow-lg flex items-center gap-2 pointer-events-none">
              <span className="w-2.5 h-2.5 rounded-full bg-white animate-ping" />
              <span>REC {formatRecordTimer(recordingSec)}</span>
            </div>
          )}

          <div className="relative z-10 p-3">
            <ControlBar
              mode={mode}
              status={status}
              sceneId={sceneId}
              mirror={mirror}
              muted={muted}
              showFps={showFps}
              showSkeleton={showSkeleton}
              sensitivity={sensitivity}
              avatarName={avatarName}
              currentVrmUrl={vrmUrl}
              presetAvatars={PRESET_AVATARS}
              hasCustomVrm={isCustomUserVrm}
              demoPose={demoPose}
              onChangeMode={setMode}
              onChangeScene={setSceneId}
              onStartCamera={startCamera}
              onStopCamera={stopCamera}
              onStartDemo={startDemoMode}
              onSetDemoPose={setDemoPose}
              onToggleMirror={() => setMirror((m) => !m)}
              onToggleMute={handleToggleMute}
              onToggleFps={() => setShowFps((f) => !f)}
              onToggleSkeleton={() => setShowSkeleton((s) => !s)}
              onChangeSensitivity={setSensitivity}
              onSelectPresetAvatar={handleSelectPresetAvatar}
              onUploadVrm={handleUploadVrm}
              onResetAvatar={handleResetAvatar}
            />
          </div>
        </section>

        <div className="w-full lg:w-80 xl:w-96 h-[340px] lg:h-auto shrink-0">
          <LiveChatPanel
            messages={messages}
            activeCheerCard={activeCheerCard}
            stats={stats}
            onSendChat={sendUserChat}
          />
        </div>
      </div>

      {mode === 'game' && gamePhase === 'result' && (
        <ResultModal
          stats={stats}
          onPlayAgain={startGame}
          onBackToFreeCam={() => setMode('freecam')}
        />
      )}

      {isShareModalOpen && capturedMedia && (
        <RecordingModal
          media={capturedMedia}
          onClose={() => setIsShareModalOpen(false)}
          onRecordAgain={() => {
            setIsShareModalOpen(false);
            startRecording();
          }}
        />
      )}
    </main>
  );
}
