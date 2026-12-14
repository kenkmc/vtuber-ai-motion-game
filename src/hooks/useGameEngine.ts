'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppMode,
  ChallengeDefinition,
  ChatMessage,
  GameStats,
  TrackingFrame,
} from '@/types/tracking';
import { CHALLENGES, pickNextChallenge } from '@/lib/challenges';
import { soundFX } from '@/lib/soundEffects';

const HIGH_SCORE_KEY = 'vtuber_live_high_score_v1';
const ROUND_DURATION_SEC = 75;

const CHAT_USERS = [
  { name: '星塵騎士_07', color: '#f472b6', badge: 'VIP' as const },
  { name: '抹茶拿鐵微糖', color: '#38bdf8', badge: 'FAN' as const },
  { name: '夜貓工程師', color: '#a78bfa', badge: undefined },
  { name: 'DD單推人', color: '#fbbf24', badge: 'VIP' as const },
  { name: '房管小幫手', color: '#34d399', badge: 'MOD' as const },
  { name: '貓耳控路過', color: '#fb7185', badge: 'FAN' as const },
  { name: '爆肝看台仔', color: '#60a5fa', badge: undefined },
  { name: '歐氣滿滿', color: '#facc15', badge: 'FAN' as const },
];

const AMBIENT_LINES = [
  '安安～今天模型好順喔！',
  '這 3D 動捕也太即時了吧 ✨',
  '主播今天耳機發光超可愛！',
  '前排卡位報到 👋',
  '888888888',
  '老婆今天營業狀態滿分 ♡',
  '轉頭跟眨眼好自然喔！',
  '待會要挑戰幾連擊？🔥',
];

const SUCCESS_LINES = [
  '太神啦！！心臟爆擊 💘',
  '剛剛那個表情我截圖了！！',
  '超可愛啊啊啊 888888',
  '反應神速！這就是職業偶像嗎 ✨',
  '聊天室暴動啦 🔥🔥🔥',
  'AWSL 這波營業給滿分！',
  '連擊停不下來！！',
];

const FAIL_LINES = [
  '草 主播突然卡住了嗎 www',
  '差一點點！加油加油 💪',
  '沒關係呆呆的也很可愛 XD',
  '鏡頭前手忙腳亂哈哈哈',
  '熱度掉啦～下一題討回來！',
];

const SUPERCHAT_LINES = [
  '這波連擊太精彩了，拿去買好喝的奶茶！',
  '謝謝主播帶來這麼棒的互動神回 💎',
  '單推一輩子！剛剛的表情價值連城！',
  '全場刷起來！衝破最高觀看紀錄吧 🚀',
];

function randomItem<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export type GamePhase = 'ready' | 'playing' | 'result';

export interface FeedbackBanner {
  id: number;
  type: 'success' | 'fail';
  text: string;
  subtext: string;
}

interface UseGameEngineOptions {
  mode: AppMode;
  trackingRef: React.MutableRefObject<TrackingFrame>;
  sensitivity: number;
}

export function useGameEngine({ mode, trackingRef, sensitivity }: UseGameEngineOptions) {
  const [gamePhase, setGamePhase] = useState<GamePhase>('ready');
  const [currentChallenge, setCurrentChallenge] = useState<ChallengeDefinition>(CHALLENGES[0]);
  const [roundTimeLeft, setRoundTimeLeft] = useState<number>(ROUND_DURATION_SEC);
  const [taskTimeLeft, setTaskTimeLeft] = useState<number>(CHALLENGES[0].timeLimitSec);
  const [matchRatio, setMatchRatio] = useState<number>(0);
  const [holdProgress, setHoldProgress] = useState<number>(0);
  const [burstSeed, setBurstSeed] = useState<number>(0);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);
  const [activeSuperChat, setActiveSuperChat] = useState<ChatMessage | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome-1',
      author: '房管小幫手',
      badge: 'MOD',
      color: '#34d399',
      text: '歡迎來到 AI VTuber 虛擬直播間！開啟鏡頭或模擬模式即可開始互動 🎉',
      timestamp: Date.now(),
    },
    {
      id: 'welcome-2',
      author: 'DD單推人',
      badge: 'VIP',
      color: '#fbbf24',
      text: '切換到「挑戰遊戲模式」完成觀眾指定表情，衝高直播熱度跟抖內吧！',
      timestamp: Date.now(),
    },
  ]);

  const [stats, setStats] = useState<GameStats>({
    score: 0,
    highScore: 0,
    isNewRecord: false,
    combo: 0,
    maxCombo: 0,
    viewers: 148,
    peakViewers: 148,
    hype: 65,
    completedCount: 0,
    failedCount: 0,
    donationsTotal: 0,
  });

  // 讀取本地歷史最高分
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const saved = Number(window.localStorage.getItem(HIGH_SCORE_KEY) || '0');
    if (!Number.isNaN(saved) && saved > 0) {
      setStats((prev) => ({ ...prev, highScore: saved }));
    }
  }, []);

  const appendChat = useCallback((msg: Omit<ChatMessage, 'id' | 'timestamp'>) => {
    const newMsg: ChatMessage = {
      ...msg,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
    };
    setMessages((prev) => [...prev.slice(-48), newMsg]);
    if (newMsg.isSuperChat) {
      setActiveSuperChat(newMsg);
    }
  }, []);

  /** 玩家或觀眾手動發送彈幕／模擬抖內 */
  const sendUserChat = useCallback(
    (text: string, asSuperChatAmount?: number) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      if (asSuperChatAmount) {
        soundFX.playSuperChat();
        appendChat({
          author: '熱血觀眾_你',
          badge: 'SC',
          color: '#fde047',
          text: trimmed,
          isSuperChat: true,
          amount: asSuperChatAmount,
        });
        setStats((prev) => ({
          ...prev,
          hype: Math.min(100, prev.hype + 10),
          donationsTotal: prev.donationsTotal + asSuperChatAmount,
          viewers: prev.viewers + 25,
          peakViewers: Math.max(prev.peakViewers, prev.viewers + 25),
        }));
      } else {
        appendChat({
          author: '直播間觀眾',
          badge: 'FAN',
          color: '#38bdf8',
          text: trimmed,
        });
      }
    },
    [appendChat]
  );

  // 背景常駐隨機彈幕（營造熱鬧實況感）
  useEffect(() => {
    const intervalMs = mode === 'game' && gamePhase === 'playing' ? 2400 : 4200;
    const timer = window.setInterval(() => {
      const u = randomItem(CHAT_USERS);
      appendChat({
        author: u.name,
        badge: u.badge,
        color: u.color,
        text: randomItem(AMBIENT_LINES),
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [appendChat, gamePhase, mode]);

  // 自動清除置頂 SuperChat 橫幅
  useEffect(() => {
    if (!activeSuperChat) return;
    const t = window.setTimeout(() => {
      setActiveSuperChat(null);
    }, 4500);
    return () => window.clearTimeout(t);
  }, [activeSuperChat]);

  const finishGame = useCallback((finalStats: GameStats) => {
    let best = finalStats.highScore;
    let isNew = false;
    if (finalStats.score > best) {
      best = finalStats.score;
      isNew = true;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(HIGH_SCORE_KEY, String(best));
      }
    }
    setStats({
      ...finalStats,
      highScore: best,
      isNewRecord: isNew,
    });
    setGamePhase('result');
    soundFX.playGameOver(finalStats.score >= 1200);
  }, []);

  /** 開始新一局實況主挑戰 */
  const startGame = useCallback(() => {
    const first = pickNextChallenge();
    const savedHigh =
      typeof window !== 'undefined'
        ? Number(window.localStorage.getItem(HIGH_SCORE_KEY) || '0') || 0
        : 0;

    setCurrentChallenge(first);
    setRoundTimeLeft(ROUND_DURATION_SEC);
    setTaskTimeLeft(first.timeLimitSec);
    setMatchRatio(0);
    setHoldProgress(0);
    setFeedback(null);
    setStats({
      score: 0,
      highScore: savedHigh,
      isNewRecord: false,
      combo: 0,
      maxCombo: 0,
      viewers: 200,
      peakViewers: 200,
      hype: 70,
      completedCount: 0,
      failedCount: 0,
      donationsTotal: 0,
    });
    setGamePhase('playing');
    soundFX.playGameStart();
    appendChat({
      author: '房管小幫手',
      badge: 'MOD',
      color: '#34d399',
      text: '🔥 實況主限時挑戰正式開播！跟隨指令做出表情與動作衝高熱度吧！',
    });
  }, [appendChat]);

  // 切換回自由模式時重設挑戰階段
  useEffect(() => {
    if (mode === 'freecam' && gamePhase === 'playing') {
      setGamePhase('ready');
    }
  }, [mode, gamePhase]);

  // Refs 供高頻計時迴圈安全存取最新狀態
  const stateRef = useRef({
    currentChallenge,
    roundTimeLeft,
    taskTimeLeft,
    holdMs: 0,
    stats,
    sensitivity,
    lastTickSec: -1,
    cooldownUntil: 0,
  });

  useEffect(() => {
    stateRef.current.currentChallenge = currentChallenge;
    stateRef.current.stats = stats;
    stateRef.current.sensitivity = sensitivity;
  }, [currentChallenge, stats, sensitivity]);

  /** 手動跳過當前挑戰題目（微扣熱度，避免個別表情不便操作卡關） */
  const skipChallenge = useCallback(() => {
    if (gamePhase !== 'playing') return;
    const next = pickNextChallenge(stateRef.current.currentChallenge.id);
    stateRef.current.holdMs = 0;
    stateRef.current.taskTimeLeft = next.timeLimitSec;
    stateRef.current.lastTickSec = -1;
    setCurrentChallenge(next);
    setTaskTimeLeft(next.timeLimitSec);
    setHoldProgress(0);
    setStats((prev) => ({
      ...prev,
      combo: 0,
      hype: Math.max(5, prev.hype - 8),
    }));
  }, [gamePhase]);

  /** 挑戰模式核心即時判定迴圈 */
  useEffect(() => {
    if (mode !== 'game' || gamePhase !== 'playing') return;

    stateRef.current.roundTimeLeft = ROUND_DURATION_SEC;
    stateRef.current.taskTimeLeft = stateRef.current.currentChallenge.timeLimitSec;
    stateRef.current.holdMs = 0;
    stateRef.current.lastTickSec = -1;
    stateRef.current.cooldownUntil = 0;

    let lastTime = performance.now();
    let uiSyncAcc = 0;
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.1, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const s = stateRef.current;

      // 全場倒數
      s.roundTimeLeft = Math.max(0, s.roundTimeLeft - dt);
      if (s.roundTimeLeft <= 0) {
        setRoundTimeLeft(0);
        finishGame(s.stats);
        return;
      }

      // 換題短暫過場冷卻
      if (now < s.cooldownUntil) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      // 單題倒數與最後 3 秒音效提示
      s.taskTimeLeft = Math.max(0, s.taskTimeLeft - dt);
      const ceilTaskSec = Math.ceil(s.taskTimeLeft);
      if (ceilTaskSec <= 3 && ceilTaskSec >= 1 && ceilTaskSec !== s.lastTickSec) {
        s.lastTickSec = ceilTaskSec;
        soundFX.playTick(ceilTaskSec === 1);
      }

      // 評估當前幀表情／動作吻合度
      const ratio = s.currentChallenge.evaluate(trackingRef.current, s.sensitivity);
      if (ratio >= 0.9) {
        s.holdMs += dt * 1000;
      } else {
        // 寬容衰減：短暫眨眼或微晃不會瞬間歸零
        s.holdMs = Math.max(0, s.holdMs - dt * 550);
      }

      const holdPct = Math.min(1, s.holdMs / s.currentChallenge.holdDurationMs);

      // 判定成功！
      if (holdPct >= 1) {
        const newCombo = s.stats.combo + 1;
        const mult = 1 + (newCombo - 1) * 0.25;
        const gained = Math.round(s.currentChallenge.baseScore * mult);
        const viewerGain = Math.round(38 + newCombo * 26 + Math.random() * 20);
        const newViewers = s.stats.viewers + viewerGain;
        const newHype = Math.min(100, s.stats.hype + 12);

        let scAmount = 0;
        if (newCombo >= 2 && newCombo % 2 === 0) {
          scAmount = newCombo >= 6 ? 1500 : newCombo >= 4 ? 750 : 300;
        }

        const updatedStats: GameStats = {
          ...s.stats,
          score: s.stats.score + gained,
          combo: newCombo,
          maxCombo: Math.max(s.stats.maxCombo, newCombo),
          viewers: newViewers,
          peakViewers: Math.max(s.stats.peakViewers, newViewers),
          hype: newHype,
          completedCount: s.stats.completedCount + 1,
          donationsTotal: s.stats.donationsTotal + scAmount,
        };

        s.stats = updatedStats;
        setStats(updatedStats);
        setBurstSeed((b) => b + 1);
        soundFX.playSuccess(newCombo);

        setFeedback({
          id: Date.now(),
          type: 'success',
          text: `PERFECT! +${gained}`,
          subtext: newCombo >= 2 ? `🔥 ${newCombo}x COMBO 連擊加成！` : '觀眾好感度大幅提升！',
        });

        // 聊天室歡呼與抖內特效
        const cheerUser = randomItem(CHAT_USERS);
        appendChat({
          author: cheerUser.name,
          badge: cheerUser.badge,
          color: cheerUser.color,
          text: randomItem(SUCCESS_LINES),
        });

        if (scAmount > 0) {
          soundFX.playSuperChat();
          const donor = randomItem(CHAT_USERS);
          appendChat({
            author: donor.name,
            badge: 'SC',
            color: '#fde047',
            text: randomItem(SUPERCHAT_LINES),
            isSuperChat: true,
            amount: scAmount,
          });
        }

        // 切換下一題
        const nextTask = pickNextChallenge(s.currentChallenge.id);
        s.currentChallenge = nextTask;
        s.taskTimeLeft = nextTask.timeLimitSec;
        s.holdMs = 0;
        s.lastTickSec = -1;
        s.cooldownUntil = now + 450;

        setCurrentChallenge(nextTask);
        setTaskTimeLeft(nextTask.timeLimitSec);
        setMatchRatio(0);
        setHoldProgress(0);
        rafId = requestAnimationFrame(tick);
        return;
      }

      // 判定超時失敗
      if (s.taskTimeLeft <= 0) {
        const newHype = Math.max(0, s.stats.hype - 18);
        const newViewers = Math.max(60, Math.round(s.stats.viewers * 0.9));
        const updatedStats: GameStats = {
          ...s.stats,
          combo: 0,
          hype: newHype,
          viewers: newViewers,
          failedCount: s.stats.failedCount + 1,
        };

        s.stats = updatedStats;
        setStats(updatedStats);
        soundFX.playFail();

        setFeedback({
          id: Date.now(),
          type: 'fail',
          text: 'MISS! 超時未達標',
          subtext: '熱度 -18% • Combo 中斷',
        });

        const teaseUser = randomItem(CHAT_USERS);
        appendChat({
          author: teaseUser.name,
          badge: teaseUser.badge,
          color: teaseUser.color,
          text: randomItem(FAIL_LINES),
        });

        if (newHype <= 0) {
          finishGame(updatedStats);
          return;
        }

        const nextTask = pickNextChallenge(s.currentChallenge.id);
        s.currentChallenge = nextTask;
        s.taskTimeLeft = nextTask.timeLimitSec;
        s.holdMs = 0;
        s.lastTickSec = -1;
        s.cooldownUntil = now + 450;

        setCurrentChallenge(nextTask);
        setTaskTimeLeft(nextTask.timeLimitSec);
        setMatchRatio(0);
        setHoldProgress(0);
        rafId = requestAnimationFrame(tick);
        return;
      }

      // 每 50ms (~20Hz) 同步進度條 UI，兼顧絲滑視覺與低渲染負擔
      uiSyncAcc += dt;
      if (uiSyncAcc >= 0.05) {
        uiSyncAcc = 0;
        setRoundTimeLeft(s.roundTimeLeft);
        setTaskTimeLeft(s.taskTimeLeft);
        setMatchRatio(ratio);
        setHoldProgress(holdPct);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [appendChat, finishGame, gamePhase, mode, trackingRef]);

  return {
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
  };
}
