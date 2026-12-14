import { ChallengeDefinition, HandGesture, TrackingFrame } from '@/types/tracking';
import { clamp } from '@/lib/motionFilter';

function evalGestureMatch(frame: TrackingFrame, target: HandGesture): number {
  const leftHit = frame.leftHand.visible && frame.leftHand.isRaised && frame.leftHand.gesture === target;
  const rightHit = frame.rightHand.visible && frame.rightHand.isRaised && frame.rightHand.gesture === target;
  if (leftHit || rightHit) return 1;
  const anyHandVisible =
    (frame.leftHand.visible && frame.leftHand.isRaised) ||
    (frame.rightHand.visible && frame.rightHand.isRaised);
  return anyHandVisible ? 0.42 : 0;
}

/**
 * JCMKEC 校園 VTuber 互動挑戰題庫（涵蓋手勢互動、表情挑戰與校園禮儀三大主題）
 */
export const CHALLENGES: ChallengeDefinition[] = [
  {
    id: 'peace_sign',
    title: '校園紀念照比 V！',
    subtitle: '伸出食指與中指對鏡頭比出勝利「✌️」手勢',
    icon: '✌️',
    category: '手勢互動',
    timeLimitSec: 10,
    holdDurationMs: 550,
    baseScore: 220,
    demoPose: 'peace_sign',
    evaluate: (frame) => evalGestureMatch(frame, 'peace'),
  },
  {
    id: 'thumbs_up',
    title: '給同學熱情比讚！',
    subtitle: '握拳並朝上豎起大拇指比出「👍」肯定手勢',
    icon: '👍',
    category: '手勢互動',
    timeLimitSec: 10,
    holdDurationMs: 550,
    baseScore: 220,
    demoPose: 'thumbs_up',
    evaluate: (frame) => evalGestureMatch(frame, 'thumbs_up'),
  },
  {
    id: 'ok_sign',
    title: '比出 OK 沒問題！',
    subtitle: '拇指與食指捏成圓圈、其餘三指伸直比出「👌」',
    icon: '👌',
    category: '手勢互動',
    timeLimitSec: 10,
    holdDurationMs: 550,
    baseScore: 230,
    demoPose: 'ok_sign',
    evaluate: (frame) => evalGestureMatch(frame, 'ok_sign'),
  },
  {
    id: 'fist_cheer',
    title: '熱血握拳喊加油！',
    subtitle: '舉起手握緊拳頭「✊」為全班同學打氣',
    icon: '✊',
    category: '手勢互動',
    timeLimitSec: 9,
    holdDurationMs: 550,
    baseScore: 190,
    demoPose: 'fist_cheer',
    evaluate: (frame) => evalGestureMatch(frame, 'fist'),
  },
  {
    id: 'both_hands_up',
    title: '雙手高舉全場歡呼！',
    subtitle: '同時將左右雙手舉進鏡頭畫面「🙌」帶動校園氣氛',
    icon: '🙌',
    category: '手勢互動',
    timeLimitSec: 10,
    holdDurationMs: 600,
    baseScore: 250,
    demoPose: 'both_hands_up',
    evaluate: (frame) => {
      const lUp = frame.leftHand.visible && frame.leftHand.isRaised;
      const rUp = frame.rightHand.visible && frame.rightHand.isRaised;
      if (lUp && rUp) return 1;
      if (lUp || rUp) return 0.5;
      return 0;
    },
  },
  {
    id: 'wave_hand',
    title: '熱情揮手打招呼！',
    subtitle: '舉起任一隻手左右揮揮「👋」向全校師生問好',
    icon: '👋',
    category: '校園禮儀',
    timeLimitSec: 10,
    holdDurationMs: 600,
    baseScore: 200,
    demoPose: 'wave_hand',
    evaluate: (frame, sens) => {
      const leftScore = frame.leftHand.visible
        ? (frame.leftHand.isRaised ? 0.45 : 0.2) + frame.leftHand.waveIntensity * 0.85
        : 0;
      const rightScore = frame.rightHand.visible
        ? (frame.rightHand.isRaised ? 0.45 : 0.2) + frame.rightHand.waveIntensity * 0.85
        : 0;
      const threshold = 0.62 / sens;
      return clamp(Math.max(leftScore, rightScore) / Math.max(0.25, threshold), 0, 1);
    },
  },
  {
    id: 'polite_nod',
    title: '禮貌點頭問聲好！',
    subtitle: '對著鏡頭輕輕點頭或低頭敬禮展現校園好禮貌',
    icon: '🙇',
    category: '校園禮儀',
    timeLimitSec: 9,
    holdDurationMs: 500,
    baseScore: 180,
    demoPose: 'polite_nod',
    evaluate: (frame, sens) => {
      const bowScore = Math.max(frame.nodIntensity, Math.max(0, -frame.head.pitch * 2.4));
      const threshold = 0.48 / sens;
      return clamp(bowScore / Math.max(0.2, threshold), 0, 1);
    },
  },
  {
    id: 'big_laugh',
    title: '陽光燦爛笑容 2 秒！',
    subtitle: '露出充滿朝氣的開朗笑容並維持 2 秒鐘',
    icon: '😄',
    category: '表情挑戰',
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
    id: 'wink_right',
    title: '活力眨右眼 Wink!',
    subtitle: '單獨閉上畫面右側眼睛（左眼保持張開）',
    icon: '😉',
    category: '表情挑戰',
    timeLimitSec: 9,
    holdDurationMs: 420,
    baseScore: 160,
    demoPose: 'wink_right',
    evaluate: (frame, sens) => {
      const diff = frame.expressions.blinkRight - frame.expressions.blinkLeft * 0.65;
      const threshold = 0.42 / sens;
      return clamp(diff / Math.max(0.18, threshold), 0, 1);
    },
  },
  {
    id: 'wink_left',
    title: '俏皮眨左眼 Wink!',
    subtitle: '單獨閉上畫面左側眼睛（右眼保持張開）',
    icon: '😜',
    category: '表情挑戰',
    timeLimitSec: 9,
    holdDurationMs: 420,
    baseScore: 160,
    demoPose: 'wink_left',
    evaluate: (frame, sens) => {
      const diff = frame.expressions.blinkLeft - frame.expressions.blinkRight * 0.65;
      const threshold = 0.42 / sens;
      return clamp(diff / Math.max(0.18, threshold), 0, 1);
    },
  },
  {
    id: 'mouth_open',
    title: '大聲朗讀「啊—！」',
    subtitle: '張大嘴巴練習清晰洪亮的校園廣播發聲',
    icon: '😲',
    category: '表情挑戰',
    timeLimitSec: 8,
    holdDurationMs: 520,
    baseScore: 140,
    demoPose: 'mouth_open',
    evaluate: (frame, sens) => {
      const threshold = 0.52 / sens;
      return clamp(frame.expressions.mouthOpen / Math.max(0.22, threshold), 0, 1);
    },
  },
  {
    id: 'tilt_left',
    title: '向左歪頭校園擺拍',
    subtitle: '把頭往畫面左邊輕輕傾斜擺出紀念照姿勢',
    icon: '🥰',
    category: '表情挑戰',
    timeLimitSec: 8,
    holdDurationMs: 520,
    baseScore: 150,
    demoPose: 'tilt_left',
    evaluate: (frame, sens) => {
      const tiltLeftAmount = Math.max(0, -frame.head.roll);
      const threshold = 0.22 / sens;
      return clamp(tiltLeftAmount / Math.max(0.1, threshold), 0, 1);
    },
  },
  {
    id: 'tilt_right',
    title: '向右歪頭元氣擺拍',
    subtitle: '把頭往畫面右邊輕輕傾斜展現親切笑容',
    icon: '✨',
    category: '表情挑戰',
    timeLimitSec: 8,
    holdDurationMs: 520,
    baseScore: 150,
    demoPose: 'tilt_right',
    evaluate: (frame, sens) => {
      const tiltRightAmount = Math.max(0, frame.head.roll);
      const threshold = 0.22 / sens;
      return clamp(tiltRightAmount / Math.max(0.1, threshold), 0, 1);
    },
  },
  {
    id: 'brow_up',
    title: '驚喜挑眉發現新知！',
    subtitle: '抬高眉毛做出恍然大悟的驚喜表情',
    icon: '🤩',
    category: '表情挑戰',
    timeLimitSec: 8,
    holdDurationMs: 500,
    baseScore: 160,
    demoPose: 'brow_up',
    evaluate: (frame, sens) => {
      const score = frame.expressions.browUp + frame.expressions.mouthOpen * 0.2;
      const threshold = 0.42 / sens;
      return clamp(score / Math.max(0.18, threshold), 0, 1);
    },
  },
];

export function pickNextChallenge(excludeId?: string, preferFirstPeace = false): ChallengeDefinition {
  if (preferFirstPeace) {
    return CHALLENGES[0]; // 首題預設體驗最受歡迎的「✌️ 校園紀念照比 V！」
  }
  const pool = excludeId ? CHALLENGES.filter((c) => c.id !== excludeId) : CHALLENGES;
  const idx = Math.floor(Math.random() * pool.length);
  return pool[idx] ?? CHALLENGES[0];
}
