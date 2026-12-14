'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Sparkles, Trophy, UploadCloud } from 'lucide-react';
import { AppMode } from '@/types/tracking';
import { useMotionTracking } from '@/hooks/useMotionTracking';
import { useGameEngine } from '@/hooks/useGameEngine';
import { soundFX } from '@/lib/soundEffects';
import VTuberCanvas from '@/components/stage/VTuberCanvas';
import CameraPreview from '@/components/camera/CameraPreview';
import ChallengeBanner from '@/components/hud/ChallengeBanner';
import LiveChatPanel from '@/components/hud/LiveChatPanel';
import ControlBar from '@/components/hud/ControlBar';
import ResultModal from '@/components/hud/ResultModal';

export interface PresetAvatarOption {
  id: string;
  label: string;
  url: string | null;
}

export const PRESET_AVATARS: PresetAvatarOption[] = [
  {
    id: 'jcmkec-girl',
    label: '🏃‍♀️ JCMKEC 女同學 (運動服 VRM)',
    url: '/models/jcmkec-girl.vrm',
  },
  {
    id: 'jcmkec-boy',
    label: '🏃‍♂️ JCMKEC 男同學 (運動服 VRM)',
    url: '/models/jcmkec-boy.vrm',
  },
  {
    id: 'vroid-luna',
    label: '🌟 天音露娜 (VRoid × Blender)',
    url: '/models/vroid-amane-luna.vrm',
  },
  {
    id: 'starlight-aria',
    label: '💜 星宮亞莉亞 (雙馬尾 VRM)',
    url: '/models/starlight-aria.vrm',
  },
  {
    id: 'procedural-iris',
    label: '🎀 星野愛莉絲 (輕量 3D)',
    url: null,
  },
];

const BUILTIN_VRM_URL = PRESET_AVATARS[0].url!;
const DEFAULT_AVATAR_NAME = 'JCMKEC 女同學 (運動服 VRM)';

export default function VTuberGameApp() {
  const [mode, setMode] = useState<AppMode>('game');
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
    activeSuperChat,
    messages,
    stats,
    startGame,
    skipChallenge,
    sendUserChat,
  } = useGameEngine({ mode, trackingRef, sensitivity });

  // 預設啟動模擬待機動畫，讓玩家一打開網頁就能看到生動的 3D VTuber 角色，並可隨時一鍵啟動真實鏡頭
  useEffect(() => {
    startDemoMode();
  }, [startDemoMode]);

  // 清理使用者上傳之自訂 VRM 的 Blob URL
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
    setVrmNotice(`✅ 已成功載入 VRM 角色：${loadedName}`);
  }, []);

  const handleVrmError = useCallback((msg: string) => {
    setIsCustomUserVrm(false);
    setVrmUrl((prev) => (prev && prev !== BUILTIN_VRM_URL ? BUILTIN_VRM_URL : null));
    setAvatarName(DEFAULT_AVATAR_NAME);
    setVrmNotice(`⚠️ ${msg}`);
  }, []);

  useEffect(() => {
    if (!vrmNotice) return;
    const timer = window.setTimeout(() => setVrmNotice(null), 4200);
    return () => window.clearTimeout(timer);
  }, [vrmNotice]);

  // 支援全畫面拖放 .vrm 檔案直接換裝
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
      {/* 拖放 .VRM 檔案覆蓋提示層 */}
      {isDraggingFile && (
        <div className="fixed inset-0 z-50 bg-fuchsia-950/75 backdrop-blur-md border-4 border-dashed border-fuchsia-400 flex flex-col items-center justify-center gap-3 pointer-events-none">
          <UploadCloud className="w-16 h-16 text-fuchsia-300 animate-bounce" />
          <p className="text-2xl font-extrabold text-white">放開滑鼠以載入自訂 .VRM 角色模型！</p>
        </div>
      )}

      {/* 頂部品牌導覽列 */}
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 rounded-2xl bg-slate-950/70 backdrop-blur-xl border border-white/10 shadow-lg shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-pink-500 via-purple-500 to-cyan-400 flex items-center justify-center shadow shadow-fuchsia-500/40">
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <div>
            <h1 className="text-sm sm:text-base font-extrabold tracking-wide bg-gradient-to-r from-pink-300 via-purple-200 to-cyan-200 bg-clip-text text-transparent">
              VTuber Live! AI 即時動態捕捉互動遊戲
            </h1>
            <p className="text-[11px] text-slate-400 hidden sm:block">
              純瀏覽器端 MediaPipe WebGL 臉部與手部即時驅動 • 支援自訂 .VRM 角色上傳
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 text-xs">
          {vrmNotice && (
            <span className="px-3 py-1 rounded-full bg-fuchsia-500/20 border border-fuchsia-400/40 text-fuchsia-200 font-medium animate-pop-in">
              {vrmNotice}
            </span>
          )}
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-200 font-semibold">
            <Trophy className="w-3.5 h-3.5 text-amber-300" />
            <span>最高紀錄：{stats.highScore.toLocaleString()}</span>
          </div>
        </div>
      </header>

      {/* 主舞台 + 右側（手機版為下方）直播聊天室 */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3">
        {/* 左側／中央 3D VTuber 實況舞台區 */}
        <section className="relative flex-1 min-h-[460px] lg:min-h-0 rounded-3xl bg-gradient-to-b from-[#1a1136]/80 via-[#0f0b21]/85 to-[#090714]/95 border border-white/15 shadow-2xl overflow-hidden flex flex-col justify-between">
          {/* 3D Three.js / VRM 渲染畫布 */}
          <div className="absolute inset-0">
            <VTuberCanvas
              trackingRef={trackingRef}
              vrmUrl={vrmUrl}
              combo={stats.combo}
              hype={stats.hype}
              burstSeed={burstSeed}
              onVrmLoaded={handleVrmLoaded}
              onVrmError={handleVrmError}
            />
          </div>

          {/* 舞台上層 HUD：挑戰任務卡 + 左上／右上鏡頭骨架預覽窗 */}
          <div className="relative z-10 p-3 sm:p-4 flex flex-col sm:flex-row items-start justify-between gap-3 pointer-events-none">
            {/* 鏡頭與除錯骨架小窗 */}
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
                onStartCamera={startCamera}
                onStartDemo={startDemoMode}
                onToggleSkeleton={() => setShowSkeleton((s) => !s)}
              />
            </div>

            {/* 實況主挑戰任務面板（僅在挑戰遊戲模式下顯示） */}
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
              <div className="pointer-events-auto ml-auto px-3.5 py-2 rounded-2xl bg-slate-950/70 backdrop-blur-md border border-cyan-400/30 text-xs text-cyan-200 shadow-lg">
                <span className="font-bold">🎥 自由展示模式</span>
                <span className="text-slate-300 ml-2">
                  可滑鼠拖曳微調 3D 鏡頭角度，或拖放 .vrm 檔案替換角色
                </span>
              </div>
            )}
          </div>

          {/* 舞台下層控制列 */}
          <div className="relative z-10 p-3">
            <ControlBar
              mode={mode}
              status={status}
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

        {/* 右側（桌機）／下方（行動裝置）模擬直播聊天室與觀眾互動面板 */}
        <div className="w-full lg:w-80 xl:w-96 h-[340px] lg:h-auto shrink-0">
          <LiveChatPanel
            messages={messages}
            activeSuperChat={activeSuperChat}
            stats={stats}
            onSendChat={sendUserChat}
          />
        </div>
      </div>

      {/* 局末結算彈窗 */}
      {mode === 'game' && gamePhase === 'result' && (
        <ResultModal
          stats={stats}
          onPlayAgain={startGame}
          onBackToFreeCam={() => setMode('freecam')}
        />
      )}
    </main>
  );
}
