'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Flame, Send, Sparkles, Star, ThumbsUp, Users } from 'lucide-react';
import { ChatMessage, GameStats } from '@/types/tracking';

interface LiveChatPanelProps {
  messages: ChatMessage[];
  activeCheerCard: ChatMessage | null;
  stats: GameStats;
  onSendChat: (text: string, cheerStars?: number) => void;
}

export default function LiveChatPanel({
  messages,
  activeCheerCard,
  stats,
  onSendChat,
}: LiveChatPanelProps) {
  const [input, setInput] = useState('');
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    onSendChat(input);
    setInput('');
  };

  const isLowHype = stats.hype <= 25;

  return (
    <aside className="flex flex-col h-full rounded-2xl bg-slate-950/85 backdrop-blur-xl border border-white/15 shadow-2xl overflow-hidden">
      {/* 校園廣播台頂欄 */}
      <div className="p-3.5 bg-gradient-to-r from-red-950/60 via-slate-900/70 to-amber-950/50 border-b border-white/10 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-red-600 text-[11px] font-extrabold tracking-wider text-white shadow shadow-red-600/40">
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
              ON AIR
            </span>
            <span className="text-xs font-bold text-slate-100">校園師生互動留言板</span>
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <span
              title="線上觀看師生人數"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 text-sky-200 font-mono font-semibold"
            >
              <Users className="w-3.5 h-3.5 text-sky-400" />
              {stats.viewers.toLocaleString()}
            </span>
            <span
              title="累積校園榮譽應援星章"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 font-mono font-bold"
            >
              <Star className="w-3 h-3 fill-amber-300 text-amber-300" />
              {stats.cheerStarsTotal.toLocaleString()}
            </span>
          </div>
        </div>

        {/* 校園活力值進度條 */}
        <div>
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="flex items-center gap-1 font-semibold text-slate-200">
              <Flame
                className={`w-3.5 h-3.5 ${
                  isLowHype ? 'text-rose-400 animate-bounce' : 'text-amber-400'
                }`}
              />
              校園活力值 (Campus Energy)
            </span>
            <span
              className={`font-mono font-bold ${
                isLowHype ? 'text-rose-400 animate-pulse' : 'text-amber-300'
              }`}
            >
              {Math.round(stats.hype)}%
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-900 overflow-hidden border border-white/10">
            <div
              className={`h-full transition-all duration-300 ${
                isLowHype
                  ? 'bg-gradient-to-r from-rose-600 to-orange-500'
                  : 'bg-gradient-to-r from-red-500 via-amber-400 to-emerald-400'
              }`}
              style={{ width: `${Math.max(0, Math.min(100, stats.hype))}%` }}
            />
          </div>
        </div>
      </div>

      {/* 置頂校園榮譽應援卡橫幅 */}
      {activeCheerCard && (
        <div className="mx-3 mt-2.5 p-2.5 rounded-xl bg-gradient-to-r from-amber-500/30 via-red-500/25 to-amber-500/30 border border-amber-300/60 shadow-lg animate-pop-in">
          <div className="flex items-center justify-between text-xs font-extrabold text-amber-200">
            <span className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              {activeCheerCard.author} 送出榮譽應援！
            </span>
            <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 font-mono">
              +{activeCheerCard.stars} ⭐
            </span>
          </div>
          <p className="text-xs text-white mt-1 font-medium">{activeCheerCard.text}</p>
        </div>
      )}

      {/* 師生即時留言串 */}
      <div
        ref={scrollContainerRef}
        className="flex-1 min-h-[180px] overflow-y-auto px-3.5 py-2.5 space-y-2 chat-scroll"
      >
        {messages.map((msg) =>
          msg.isCheerCard ? (
            <div
              key={msg.id}
              className="rounded-xl overflow-hidden border border-amber-400/50 bg-amber-500/15 text-xs"
            >
              <div className="flex items-center justify-between px-2.5 py-1 bg-amber-500/30 font-bold text-amber-200">
                <span>🌟 {msg.author}</span>
                <span className="font-mono">+{msg.stars} ⭐ 應援星</span>
              </div>
              <p className="px-2.5 py-1.5 text-white">{msg.text}</p>
            </div>
          ) : (
            <div key={msg.id} className="text-xs leading-relaxed break-words">
              {msg.badge && (
                <span
                  className={`inline-block mr-1.5 px-1.5 py-0.2 rounded text-[10px] font-bold ${
                    msg.badge === '老師'
                      ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/30'
                      : msg.badge === '會長'
                      ? 'bg-amber-500/25 text-amber-300 border border-amber-400/30'
                      : msg.badge === '應援'
                      ? 'bg-rose-500/25 text-rose-200 border border-rose-400/30'
                      : 'bg-sky-500/20 text-sky-300'
                  }`}
                >
                  {msg.badge}
                </span>
              )}
              <span className="font-bold mr-1.5" style={{ color: msg.color }}>
                {msg.author}:
              </span>
              <span className="text-slate-200">{msg.text}</span>
            </div>
          )
        )}
      </div>

      {/* 校園正向互動快捷按鈕與留言框 */}
      <div className="p-3 bg-slate-900/75 border-t border-white/10 space-y-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onSendChat('👏👏👏 表現超棒！全場掌聲鼓勵！')}
            className="flex-1 flex items-center justify-center gap-1 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-400/30 text-[11px] font-semibold transition"
          >
            <ThumbsUp className="w-3 h-3 text-sky-300" />
            熱烈鼓掌
          </button>
          <button
            type="button"
            onClick={() => onSendChat('💪 JCMKEC 加油！活力一百分 ✌️')}
            className="flex-1 flex items-center justify-center gap-1 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-rose-200 border border-red-400/30 text-[11px] font-semibold transition"
          >
            <span>💪</span>
            加油打氣
          </button>
          <button
            type="button"
            onClick={() => onSendChat('送上校園榮譽應援星章！繼續保持陽光笑容 🌟', 50)}
            className="flex-1 flex items-center justify-center gap-1 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-400/40 text-[11px] font-semibold transition"
          >
            <Star className="w-3 h-3 fill-amber-300 text-amber-300" />
            應援 +50⭐
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="輸入正向鼓勵留言與台上互動..."
            maxLength={60}
            className="flex-1 px-3 py-1.5 rounded-xl bg-slate-950/90 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
          />
          <button
            type="submit"
            className="p-2 rounded-xl bg-gradient-to-r from-red-600 to-amber-500 text-white hover:opacity-95 transition"
            aria-label="發送留言"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>
    </aside>
  );
}
