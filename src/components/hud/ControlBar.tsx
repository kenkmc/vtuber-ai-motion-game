'use client';

import React, { useRef } from 'react';
import {
  Activity,
  Camera,
  CameraOff,
  Download,
  EyeOff,
  FlipHorizontal2,
  Gamepad2,
  ImagePlus,
  Mic,
  PersonStanding,
  RotateCcw,
  Sliders,
  Sparkles,
  Upload,
  User,
  Users,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AppMode,
  BodyTrackingMode,
  CameraStatus,
  CampusSceneId,
  DemoPoseKey,
} from '@/types/tracking';
import type { PresetAvatarOption } from '@/components/VTuberGameApp';

const FULL_BODY_DEMO_BUTTONS: {
  key: DemoPoseKey;
  label: string;
  emoji: string;
  fullOnly?: boolean;
}[] = [
  { key: 'squat', label: '深蹲', emoji: '🏋️', fullOnly: true },
  { key: 'high_knee', label: '高抬腿', emoji: '🦵', fullOnly: true },
  { key: 'jumping_jack', label: '開合跳', emoji: '⭐', fullOnly: true },
  { key: 'side_step', label: '踏步律動', emoji: '💃', fullOnly: true },
];

const DEMO_POSE_BUTTONS: {
  key: DemoPoseKey;
  label: string;
  emoji: string;
  fullOnly?: boolean;
}[] = [
  { key: 'idle', label: '待機', emoji: '😌' },
  { key: 'peace_sign', label: '比V', emoji: '✌️' },
  { key: 'thumbs_up', label: '比讚', emoji: '👍' },
  { key: 'ok_sign', label: 'OK', emoji: '👌' },
  { key: 'fist_cheer', label: '握拳', emoji: '✊' },
  { key: 'both_hands_up', label: '歡呼', emoji: '🙌' },
  { key: 'wave_hand', label: '揮手', emoji: '👋' },
  { key: 'polite_nod', label: '點頭', emoji: '🙇' },
  { key: 'big_laugh', label: '笑容', emoji: '😄' },
  { key: 'wink_right', label: '眨右眼', emoji: '😉' },
  { key: 'wink_left', label: '眨左眼', emoji: '😜' },
  { key: 'mouth_open', label: '張嘴', emoji: '😲' },
  { key: 'tilt_left', label: '左歪頭', emoji: '🥰' },
  { key: 'tilt_right', label: '右歪頭', emoji: '✨' },
  { key: 'brow_up', label: '挑眉', emoji: '🤩' },
];

const CAMPUS_SCENES: { id: CampusSceneId; label: string }[] = [
  { id: 'classroom', label: '🏫 陽光教室廣播台' },
  { id: 'auditorium', label: '🏀 校慶禮堂大舞台' },
  { id: 'starlight', label: '✨ 星光才藝晚會' },
  { id: 'greenscreen', label: '🟢 OBS 綠幕直播去背' },
];

interface ControlBarProps {
  mode: AppMode;
  bodyMode: BodyTrackingMode;
  duetMode: boolean;
  status: CameraStatus;
  sceneId: CampusSceneId;
  mirror: boolean;
  muted: boolean;
  showFps: boolean;
  showSkeleton: boolean;
  micLipSyncEnabled: boolean;
  hasSlideImage: boolean;
  sensitivity: number;
  avatarName: string;
  currentVrmUrl: string | null;
  presetAvatars: PresetAvatarOption[];
  hasCustomVrm: boolean;
  demoPose: DemoPoseKey;
  onChangeMode: (mode: AppMode) => void;
  onChangeBodyMode: (bodyMode: BodyTrackingMode) => void;
  onToggleDuetMode: () => void;
  onToggleMicLipSync: () => void;
  onUploadSlideImage: (file: File) => void;
  onClearSlideImage: () => void;
  onChangeScene: (scene: CampusSceneId) => void;
  onStartCamera: () => void;
  onStopCamera: () => void;
  onStartDemo: () => void;
  onSetDemoPose: (pose: DemoPoseKey) => void;
  onToggleMirror: () => void;
  onToggleMute: () => void;
  onToggleFps: () => void;
  onToggleSkeleton: () => void;
  onChangeSensitivity: (val: number) => void;
  onSelectPresetAvatar: (presetId: string) => void;
  onUploadVrm: (file: File) => void;
  onResetAvatar: () => void;
  onHideHud?: () => void;
}

export default function ControlBar({
  mode,
  bodyMode,
  duetMode,
  status,
  sceneId,
  mirror,
  muted,
  showFps,
  showSkeleton,
  micLipSyncEnabled,
  hasSlideImage,
  sensitivity,
  avatarName,
  currentVrmUrl,
  presetAvatars,
  hasCustomVrm,
  demoPose,
  onChangeMode,
  onChangeBodyMode,
  onToggleDuetMode,
  onToggleMicLipSync,
  onUploadSlideImage,
  onClearSlideImage,
  onChangeScene,
  onStartCamera,
  onStopCamera,
  onStartDemo,
  onSetDemoPose,
  onToggleMirror,
  onToggleMute,
  onToggleFps,
  onToggleSkeleton,
  onChangeSensitivity,
  onSelectPresetAvatar,
  onUploadVrm,
  onResetAvatar,
  onHideHud,
}: ControlBarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const slideInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadVrm(file);
      e.target.value = '';
    }
  };

  const handleSlideChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadSlideImage(file);
      e.target.value = '';
    }
  };

  return (
    <div className="w-full space-y-1.5 select-none shrink-0">
      {/* 模擬測試模式專屬：單行橫向捲動快捷列（全身模式額外提供深蹲／高抬腿／開合跳／踏步預覽！） */}
      {status === 'demo' && (
        <div className="w-full px-3 py-1.5 rounded-xl bg-slate-950/85 border border-amber-400/30 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <span className="text-[11px] font-bold text-amber-200 shrink-0 flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-amber-300" />
            動作預覽：
          </span>
          {(bodyMode === 'full'
            ? [DEMO_POSE_BUTTONS[0], ...FULL_BODY_DEMO_BUTTONS, ...DEMO_POSE_BUTTONS.slice(1)]
            : DEMO_POSE_BUTTONS
          ).map((btn) => {
            const active = demoPose === btn.key;
            return (
              <button
                key={btn.key}
                type="button"
                onClick={() => onSetDemoPose(btn.key)}
                className={`shrink-0 px-2 py-0.5 rounded-lg text-[11px] font-semibold transition flex items-center gap-1 ${
                  active
                    ? 'bg-amber-400 text-slate-950 shadow'
                    : btn.fullOnly
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/35 hover:bg-emerald-500/30'
                    : 'bg-white/10 text-slate-200 hover:bg-white/20'
                }`}
              >
                <span>{btn.emoji}</span>
                <span>{btn.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* 底部獨立單行控制台（位於 3D 畫布下方，完全不遮擋舞台畫面） */}
      <div className="w-full px-3 py-1.5 rounded-2xl bg-slate-950/90 border border-white/15 shadow-lg flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center p-0.5 rounded-xl bg-slate-900 border border-white/10">
            <button
              type="button"
              onClick={() => onChangeMode('freecam')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                mode === 'freecam'
                  ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              自由展示
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('game')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                mode === 'game'
                  ? 'bg-gradient-to-r from-red-600 via-rose-500 to-amber-500 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              校園挑戰
            </button>
          </div>

          {/* 半身特寫 / 全身舞台 一鍵切換 */}
          <div
            className="flex items-center p-0.5 rounded-xl bg-slate-900 border border-emerald-400/25"
            role="group"
            aria-label="半身與全身動捕模式切換"
          >
            <button
              type="button"
              onClick={() => onChangeBodyMode('half')}
              title="半身特寫模式：適合桌前／筆電近距離捕捉表情、雙臂與五指手勢，下半身維持穩定站姿"
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                bodyMode === 'half'
                  ? 'bg-emerald-500 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              半身
            </button>
            <button
              type="button"
              onClick={() => onChangeBodyMode('full')}
              title="全身舞台模式：自動拉遠 3D 鏡頭並啟動髖、膝、踝與跳躍追蹤（建議退後約 1.8~2.5 公尺讓全身入鏡）"
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                bodyMode === 'full'
                  ? 'bg-gradient-to-r from-emerald-400 to-teal-400 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <PersonStanding className="w-3.5 h-3.5" />
              全身
            </button>
          </div>

          {/* 單人 / 雙人同台搭檔主持 一鍵切換 */}
          <button
            type="button"
            onClick={onToggleDuetMode}
            title="雙人同台模式：同一支鏡頭同時捕捉左右兩位同學，JCMKEC 男女同學同台搭檔主持！"
            className={`flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold border transition ${
              duetMode
                ? 'bg-gradient-to-r from-pink-500 to-amber-400 text-slate-950 border-amber-200 shadow'
                : 'bg-slate-900 hover:bg-white/10 text-slate-300 border-white/15'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            {duetMode ? '雙人同台' : '雙人'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {status === 'streaming' ? (
            <button
              type="button"
              onClick={onStopCamera}
              className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-400/40 transition"
            >
              <CameraOff className="w-3.5 h-3.5" />
              關鏡頭
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartCamera}
              className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-400/40 transition"
            >
              <Camera className="w-3.5 h-3.5" />
              開鏡頭
            </button>
          )}

          <button
            type="button"
            onClick={onStartDemo}
            className={`flex items-center gap-1 px-2 py-1 rounded-xl text-xs font-bold border transition ${
              status === 'demo'
                ? 'bg-amber-400/25 border-amber-300/60 text-amber-200'
                : 'bg-white/5 hover:bg-white/10 border-white/15 text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            模擬
          </button>

          <select
            aria-label="選擇校園 VTuber 角色"
            value={
              hasCustomVrm
                ? 'custom'
                : presetAvatars.find((p) => p.url === currentVrmUrl)?.id ?? presetAvatars[0].id
            }
            onChange={(e) => {
              if (e.target.value !== 'custom') {
                onSelectPresetAvatar(e.target.value);
              }
            }}
            className="px-2 py-1 rounded-xl text-xs font-bold bg-slate-900 text-amber-200 border border-amber-400/40 focus:outline-none cursor-pointer"
          >
            {presetAvatars.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
            {hasCustomVrm && <option value="custom">📁 自訂：{avatarName}</option>}
          </select>

          <select
            aria-label="選擇校園舞台場景"
            value={sceneId}
            onChange={(e) => onChangeScene(e.target.value as CampusSceneId)}
            className="px-2 py-1 rounded-xl text-xs font-bold bg-slate-900 text-sky-200 border border-sky-400/35 focus:outline-none cursor-pointer"
          >
            {CAMPUS_SCENES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>

          {/* 3D 黑板簡報／圖片投放 */}
          <input
            ref={slideInputRef}
            type="file"
            accept="image/*"
            onChange={handleSlideChange}
            className="hidden"
          />
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => slideInputRef.current?.click()}
              title="上傳簡報截圖或圖片投放至 3D 教室黑板／禮堂背板，化身虛擬小老師講解！"
              className={`flex items-center gap-1 px-2 py-1 rounded-xl text-xs font-bold border transition ${
                hasSlideImage
                  ? 'bg-indigo-500/30 border-indigo-300/60 text-indigo-100'
                  : 'bg-white/10 hover:bg-white/20 text-slate-100 border-white/20'
              }`}
            >
              <ImagePlus className="w-3.5 h-3.5 text-amber-300" />
              黑板投影片
            </button>
            {hasSlideImage && (
              <button
                type="button"
                onClick={onClearSlideImage}
                title="移除黑板上的簡報圖片"
                className="p-1 rounded-lg bg-rose-500/25 hover:bg-rose-500/40 text-rose-200 border border-rose-400/35 transition"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".vrm"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 px-2 py-1 rounded-xl text-xs font-bold bg-white/10 hover:bg-white/20 text-slate-100 border border-white/20 transition"
            title="上傳自訂 .vrm 角色檔"
          >
            <Upload className="w-3.5 h-3.5" />
            上傳VRM
          </button>

          {currentVrmUrl && !currentVrmUrl.startsWith('blob:') && (
            <a
              href={currentVrmUrl}
              download={currentVrmUrl.split('?')[0].split('/').pop() || 'jcmkec-avatar.vrm'}
              className="flex items-center gap-1 px-2 py-1 rounded-xl text-xs font-semibold bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 border border-sky-400/35 transition"
              title="下載目前使用中的 .vrm 模型檔"
            >
              <Download className="w-3.5 h-3.5" />
            </a>
          )}

          {hasCustomVrm && (
            <button
              type="button"
              onClick={onResetAvatar}
              className="flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-semibold bg-white/10 hover:bg-white/20 text-amber-200 border border-white/15 transition"
            >
              <RotateCcw className="w-3 h-3" />
              預設
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <label className="flex items-center gap-1 px-2 py-0.5 rounded-xl bg-white/5 border border-white/10 text-[11px] text-slate-200">
            <Sliders className="w-3 h-3 text-amber-400" />
            <input
              type="range"
              min={0.6}
              max={1.6}
              step={0.1}
              value={sensitivity}
              onChange={(e) => onChangeSensitivity(parseFloat(e.target.value))}
              className="w-12 accent-amber-400 cursor-pointer"
              title="動捕靈敏度"
            />
            <span className="font-mono text-amber-300 text-[10px]">
              {sensitivity.toFixed(1)}x
            </span>
          </label>

          <button
            type="button"
            onClick={onToggleMicLipSync}
            title="麥克風即時聲控對嘴：說話音量直接同步驅動 3D 角色張嘴（遠距全身模式或戴口罩也能精準對嘴！）"
            className={`px-2 py-1 rounded-xl text-xs font-semibold border transition flex items-center gap-1 ${
              micLipSyncEnabled
                ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200'
                : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
            聲控嘴
          </button>

          <button
            type="button"
            onClick={onToggleMirror}
            title="鏡像翻轉"
            className={`px-2 py-1 rounded-xl text-xs font-semibold border transition flex items-center gap-1 ${
              mirror
                ? 'bg-sky-500/20 border-sky-400/40 text-sky-200'
                : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
            }`}
          >
            <FlipHorizontal2 className="w-3.5 h-3.5" />
            鏡像
          </button>

          <button
            type="button"
            onClick={onToggleSkeleton}
            title="切換除錯骨架線"
            className={`px-2 py-1 rounded-xl text-xs font-semibold border transition ${
              showSkeleton
                ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
            }`}
          >
            骨架
          </button>

          <button
            type="button"
            onClick={onToggleFps}
            title="顯示/隱藏 FPS"
            className={`px-2 py-1 rounded-xl text-xs font-mono font-semibold border transition flex items-center gap-1 ${
              showFps
                ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            FPS
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            title={muted ? '開啟音效' : '靜音'}
            className={`p-1 rounded-xl border transition ${
              !muted
                ? 'bg-white/10 border-white/20 text-white'
                : 'bg-white/5 border-white/10 text-slate-500'
            }`}
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          {onHideHud && (
            <button
              type="button"
              onClick={onHideHud}
              title="純淨舞台視野（隱藏上下控制列）"
              className="px-2 py-1 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/20 text-slate-200 border border-white/15 flex items-center gap-1 transition"
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">純淨</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
