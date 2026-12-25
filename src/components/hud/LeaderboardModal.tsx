'use client';

import React from 'react';
import { Crown, Flame, RotateCcw, Trophy, X } from 'lucide-react';
import { LeaderboardEntry } from '@/types/tracking';

interface LeaderboardModalProps {
  isOpen: boolean;
  entries: LeaderboardEntry[];
  highlightId?: string | null;
  onClose: () => void;
  onClearAll: () => void;
}

export default function LeaderboardModal({
  isOpen,
  entries,
  highlightId,
  onClose,
  onClearAll,
}: LeaderboardModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md">
      <div className="w-full max-w-lg rounded-3xl bg-gradient-to-b from-slate-900 via-[#1a1324] to-slate-950 border border-amber-400/45 p-5 shadow-2xl animate-pop-in">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-amber-400 to-red-500 flex items-center justify-center shadow">
              <Trophy className="w-5 h-5 text-slate-950" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white">
                JCMKEC 校園開放日 Top 10 榮譽榜
              </h2>
              <p className="text-[11px] text-slate-300">
                完成 75 秒校園挑戰即可登錄班級與姓名爭奪今日人氣王！
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="my-3.5 max-h-[56vh] overflow-y-auto space-y-2 pr-1">
          {entries.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              目前榮譽榜尚無紀錄，快切換至「校園挑戰」奪下今日第一名吧！
            </div>
          ) : (
            entries.map((item, idx) => {
              const rank = idx + 1;
              const isHighlighted = highlightId === item.id;
              const medal =
                rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `#${rank}`;

              return (
                <div
                  key={item.id}
                  className={`flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-2xl border transition ${
                    isHighlighted
                      ? 'bg-amber-400/20 border-amber-300 shadow-lg'
                      : rank === 1
                      ? 'bg-gradient-to-r from-amber-500/20 to-red-500/15 border-amber-400/45'
                      : 'bg-white/5 border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center font-extrabold text-sm shrink-0 ${
                        rank <= 3
                          ? 'bg-amber-400/20 text-amber-200 text-base'
                          : 'bg-slate-800 text-slate-300 font-mono text-xs'
                      }`}
                    >
                      {medal}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-extrabold text-white truncate">
                          {item.playerName}
                        </span>
                        {rank === 1 && (
                          <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        )}
                        <span className="px-1.5 py-0.2 rounded bg-amber-500/25 text-amber-200 text-[10px] font-black">
                          {item.grade}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 truncate">
                        演出角色：{item.avatarName}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-sm font-mono font-extrabold text-amber-300">
                      {item.score.toLocaleString()} 分
                    </div>
                    <div className="text-[10px] text-orange-300 flex items-center justify-end gap-0.5">
                      <Flame className="w-3 h-3 fill-orange-400 text-orange-400" />
                      {item.maxCombo}x 連擊
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-400/30 transition"
            title="老師管理功能：清空目前攤位排行榜紀錄"
          >
            <RotateCcw className="w-3 h-3" />
            清空重設榜單
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl text-xs font-extrabold bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 shadow hover:opacity-95 transition"
          >
            關閉
          </button>
        </div>
      </div>
    </div>
  );
}
