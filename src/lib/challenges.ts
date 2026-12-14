import { ChallengeDefinition } from '@/types/tracking';
import { clamp } from '@/lib/motionFilter';

/**
 * 實況主挑戰模式題庫
 * 每道題目皆依據玩家設定的靈敏度（sensitivity: 0.6 ~ 1.6）動態調整達標門檻
 */
export const CHALLENGES: ChallengeDefinition[] = [
  {
    id: 'wink_right',
    title: '對鏡頭眨右眼 Wink!',
    subtitle: '單獨閉上畫面右側眼睛（左眼保持張開）',
    icon: '😉',
    timeLimitSec: 9,
    holdDurationMs: 420,
    baseScore: 150,
    demoPose: 'wink_right',
    evaluate: (frame, sens) => {
      const diff = frame.expressions.blinkRight - frame.expressions.blinkLeft * 0.65;
      const threshold = 0.42 / sens;
      return clamp(diff / Math.max(0.18, threshold), 0, 1);
    },
  },
  {
    id: 'wink_left',
    title: '對鏡頭眨左眼 Wink!',
    subtitle: '單獨閉上畫面左側眼睛（右眼保持張開）',
    icon: '😜',
    timeLimitSec: 9,
    holdDurationMs: 420,
    baseScore: 150,
    demoPose: 'wink_left',
    evaluate: (frame, sens) => {
      const diff = frame.expressions.blinkLeft - frame.expressions.blinkRight * 0.65;
      const threshold = 0.42 / sens;
      return clamp(diff / Math.max(0.18, threshold), 0, 1);
    },
  },
  {
    id: 'big_laugh',
    title: '燦爛大笑 2 秒！',
    subtitle: '嘴角上揚露出開心笑容並維持 2 秒鐘',
    icon: '😄',
    timeLimitSec: 10,
    holdDurationMs: 2000,
    baseScore: 260,
    demoPose: 'big_laugh',
    evaluate: (frame, sens) => {
      const smileScore = frame.expressions.mouthSmile + frame.expressions.mouthOpen * 0.25;
      const threshold = 0.48 / sens;
      return clamp(smileScore / Math.max(0.2, threshold), 0, 1);
    },
  },
  {
    id: 'mouth_open',
    title: '張大嘴巴「啊—！」',
    subtitle: '做出超驚訝的張大嘴巴表情',
    icon: '😲',
    timeLimitSec: 8,
    holdDurationMs: 550,
    baseScore: 130,
    demoPose: 'mouth_open',
    evaluate: (frame, sens) => {
      const threshold = 0.52 / sens;
      return clamp(frame.expressions.mouthOpen / Math.max(0.22, threshold), 0, 1);
    },
  },
  {
    id: 'tilt_left',
    title: '向左歪頭賣萌 ♡',
    subtitle: '把頭往畫面左邊輕輕傾斜',
    icon: '🥰',
    timeLimitSec: 8,
    holdDurationMs: 550,
    baseScore: 140,
    demoPose: 'tilt_left',
    evaluate: (frame, sens) => {
      const tiltLeftAmount = Math.max(0, -frame.head.roll);
      const threshold = 0.22 / sens;
      return clamp(tiltLeftAmount / Math.max(0.1, threshold), 0, 1);
    },
  },
  {
    id: 'tilt_right',
    title: '向右歪頭放電 ★',
    subtitle: '把頭往畫面右邊輕輕傾斜',
    icon: '✨',
    timeLimitSec: 8,
    holdDurationMs: 550,
    baseScore: 140,
    demoPose: 'tilt_right',
    evaluate: (frame, sens) => {
      const tiltRightAmount = Math.max(0, frame.head.roll);
      const threshold = 0.22 / sens;
      return clamp(tiltRightAmount / Math.max(0.1, threshold), 0, 1);
    },
  },
  {
    id: 'brow_up',
    title: '驚喜挑眉反應！',
    subtitle: '用力抬高眉毛做出驚喜神情',
    icon: '🤩',
    timeLimitSec: 8,
    holdDurationMs: 500,
    baseScore: 150,
    demoPose: 'brow_up',
    evaluate: (frame, sens) => {
      const score = frame.expressions.browUp + frame.expressions.mouthOpen * 0.2;
      const threshold = 0.42 / sens;
      return clamp(score / Math.max(0.18, threshold), 0, 1);
    },
  },
  {
    id: 'pucker',
    title: '嘟嘴飛吻啾咪～',
    subtitle: '嘟起嘴巴給聊天室觀眾一個飛吻',
    icon: '😘',
    timeLimitSec: 8,
    holdDurationMs: 500,
    baseScore: 160,
    demoPose: 'pucker',
    evaluate: (frame, sens) => {
      const threshold = 0.44 / sens;
      return clamp(frame.expressions.mouthPucker / Math.max(0.18, threshold), 0, 1);
    },
  },
  {
    id: 'wave_hand',
    title: '舉手揮揮打招呼！',
    subtitle: '在鏡頭前舉起任一隻手並左右揮動打招呼',
    icon: '👋',
    timeLimitSec: 10,
    holdDurationMs: 650,
    baseScore: 220,
    demoPose: 'wave_hand',
    evaluate: (frame, sens) => {
      const leftScore = frame.leftHand.visible
        ? (frame.leftHand.isRaised ? 0.45 : 0.2) + frame.leftHand.waveIntensity * 0.85
        : 0;
      const rightScore = frame.rightHand.visible
        ? (frame.rightHand.isRaised ? 0.45 : 0.2) + frame.rightHand.waveIntensity * 0.85
        : 0;
      const handBest = Math.max(leftScore, rightScore);
      const threshold = 0.65 / sens;
      return clamp(handBest / Math.max(0.25, threshold), 0, 1);
    },
  },
];

export function pickNextChallenge(excludeId?: string): ChallengeDefinition {
  const pool = excludeId ? CHALLENGES.filter((c) => c.id !== excludeId) : CHALLENGES;
  const idx = Math.floor(Math.random() * pool.length);
  return pool[idx] ?? CHALLENGES[0];
}
