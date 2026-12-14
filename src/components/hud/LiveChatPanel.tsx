'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Flame, Gift, Heart, MessageSquareHeart, Send, Users } from 'lucide-react';
import { ChatMessage, GameStats } from '@/types/tracking';

interface LiveChatPanelProps {
  messages: ChatMessage[];
  activeSuperChat: ChatMessage | null;
  stats: GameStats;
  onSendChat: (text: string, superChatAmount?: number) => void;
}

export default function LiveChatPanel({
  messages,
  activeSuperChat,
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
    <aside className="flex flex-col h-full rounded-2xl bg-slate-950/80 backdrop-blur-xl border border-white/15 shadow-2xl overflow-hidden">
      {/* 直播間數據頂欄 */}
      <div className="p-3.5 bg-gradient-to-r from-fuchsia-950/50 via-slate-900/60 to-cyan-950/50 border-b border-white/10 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-rose-600 text-[11px] font-extrabold tracking-wider text-white shadow shadow-rose-600/40">
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
              LIVE
            </span>
            <span className="text-xs font-bold text-slate-100">虛擬直播聊天室</span>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 text-cyan-200 font-mono font-semibold">
              <Users className="w-3.5 h-3.5 text-cyan-400" />
              {stats.viewers.toLocaleString()}
            </span>
            {stats.donationsTotal > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 font-mono font-bold">
                NT$ {stats.donationsTotal.toLocaleString()}
              </span>
            )}
          </div>
        </div>

        {/* 直播熱度值進度條 */}
        <div>
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="flex items-center gap-1 font-semibold text-slate-200">
              <Flame
                className={`w-3.5 h-3.5 ${
                  isLowHype ? 'text-rose-400 animate-bounce' : 'text-fuchsia-400'
                }`}
              />
              直播間熱度值 (Hype)
            </span>
            <span
              className={`font-mono font-bold ${
                isLowHype ? 'text-rose-400 animate-pulse' : 'text-fuchsia-300'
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
                  : 'bg-gradient-to-r from-fuchsia-500 via-pink-500 to-amber-400'
              }`}
              style={{ width: `${Math.max(0, Math.min(100, stats.hype))}%` }}
            />
          </div>
        </div>
      </div>

      {/* 置頂 SuperChat 抖內特效橫幅 */}
      {activeSuperChat && (
        <div className="mx-3 mt-2.5 p-2.5 rounded-xl bg-gradient-to-r from-amber-500/30 via-pink-500/30 to-purple-600/30 border border-amber-300/60 shadow-lg animate-pop-in">
          <div className="flex items-center justify-between text-xs font-extrabold text-amber-200">
            <span className="flex items-center gap-1.5">
              <Gift className="w-3.5 h-3.5 text-amber-300" />
              {activeSuperChat.author} 抖內了 SuperChat!
            </span>
            <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 font-mono">
              NT$ {activeSuperChat.amount?.toLocaleString()}
            </span>
          </div>
          <p className="text-xs text-white mt-1 font-medium">{activeSuperChat.text}</p>
        </div>
      )}

      {/* 即時彈幕訊息串 */}
      <div
        ref={scrollContainerRef}
        className="flex-1 min-h-[180px] overflow-y-auto px-3.5 py-2.5 space-y-2 chat-scroll"
      >
        {messages.map((msg) =>
          msg.isSuperChat ? (
            <div
              key={msg.id}
              className="rounded-xl overflow-hidden border border-amber-400/50 bg-amber-500/15 text-xs"
            >
              <div className="flex items-center justify-between px-2.5 py-1 bg-amber-500/30 font-bold text-amber-200">
                <span>💎 {msg.author}</span>
                <span className="font-mono">NT$ {msg.amount?.toLocaleString()}</span>
              </div>
              <p className="px-2.5 py-1.5 text-white">{msg.text}</p>
            </div>
          ) : (
            <div key={msg.id} className="text-xs leading-relaxed break-words">
              {msg.badge && (
                <span
                  className={`inline-block mr-1.5 px-1.5 py-0.2 rounded text-[10px] font-bold ${
                    msg.badge === 'MOD'
                      ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/30'
                      : msg.badge === 'VIP'
                      ? 'bg-fuchsia-500/25 text-fuchsia-300 border border-fuchsia-400/30'
                      : 'bg-cyan-500/20 text-cyan-300'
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

      {/* 快捷應援與留言輸入框 */}
      <div className="p-3 bg-slate-900/70 border-t border-white/10 space-y-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onSendChat('❤️❤️❤️ 主播超可愛！！')}
            className="flex-1 flex items-center justify-center gap-1 py-1 rounded-lg bg-pink-500/20 hover:bg-pink-500/30 text-pink-200 border border-pink-400/30 text-[11px] font-semibold transition"
          >
            <Heart className="w-3 h-3 fill-pink-400 text-pink-400" />
            刷愛心
          </button>
          <button
            type="button"
            onClick={() => onSendChat('88888888 太神啦 🔥')}
            className="flex-1 flex items-center justify-center gap-1 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/30 text-[11px] font-semibold transition"
          >
            <MessageSquareHeart className="w-3 h-3 text-cyan-300" />
            刷 888
          </button>
          <button
            type="button"
            onClick={() => onSendChat('支持神回直播！拿去買下午茶 ✨', 300)}
            className="flex-1 flex items-center justify-center gap-1 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-400/40 text-[11px] font-semibold transition"
          >
            <Gift className="w-3 h-3 text-amber-300" />
            抖內 $300
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="在聊天室發送彈幕互動..."
            maxLength={60}
            className="flex-1 px-3 py-1.5 rounded-xl bg-slate-950/90 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-fuchsia-400"
          />
          <button
            type="submit"
            className="p-2 rounded-xl bg-gradient-to-r from-fuchsia-500 to-cyan-500 text-white hover:opacity-95 transition"
            aria-label="發送彈幕"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>
    </aside>
  );
}
