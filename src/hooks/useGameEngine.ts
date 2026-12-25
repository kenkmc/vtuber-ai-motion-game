'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppMode,
  BodyTrackingMode,
  ChallengeDefinition,
  ChatMessage,
  GameStats,
  TrackingFrame,
} from '@/types/tracking';
import { CHALLENGES, pickNextChallenge } from '@/lib/challenges';
import { soundFX } from '@/lib/soundEffects';

const HIGH_SCORE_KEY = 'jcmkec_campus_vtuber_high_score_v1';
const ROUND_DURATION_SEC = 75;

const CAMPUS_USERS = [
  { name: '陳老師 (班導)', color: '#34d399', badge: '老師' as const },
  { name: '學生會長_曉彤', color: '#f59e0b', badge: '會長' as const },
  { name: '班長子軒', color: '#38bdf8', badge: '班代' as const },
  { name: '體育股長阿杰', color: '#fb7185', badge: '同學' as const },
  { name: '資訊社小宇', color: '#a78bfa', badge: '同學' as const },
  { name: '校園小記者', color: '#facc15', badge: '班代' as const },
  { name: '啦啦隊長心怡', color: '#f472b6', badge: '應援' as const },
  { name: '值日生家豪', color: '#60a5fa', badge: '同學' as const },
];

const AMBIENT_LINES = [
  '大家早安！今天 JCMKEC 運動服超有朝氣 ✨',
  '試試看對鏡頭比個 V 字手勢 ✌️ 角色手指也會跟著比 V 喔！',
  '開放日 AI 動捕攤位超熱鬧！歡迎同學上台體驗 🎉',
  '教室黑板場景好親切喔 🏫',
  '豎起大拇指 👍 或比 OK 👌 都能即時偵測！',
  '男女同學兩套 JCMKEC 校服都好還原！',
  '雙手一起舉起來還會雙手歡呼 🙌',
  '準備好挑戰今日校園人氣王了嗎？💪',
];

const SUCCESS_LINES = [
  '太標準啦！！全班掌聲鼓勵 👏👏👏',
  '剛剛那個手勢跟表情超陽光 ✨',
  '反應超快！不愧是 JCMKEC 最佳主持人 🌟',
  '動作一百分！台下同學都在歡呼 🎉',
  '連擊氣勢停不下來 🔥🔥🔥',
  '超有精神！校園活力值破表啦 💯',
  '拍得超棒，這張可以直接放校刊封面了 📸',
];

const FAIL_LINES = [
  '差一點點！手舉到胸口或臉旁更容易被鏡頭捕捉喔 💡',
  '沒關係深呼吸，下一題追回來 💪',
  '全班幫你加油！再試一次一定行 ✨',
  '注意光線充足，動作稍微停住半秒就能過關囉！',
];

const CHEER_CARD_LINES = [
  '表現太精彩了！代表學生會送上榮譽應援星章 🌟',
  '活力滿分、笑容超親切，全班同學為你集氣喝采！',
  '校園開放日最佳親善大使非你莫屬 🏆',
  '連擊大成功！繼續保持這股陽光朝氣衝破紀錄吧 🚀',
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
  bodyMode?: BodyTrackingMode;
  duetMode?: boolean;
  trackingRef: React.MutableRefObject<TrackingFrame>;
  secondTrackingRef?: React.MutableRefObject<TrackingFrame>;
  sensitivity: number;
}

export function useGameEngine({
  mode,
  bodyMode = 'half',
  duetMode = false,
  trackingRef,
  secondTrackingRef,
  sensitivity,
}: UseGameEngineOptions) {
  const [gamePhase, setGamePhase] = useState<GamePhase>('ready');
  const [currentChallenge, setCurrentChallenge] = useState<ChallengeDefinition>(CHALLENGES[0]);
  const [roundTimeLeft, setRoundTimeLeft] = useState<number>(ROUND_DURATION_SEC);
  const [taskTimeLeft, setTaskTimeLeft] = useState<number>(CHALLENGES[0].timeLimitSec);
  const [matchRatio, setMatchRatio] = useState<number>(0);
  const [holdProgress, setHoldProgress] = useState<number>(0);
  const [burstSeed, setBurstSeed] = useState<number>(0);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);
  const [activeCheerCard, setActiveCheerCard] = useState<ChatMessage | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome-1',
      author: '陳老師 (班導)',
      badge: '老師',
      color: '#34d399',
      text: '歡迎來到 JCMKEC 校園 VTuber 互動廣播台！開啟鏡頭即可體驗表情與 V 字／比讚／OK 手勢捕捉 🎉',
      timestamp: Date.now(),
    },
    {
      id: 'welcome-2',
      author: '學生會長_曉彤',
      badge: '會長',
      color: '#f59e0b',
      text: '點擊「開始校園挑戰」完成指定手勢與禮儀任務，收集全校榮譽應援星章吧 🌟',
      timestamp: Date.now(),
    },
  ]);

  const [stats, setStats] = useState<GameStats>({
    score: 0,
    highScore: 0,
    isNewRecord: false,
    combo: 0,
    maxCombo: 0,
    viewers: 68,
    peakViewers: 68,
    hype: 75,
    completedCount: 0,
    failedCount: 0,
    cheerStarsTotal: 0,
  });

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
    if (newMsg.isCheerCard) {
      setActiveCheerCard(newMsg);
    }
  }, []);

  const sendUserChat = useCallback(
    (text: string, cheerStars?: number) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      if (cheerStars) {
        soundFX.playSuperChat();
        appendChat({
          author: '現場師生應援',
          badge: '應援',
          color: '#fde047',
          text: trimmed,
          isCheerCard: true,
          stars: cheerStars,
        });
        setStats((prev) => ({
          ...prev,
          hype: Math.min(100, prev.hype + 10),
          cheerStarsTotal: prev.cheerStarsTotal + cheerStars,
          viewers: prev.viewers + 12,
          peakViewers: Math.max(prev.peakViewers, prev.viewers + 12),
        }));
      } else {
        appendChat({
          author: '現場同學',
          badge: '同學',
          color: '#38bdf8',
          text: trimmed,
        });
      }
    },
    [appendChat]
  );

  // 已停用自動假留言計時器，避免無謂背景重繪並維持純淨全寬舞台效能

  useEffect(() => {
    if (!activeCheerCard) return;
    const t = window.setTimeout(() => {
      setActiveCheerCard(null);
    }, 4500);
    return () => window.clearTimeout(t);
  }, [activeCheerCard]);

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

  const bodyModeRef = useRef<BodyTrackingMode>(bodyMode);
  const duetModeRef = useRef<boolean>(duetMode);
  useEffect(() => {
    bodyModeRef.current = bodyMode;
  }, [bodyMode]);
  useEffect(() => {
    duetModeRef.current = duetMode;
  }, [duetMode]);

  const startGame = useCallback(() => {
    const first = pickNextChallenge(undefined, true, bodyModeRef.current);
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
      viewers: 85,
      peakViewers: 85,
      hype: 75,
      completedCount: 0,
      failedCount: 0,
      cheerStarsTotal: 0,
    });
    setGamePhase('playing');
    soundFX.playGameStart();
    appendChat({
      author: '陳老師 (班導)',
      badge: '老師',
      color: '#34d399',
      text: '🔔 JCMKEC 校園互動挑戰開始！跟著畫面提示比出手勢與陽光表情吧！',
    });
  }, [appendChat]);

  useEffect(() => {
    if (mode === 'freecam' && gamePhase === 'playing') {
      setGamePhase('ready');
    }
  }, [mode, gamePhase]);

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

  const skipChallenge = useCallback(() => {
    if (gamePhase !== 'playing') return;
    const next = pickNextChallenge(
      stateRef.current.currentChallenge.id,
      false,
      bodyModeRef.current
    );
    stateRef.current.currentChallenge = next;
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

  // 若遊戲中途從「全身」切回「半身」且當前題目需全身，自動無懲罰換成半身題目
  useEffect(() => {
    if (gamePhase === 'playing' && bodyMode === 'half' && currentChallenge.requiresFullBody) {
      const replacement = pickNextChallenge(currentChallenge.id, false, 'half');
      stateRef.current.currentChallenge = replacement;
      stateRef.current.holdMs = 0;
      stateRef.current.taskTimeLeft = replacement.timeLimitSec;
      stateRef.current.lastTickSec = -1;
      setCurrentChallenge(replacement);
      setTaskTimeLeft(replacement.timeLimitSec);
      setHoldProgress(0);
    }
  }, [bodyMode, currentChallenge, gamePhase]);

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

      s.roundTimeLeft = Math.max(0, s.roundTimeLeft - dt);
      if (s.roundTimeLeft <= 0) {
        setRoundTimeLeft(0);
        finishGame(s.stats);
        return;
      }

      if (now < s.cooldownUntil) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      s.taskTimeLeft = Math.max(0, s.taskTimeLeft - dt);
      const ceilTaskSec = Math.ceil(s.taskTimeLeft);
      if (ceilTaskSec <= 3 && ceilTaskSec >= 1 && ceilTaskSec !== s.lastTickSec) {
        s.lastTickSec = ceilTaskSec;
        soundFX.playTick(ceilTaskSec === 1);
      }

      const p1Ratio = s.currentChallenge.evaluate(trackingRef.current, s.sensitivity);
      const p2Ratio =
        duetModeRef.current && secondTrackingRef
          ? s.currentChallenge.evaluate(secondTrackingRef.current, s.sensitivity)
          : 0;
      const ratio = Math.max(p1Ratio, p2Ratio);
      if (ratio >= 0.9) {
        s.holdMs += dt * 1000;
      } else {
        s.holdMs = Math.max(0, s.holdMs - dt * 550);
      }

      const holdPct = Math.min(1, s.holdMs / s.currentChallenge.holdDurationMs);

      if (holdPct >= 1) {
        const newCombo = s.stats.combo + 1;
        const mult = 1 + (newCombo - 1) * 0.25;
        const gained = Math.round(s.currentChallenge.baseScore * mult);
        const viewerGain = Math.round(18 + newCombo * 14 + Math.random() * 12);
        const newViewers = s.stats.viewers + viewerGain;
        const newHype = Math.min(100, s.stats.hype + 12);

        let bonusStars = 10;
        let sendCard = false;
        if (newCombo >= 2 && newCombo % 2 === 0) {
          bonusStars = newCombo >= 6 ? 100 : newCombo >= 4 ? 60 : 30;
          sendCard = true;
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
          cheerStarsTotal: s.stats.cheerStarsTotal + bonusStars,
        };

        s.stats = updatedStats;
        setStats(updatedStats);
        setBurstSeed((b) => b + 1);
        soundFX.playSuccess(newCombo);

        setFeedback({
          id: Date.now(),
          type: 'success',
          text: `太棒了! +${gained} 分`,
          subtext:
            newCombo >= 2
              ? `🔥 ${newCombo}x 連擊 • 獲得 +${bonusStars} ⭐ 應援星！`
              : '校園活力值大幅提升！',
        });

        const cheerUser = randomItem(CAMPUS_USERS);
        appendChat({
          author: cheerUser.name,
          badge: cheerUser.badge,
          color: cheerUser.color,
          text: randomItem(SUCCESS_LINES),
        });

        if (sendCard) {
          soundFX.playSuperChat();
          const sender = randomItem(CAMPUS_USERS);
          appendChat({
            author: sender.name,
            badge: '應援',
            color: '#fde047',
            text: randomItem(CHEER_CARD_LINES),
            isCheerCard: true,
            stars: bonusStars,
          });
        }

        const nextTask = pickNextChallenge(s.currentChallenge.id, false, bodyModeRef.current);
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

      if (s.taskTimeLeft <= 0) {
        const newHype = Math.max(0, s.stats.hype - 16);
        const newViewers = Math.max(40, Math.round(s.stats.viewers * 0.92));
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
          text: '時間到！再接再厲',
          subtext: '活力值 -16% • 連擊重新計算',
        });

        const encourageUser = randomItem(CAMPUS_USERS);
        appendChat({
          author: encourageUser.name,
          badge: encourageUser.badge,
          color: encourageUser.color,
          text: randomItem(FAIL_LINES),
        });

        if (newHype <= 0) {
          finishGame(updatedStats);
          return;
        }

        const nextTask = pickNextChallenge(s.currentChallenge.id, false, bodyModeRef.current);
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
    activeCheerCard,
    messages,
    stats,
    startGame,
    skipChallenge,
    sendUserChat,
  };
}
