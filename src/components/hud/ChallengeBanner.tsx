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
  // 停靠於右上角 (ml-auto)，完全避開中央角色臉部與黑板主視覺！
  if (gamePhase === 'ready') {
    return (
      <div className="w-72 sm:w-80 ml-auto rounded-2xl bg-slate-950/70 backdrop-blur-md border border-amber-400/35 px-3.5 py-2.5 shadow-xl animate-pop-in">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold text-amber-300 flex items-center gap-1">
              <span>🏫 75 秒開放日互動挑戰</span>
              {stats.highScore > 0 && (
                <span className="inline-flex items-center gap-0.5 text-amber-200/90">
                  · <Trophy className="w-3 h-3" /> {stats.highScore}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5">
              比出 ✌️ V字、👍 比讚、👌 OK 等指定動作拿高分
            </p>
          </div>

          <button
            type="button"
            onClick={onStartGame}
            className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl font-extrabold text-xs bg-gradient-to-r from-red-600 to-amber-500 text-white shadow hover:scale-105 active:scale-95 transition"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            開始
          </button>
        </div>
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
    <div className="w-72 sm:w-80 ml-auto space-y-1.5 select-none">
      {/* 極簡右上角計時與分數列 */}
      <div className="flex items-center justify-between gap-2 px-3 py-1 rounded-xl bg-slate-950/70 backdrop-blur-md border border-white/15 text-[11px]">
        <div className="flex items-center gap-1 font-mono font-bold text-amber-300">
          <Timer className="w-3.5 h-3.5 text-amber-400" />
          <span>{formatTime(roundTimeLeft)}</span>
        </div>

        <div className="flex items-center gap-2">
          {stats.combo > 0 && (
            <span className="flex items-center gap-0.5 px-1.5 py-0.2 rounded-full bg-amber-500/30 border border-amber-400/50 text-amber-200 font-extrabold">
              <Flame className="w-3 h-3 text-amber-400 fill-amber-400" />
              {stats.combo}x
            </span>
          )}
          <span className="font-mono font-extrabold text-xs text-white">
            {stats.score.toLocaleString()} <span className="text-[10px] text-amber-300">分</span>
          </span>
        </div>
      </div>

      {/* 右上角輕巧題目卡（不遮擋中央角色） */}
      <div
        className={`rounded-2xl bg-slate-950/75 backdrop-blur-md border px-3 py-2.5 shadow-xl transition-colors ${
          isUrgent
            ? 'border-rose-500/75'
            : holdProgress > 0.25
            ? 'border-emerald-400/75'
            : 'border-amber-400/40'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-xl shrink-0">
              {challenge.icon}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                    challenge.category === '體育律動'
                      ? 'bg-emerald-500/30 text-emerald-200'
                      : 'bg-amber-500/25 text-amber-200'
                  }`}
                >
                  {challenge.category}
                </span>
                <span
                  className={`text-[11px] font-mono font-bold ${
                    isUrgent ? 'text-rose-400 animate-pulse' : 'text-slate-300'
                  }`}
                >
                  {taskTimeLeft.toFixed(1)}s
                </span>
              </div>
              <h3 className="text-sm font-extrabold text-white truncate">{challenge.title}</h3>
              <p className="text-[11px] text-slate-300 truncate">{challenge.subtitle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onSkip}
            title="換下一題"
            className="shrink-0 p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 border border-white/15 transition"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="mt-2 space-y-1">
          <div className="flex items-center justify-between text-[10px] text-slate-300">
            <span>
              吻合度 <strong className="text-amber-300">{Math.round(matchRatio * 100)}%</strong>
            </span>
            <span>
              達標 <strong className="text-emerald-300">{Math.round(holdProgress * 100)}%</strong>
            </span>
          </div>

          <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-75"
              style={{ width: `${Math.max(matchRatio * 25, holdProgress * 100)}%` }}
            />
          </div>

          <div className="h-1 w-full rounded-full bg-slate-900 overflow-hidden">
            <div
              className={`h-full transition-all duration-75 ${
                isUrgent ? 'bg-rose-500' : 'bg-amber-400/80'
              }`}
              style={{ width: `${taskPct}%` }}
            />
          </div>
        </div>
      </div>

      {feedback && (
        <div
          key={feedback.id}
          className={`ml-auto w-fit px-3 py-1 rounded-full text-[11px] font-extrabold border backdrop-blur-md shadow animate-pop-in ${
            feedback.type === 'success'
              ? 'bg-emerald-500/35 border-emerald-400/60 text-emerald-100'
              : 'bg-rose-500/35 border-rose-400/60 text-rose-100'
          }`}
        >
          <span>{feedback.text}</span>
          <span className="ml-1.5 font-medium opacity-95">{feedback.subtext}</span>
        </div>
      )}
    </div>
  );
}
