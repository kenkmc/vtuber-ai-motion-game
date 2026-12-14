'use client';

import React from 'react';
import { Flame, Play, SkipForward, Timer, Trophy } from 'lucide-react';
import { ChallengeDefinition, GameStats } from '@/types/tracking';
import { FeedbackBanner, GamePhase } from '@/hooks/useGameEngine';

interface ChallengeBannerProps {
  gamePhase: GamePhase;
  challenge: ChallengeDefinition;
  roundTimeLeft: number;
  taskTimeLeft: number;
  matchRatio: number;
  holdProgress: number;
  stats: GameStats;
  feedback: FeedbackBanner | null;
  onStartGame: () => void;
  onSkip: () => void;
}

export default function ChallengeBanner({
  gamePhase,
  challenge,
  roundTimeLeft,
  taskTimeLeft,
  matchRatio,
  holdProgress,
  stats,
  feedback,
  onStartGame,
  onSkip,
}: ChallengeBannerProps) {
  if (gamePhase === 'ready') {
    return (
      <div className="w-full max-w-md mx-auto rounded-2xl bg-slate-950/80 backdrop-blur-xl border border-fuchsia-400/35 p-4 shadow-2xl text-center animate-pop-in">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-fuchsia-500/20 border border-fuchsia-400/30 text-fuchsia-200 text-xs font-bold mb-2">
          <span>🎮 實況主限時互動挑戰</span>
          {stats.highScore > 0 && (
            <span className="ml-1 inline-flex items-center gap-1 text-amber-300">
              • <Trophy className="w-3 h-3" /> 最高紀錄 {stats.highScore}
            </span>
          )}
        </div>
        <h2 className="text-lg font-extrabold text-white">75 秒衝刺超人氣神回直播！</h2>
        <p className="text-xs text-slate-300 mt-1 leading-relaxed">
          依照觀眾點菜即時做出「眨單眼、大笑 2 秒、張嘴、歪頭、揮手」等動作，累積連擊觸發觀眾 SuperChat 抖內特效！
        </p>
        <button
          type="button"
          onClick={onStartGame}
          className="mt-3 inline-flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-sm bg-gradient-to-r from-pink-500 via-fuchsia-500 to-cyan-500 text-white shadow-lg shadow-fuchsia-500/30 hover:scale-105 active:scale-95 transition"
        >
          <Play className="w-4 h-4 fill-current" />
          立即開播挑戰！
        </button>
      </div>
    );
  }

  if (gamePhase !== 'playing') return null;

  const formatTime = (sec: number) => {
    const s = Math.ceil(sec);
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${rem.toString().padStart(2, '0')}`;
  };

  const taskPct = Math.max(0, Math.min(100, (taskTimeLeft / challenge.timeLimitSec) * 100));
  const isUrgent = taskTimeLeft <= 3;

  return (
    <div className="w-full max-w-lg mx-auto space-y-2 select-none">
      {/* 頂部總時間、分數與連擊列 */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/15 text-xs">
        <div className="flex items-center gap-1.5 font-mono font-bold text-cyan-300">
          <Timer className="w-4 h-4 text-cyan-400" />
          <span>直播剩餘 {formatTime(roundTimeLeft)}</span>
        </div>

        <div className="flex items-center gap-3">
          {stats.combo > 0 && (
            <div className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-orange-500/30 to-pink-500/30 border border-orange-400/50 text-amber-200 font-extrabold animate-bounce">
              <Flame className="w-3.5 h-3.5 text-orange-400 fill-orange-400" />
              <span>{stats.combo}x COMBO</span>
            </div>
          )}
          <div className="font-mono font-extrabold text-sm text-white">
            {stats.score.toLocaleString()} <span className="text-[10px] text-fuchsia-300">PTS</span>
          </div>
        </div>
      </div>

      {/* 主任務指令卡 */}
      <div
        className={`relative rounded-2xl bg-slate-950/85 backdrop-blur-xl border p-3.5 shadow-2xl transition-colors ${
          isUrgent
            ? 'border-rose-500/70 shadow-rose-500/20'
            : holdProgress > 0.25
            ? 'border-emerald-400/70 shadow-emerald-500/20'
            : 'border-fuchsia-400/40'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-fuchsia-500/25 to-cyan-500/25 border border-white/15 flex items-center justify-center text-2xl shadow-inner">
              {challenge.icon}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-fuchsia-500/25 text-fuchsia-200">
                  觀眾點菜任務
                </span>
                <span
                  className={`text-xs font-mono font-bold ${
                    isUrgent ? 'text-rose-400 animate-pulse' : 'text-slate-300'
                  }`}
                >
                  限時 {taskTimeLeft.toFixed(1)}s
                </span>
              </div>
              <h3 className="text-base sm:text-lg font-extrabold text-white mt-0.5">
                {challenge.title}
              </h3>
              <p className="text-xs text-slate-300">{challenge.subtitle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onSkip}
            title="跳過此題（微扣 8% 熱度）"
            className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white/5 hover:bg-white/15 text-slate-300 border border-white/10 transition"
          >
            <SkipForward className="w-3.5 h-3.5" />
            跳過
          </button>
        </div>

        {/* 表情吻合度與維持達標雙進度條 */}
        <div className="mt-3 space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-300">
              AI 表情吻合度：<strong className="text-cyan-300">{Math.round(matchRatio * 100)}%</strong>
            </span>
            <span className="text-slate-300">
              達標維持進度：
              <strong className="text-emerald-300">{Math.round(holdProgress * 100)}%</strong>
              {challenge.holdDurationMs >= 1000 && (
                <span className="text-slate-400 ml-1">
                  ({((holdProgress * challenge.holdDurationMs) / 1000).toFixed(1)}s /{' '}
                  {(challenge.holdDurationMs / 1000).toFixed(1)}s)
                </span>
              )}
            </span>
          </div>

          {/* 維持完成進度條 */}
          <div className="h-2.5 w-full rounded-full bg-slate-800/90 overflow-hidden p-0.5 border border-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-emerald-400 to-lime-300 transition-all duration-75"
              style={{ width: `${Math.max(matchRatio * 30, holdProgress * 100)}%` }}
            />
          </div>

          {/* 單題剩餘時間細條 */}
          <div className="h-1 w-full rounded-full bg-slate-900 overflow-hidden">
            <div
              className={`h-full transition-all duration-75 ${
                isUrgent ? 'bg-rose-500' : 'bg-fuchsia-400/80'
              }`}
              style={{ width: `${taskPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* PERFECT / MISS 浮動判定特效 */}
      {feedback && (
        <div
          key={feedback.id}
          className={`mx-auto w-fit px-4 py-1.5 rounded-full text-xs font-extrabold border backdrop-blur-md shadow-lg animate-pop-in ${
            feedback.type === 'success'
              ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
              : 'bg-rose-500/25 border-rose-400/60 text-rose-200'
          }`}
        >
          <span>{feedback.text}</span>
          <span className="ml-2 font-medium opacity-90">{feedback.subtext}</span>
        </div>
      )}
    </div>
  );
}
