'use client';

import React from 'react';
import { Award, Flame, Gift, RotateCcw, Sparkles, Trophy, Users, Video } from 'lucide-react';
import { GameStats } from '@/types/tracking';

interface ResultModalProps {
  stats: GameStats;
  onPlayAgain: () => void;
  onBackToFreeCam: () => void;
}

function getStreamerRank(score: number) {
  if (score >= 2200) {
    return {
      grade: 'S+',
      title: '傳說級神回 VTuber',
      desc: '表情管理與觀眾互動完美無瑕，聊天室徹底淪陷成單推人！',
      gradient: 'from-amber-300 via-pink-400 to-cyan-300',
    };
  }
  if (score >= 1300) {
    return {
      grade: 'S',
      title: '超人氣看板實況主',
      desc: '反應超快、營業笑容滿分，同接人數與抖內雙雙創新高！',
      gradient: 'from-fuchsia-400 via-purple-300 to-cyan-300',
    };
  }
  if (score >= 650) {
    return {
      grade: 'A',
      title: '潛力閃耀新星',
      desc: '已經掌握直播節奏囉！再多累積高連擊就能衝上熱門榜首！',
      gradient: 'from-cyan-300 to-emerald-300',
    };
  }
  return {
    grade: 'B',
    title: '努力系元氣新人',
    desc: '呆萌反應也圈了不少粉絲～調整靈敏度或光線再挑戰一場吧！',
    gradient: 'from-slate-200 to-indigo-300',
  };
}

export default function ResultModal({
  stats,
  onPlayAgain,
  onBackToFreeCam,
}: ResultModalProps) {
  const rank = getStreamerRank(stats.score);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md">
      <div className="w-full max-w-md rounded-3xl bg-gradient-to-b from-slate-900 via-[#130d26] to-slate-950 border border-fuchsia-400/40 p-6 shadow-2xl animate-pop-in text-center">
        {stats.isNewRecord && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/60 text-amber-200 text-xs font-extrabold mb-2 animate-bounce">
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            NEW RECORD! 刷新本地最高分紀錄！
          </div>
        )}

        <p className="text-xs font-bold uppercase tracking-widest text-fuchsia-300">
          直播下播結算報告
        </p>

        {/* 評價等級 */}
        <div className="my-3">
          <div
            className={`text-6xl font-black bg-gradient-to-r ${rank.gradient} bg-clip-text text-transparent drop-shadow`}
          >
            {rank.grade}
          </div>
          <h2 className="text-xl font-extrabold text-white mt-1">{rank.title}</h2>
          <p className="text-xs text-slate-300 mt-1 px-2">{rank.desc}</p>
        </div>

        {/* 成績統計格 */}
        <div className="grid grid-cols-2 gap-2.5 my-5 text-left">
          <div className="p-3 rounded-2xl bg-white/5 border border-white/10">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Award className="w-3.5 h-3.5 text-fuchsia-400" />
              本場總得分
            </div>
            <div className="text-xl font-mono font-extrabold text-white mt-0.5">
              {stats.score.toLocaleString()}
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-white/5 border border-white/10">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
              本地最高紀錄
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
              {stats.maxCombo}x Combo{' '}
              <span className="text-xs text-emerald-300">({stats.completedCount} 題)</span>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-white/5 border border-white/10">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Users className="w-3.5 h-3.5 text-cyan-400" />
              最高同接人數
            </div>
            <div className="text-base font-mono font-bold text-cyan-200 mt-1">
              {stats.peakViewers.toLocaleString()} 人
            </div>
          </div>

          <div className="col-span-2 p-3 rounded-2xl bg-gradient-to-r from-amber-500/15 to-pink-500/15 border border-amber-400/30 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold text-amber-200">
              <Gift className="w-4 h-4 text-amber-300" />
              本場累積 SuperChat 抖內收益
            </span>
            <span className="text-lg font-mono font-extrabold text-amber-300">
              NT$ {stats.donationsTotal.toLocaleString()}
            </span>
          </div>
        </div>

        {/* 操作按鈕 */}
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
            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-pink-500 via-fuchsia-500 to-cyan-500 text-white shadow-lg shadow-fuchsia-500/30 hover:opacity-95 transition"
          >
            <RotateCcw className="w-4 h-4" />
            再播一場挑戰！
          </button>
        </div>
      </div>
    </div>
  );
}
