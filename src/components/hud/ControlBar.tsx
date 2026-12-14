'use client';

import React, { useRef } from 'react';
import {
  Activity,
  Camera,
  CameraOff,
  Download,
  FlipHorizontal2,
  Gamepad2,
  RotateCcw,
  Sliders,
  Sparkles,
  Upload,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AppMode, CameraStatus, DemoPoseKey } from '@/types/tracking';
import type { PresetAvatarOption } from '@/components/VTuberGameApp';

const DEMO_POSE_BUTTONS: { key: DemoPoseKey; label: string; emoji: string }[] = [
  { key: 'idle', label: '待機', emoji: '😌' },
  { key: 'wink_right', label: '眨右眼', emoji: '😉' },
  { key: 'wink_left', label: '眨左眼', emoji: '😜' },
  { key: 'big_laugh', label: '大笑', emoji: '😄' },
  { key: 'mouth_open', label: '張大嘴', emoji: '😲' },
  { key: 'tilt_left', label: '左歪頭', emoji: '🥰' },
  { key: 'tilt_right', label: '右歪頭', emoji: '✨' },
  { key: 'brow_up', label: '挑眉', emoji: '🤩' },
  { key: 'pucker', label: '嘟嘴', emoji: '😘' },
  { key: 'wave_hand', label: '揮手', emoji: '👋' },
];

interface ControlBarProps {
  mode: AppMode;
  status: CameraStatus;
  mirror: boolean;
  muted: boolean;
  showFps: boolean;
  showSkeleton: boolean;
  sensitivity: number;
  avatarName: string;
  currentVrmUrl: string | null;
  presetAvatars: PresetAvatarOption[];
  hasCustomVrm: boolean;
  demoPose: DemoPoseKey;
  onChangeMode: (mode: AppMode) => void;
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
}

export default function ControlBar({
  mode,
  status,
  mirror,
  muted,
  showFps,
  showSkeleton,
  sensitivity,
  avatarName,
  currentVrmUrl,
  presetAvatars,
  hasCustomVrm,
  demoPose,
  onChangeMode,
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
}: ControlBarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadVrm(file);
      e.target.value = '';
    }
  };

  return (
    <div className="w-full space-y-2 z-20 select-none">
      {/* 模擬測試模式專屬：表情與動作快捷觸發列 */}
      {status === 'demo' && (
        <div className="mx-auto max-w-4xl px-3 py-2 rounded-2xl bg-amber-950/65 backdrop-blur-xl border border-amber-400/35 shadow-lg">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <span className="text-[11px] font-bold text-amber-200 mr-1 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              模擬動作面板：
            </span>
            {DEMO_POSE_BUTTONS.map((btn) => {
              const active = demoPose === btn.key;
              return (
                <button
                  key={btn.key}
                  type="button"
                  onClick={() => onSetDemoPose(btn.key)}
                  className={`px-2.5 py-1 rounded-xl text-xs font-semibold transition flex items-center gap-1 ${
                    active
                      ? 'bg-amber-400 text-slate-950 shadow shadow-amber-400/40 scale-105'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  <span>{btn.emoji}</span>
                  <span>{btn.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 主控制台 */}
      <div className="mx-auto max-w-5xl px-3.5 py-2.5 rounded-2xl bg-slate-950/85 backdrop-blur-xl border border-white/15 shadow-2xl flex flex-wrap items-center justify-between gap-2.5">
        {/* 左側：自由模式 / 挑戰遊戲模式切換 */}
        <div className="flex items-center p-1 rounded-xl bg-slate-900/90 border border-white/10">
          <button
            type="button"
            onClick={() => onChangeMode('freecam')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              mode === 'freecam'
                ? 'bg-gradient-to-r from-cyan-500 to-blue-500 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Video className="w-3.5 h-3.5" />
            自由展示模式
          </button>
          <button
            type="button"
            onClick={() => onChangeMode('game')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              mode === 'game'
                ? 'bg-gradient-to-r from-pink-500 via-fuchsia-500 to-purple-500 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Gamepad2 className="w-3.5 h-3.5" />
            挑戰遊戲模式
          </button>
        </div>

        {/* 中段：鏡頭、模擬測試與 VRM 模型上傳 */}
        <div className="flex flex-wrap items-center gap-2">
          {status === 'streaming' ? (
            <button
              type="button"
              onClick={onStopCamera}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-400/40 transition"
            >
              <CameraOff className="w-3.5 h-3.5" />
              關閉鏡頭
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartCamera}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-400/40 transition"
            >
              <Camera className="w-3.5 h-3.5" />
              開啟鏡頭
            </button>
          )}

          <button
            type="button"
            onClick={onStartDemo}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
              status === 'demo'
                ? 'bg-amber-400/25 border-amber-300/60 text-amber-200'
                : 'bg-white/5 hover:bg-white/10 border-white/15 text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            模擬測試
          </button>

          {/* 內建多角色快速切換選單 */}
          <select
            aria-label="選擇預設 VTuber 角色"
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
            className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-slate-900/95 text-fuchsia-200 border border-fuchsia-400/40 focus:outline-none focus:border-cyan-400 cursor-pointer"
          >
            {presetAvatars.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
            {hasCustomVrm && <option value="custom">📁 自訂：{avatarName}</option>}
          </select>

          {/* 上傳自訂 .vrm 模型 */}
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
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-fuchsia-500/20 hover:bg-fuchsia-500/30 text-fuchsia-200 border border-fuchsia-400/40 transition"
            title="支援拖曳或點擊上傳自訂 .vrm 虛擬角色檔"
          >
            <Upload className="w-3.5 h-3.5" />
            上傳 .VRM
          </button>

          {currentVrmUrl && !currentVrmUrl.startsWith('blob:') && (
            <a
              href={currentVrmUrl}
              download={currentVrmUrl.split('/').pop() || 'vtuber-avatar.vrm'}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-400/35 transition"
              title="下載目前使用中的標準 VRM 1.0 角色模型檔"
            >
              <Download className="w-3.5 h-3.5" />
              下載 VRM
            </a>
          )}

          {hasCustomVrm && (
            <button
              type="button"
              onClick={onResetAvatar}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-white/10 hover:bg-white/20 text-cyan-200 border border-white/15 transition"
              title="切回預設角色"
            >
              <RotateCcw className="w-3 h-3" />
              預設角色
            </button>
          )}
        </div>

        {/* 右側：靈敏度、鏡像、骨架、FPS、音效 */}
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-[11px] text-slate-200">
            <Sliders className="w-3.5 h-3.5 text-cyan-400" />
            <span>靈敏度</span>
            <input
              type="range"
              min={0.6}
              max={1.6}
              step={0.1}
              value={sensitivity}
              onChange={(e) => onChangeSensitivity(parseFloat(e.target.value))}
              className="w-16 accent-fuchsia-400 cursor-pointer"
            />
            <span className="font-mono text-cyan-300 w-7 text-right">
              {sensitivity.toFixed(1)}x
            </span>
          </label>

          <button
            type="button"
            onClick={onToggleMirror}
            title="鏡像翻轉"
            className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition flex items-center gap-1 ${
              mirror
                ? 'bg-cyan-500/20 border-cyan-400/40 text-cyan-200'
                : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
            }`}
          >
            <FlipHorizontal2 className="w-3.5 h-3.5" />
            鏡像
          </button>

          <button
            type="button"
            onClick={onToggleSkeleton}
            title="切換臉部與手部除錯骨架"
            className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition ${
              showSkeleton
                ? 'bg-fuchsia-500/20 border-fuchsia-400/40 text-fuchsia-200'
                : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
            }`}
          >
            骨架
          </button>

          <button
            type="button"
            onClick={onToggleFps}
            title="顯示/隱藏 FPS"
            className={`px-2 py-1.5 rounded-xl text-xs font-mono font-semibold border transition flex items-center gap-1 ${
              showFps
                ? 'bg-indigo-500/20 border-indigo-400/40 text-indigo-200'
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
            className={`p-1.5 rounded-xl border transition ${
              !muted
                ? 'bg-white/10 border-white/20 text-white'
                : 'bg-white/5 border-white/10 text-slate-500'
            }`}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
}
