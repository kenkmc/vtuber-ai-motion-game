'use client';

import React, { useState } from 'react';
import {
  Award,
  CheckCircle2,
  Flame,
  Medal,
  RotateCcw,
  Sparkles,
  Star,
  Trophy,
  Users,
  Video,
} from 'lucide-react';
import { GameStats } from '@/types/tracking';

interface ResultModalProps {
  stats: GameStats;
  onSubmitLeaderboard?: (playerName: string) => number;
  onOpenLeaderboard?: () => void;
  onPlayAgain: () => void;
  onBackToFreeCam: () => void;
}

function getCampusRank(score: number) {
  if (score >= 2200) {
    return {
      grade: 'S+',
      title: '校園傳奇人氣王',
      desc: '手勢與陽光笑容完美同步，全校師生起立鼓掌喝采！',
      gradient: 'from-amber-300 via-red-400 to-yellow-200',
    };
  }
  if (score >= 1300) {
    return {
      grade: 'S',
      title: '最佳校園親善大使',
      desc: '活力滿滿、台風穩健，是開放日最亮眼的校園主持人！',
      gradient: 'from-red-400 via-amber-300 to-sky-300',
    };
  }
  if (score >= 650) {
    return {
      grade: 'A',
      title: '陽光活力模範生',
      desc: '已經掌握互動節奏囉！多比幾個 V 字與比讚連擊就能衝上榜首！',
      gradient: 'from-sky-300 to-emerald-300',
    };
  }
  return {
    grade: 'B',
    title: '元氣滿滿新同學',
    desc: '勇敢站上鏡頭前就是最棒的開始，調整光線再挑戰一場吧！',
    gradient: 'from-slate-200 to-sky-300',
  };
}

export default function ResultModal({
  stats,
  onSubmitLeaderboard,
  onOpenLeaderboard,
  onPlayAgain,
  onBackToFreeCam,
}: ResultModalProps) {
  const rank = getCampusRank(stats.score);
  const [playerName, setPlayerName] = useState<string>('');
  const [submittedRank, setSubmittedRank] = useState<number | null>(null);

  const handleSaveRank = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSubmitLeaderboard || submittedRank !== null) return;
    const r = onSubmitLeaderboard(playerName.trim() || 'JCMKEC 挑戰同學');
    setSubmittedRank(r);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md">
      <div className="w-full max-w-md rounded-3xl bg-gradient-to-b from-slate-900 via-[#1a1320] to-slate-950 border border-amber-400/45 p-6 shadow-2xl animate-pop-in text-center">
        {stats.isNewRecord && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/60 text-amber-200 text-xs font-extrabold mb-2 animate-bounce">
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            NEW RECORD! 刷新校園最高分紀錄！
          </div>
        )}

        <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
          JCMKEC 校園 VTuber 互動挑戰成績單
        </p>

        <div className="my-3">
          <div
            className={`text-6xl font-black bg-gradient-to-r ${rank.gradient} bg-clip-text text-transparent drop-shadow`}
          >
            {rank.grade}
          </div>
          <h2 className="text-xl font-extrabold text-white mt-1">{rank.title}</h2>
          <p className="text-xs text-slate-300 mt-1 px-2">{rank.desc}</p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 my-5 text-left">
          <div className="p-3 rounded-2xl bg-white/5 border border-white/10">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Award className="w-3.5 h-3.5 text-red-400" />
              本場總得分
            </div>
            <div className="text-xl font-mono font-extrabold text-white mt-0.5">
              {stats.score.toLocaleString()}
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-white/5 border border-white/10">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
              校內最高紀錄
            </div>
            <div className="text-xl font-mono font-extrabold text-amber-300 mt-0.5">
              {stats.highScore.toLocaleString()}
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-white/5 border border-white/10">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Flame className="w-3.5 h-3.5 text-orange-400" />
              最高連擊 / 完成數
            </div>
            <div className="text-base font-mono font-bold text-white mt-1">
              {stats.maxCombo}x 連擊{' '}
              <span className="text-xs text-emerald-300">({stats.completedCount} 題)</span>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-white/5 border border-white/10">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Users className="w-3.5 h-3.5 text-sky-400" />
              最高觀看師生
            </div>
            <div className="text-base font-mono font-bold text-sky-200 mt-1">
              {stats.peakViewers.toLocaleString()} 人
            </div>
          </div>

          <div className="col-span-2 p-3 rounded-2xl bg-gradient-to-r from-amber-500/15 to-red-500/15 border border-amber-400/35 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold text-amber-200">
              <Star className="w-4 h-4 fill-amber-300 text-amber-300" />
              本場獲得校園榮譽應援星章
            </span>
            <span className="text-lg font-mono font-extrabold text-amber-300">
              {stats.cheerStarsTotal.toLocaleString()} ⭐
            </span>
          </div>
        </div>

        {/* 登錄今日校內 Top 10 榮譽榜 */}
        {onSubmitLeaderboard && (
          <div className="mb-4 p-3 rounded-2xl bg-slate-950/70 border border-amber-400/30 text-left">
            {submittedRank === null ? (
              <form onSubmit={handleSaveRank} className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={20}
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="輸入班級與姓名登錄榮譽榜（例：1A 陳同學）"
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-slate-900 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                />
                <button
                  type="submit"
                  className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-extrabold bg-amber-400 hover:bg-amber-300 text-slate-950 shadow transition"
                >
                  <Medal className="w-3.5 h-3.5" />
                  登錄榮譽榜
                </button>
              </form>
            ) : (
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 font-bold text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  {submittedRank > 0
                    ? `恭喜登錄今日校內榮譽榜第 #${submittedRank} 名！`
                    : '已記錄本場挑戰成績！'}
                </span>
                {onOpenLeaderboard && (
                  <button
                    type="button"
                    onClick={onOpenLeaderboard}
                    className="px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 font-bold transition"
                  >
                    查看榜單
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToFreeCam}
            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold bg-white/10 hover:bg-white/15 text-slate-200 border border-white/15 transition"
          >
            <Video className="w-4 h-4" />
            自由展示模式
          </button>
          <button
            type="button"
            onClick={onPlayAgain}
            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-red-600 via-rose-500 to-amber-500 text-white shadow-lg shadow-red-600/30 hover:opacity-95 transition"
          >
            <RotateCcw className="w-4 h-4" />
            再挑戰一場！
          </button>
        </div>
      </div>
    </div>
  );
}
