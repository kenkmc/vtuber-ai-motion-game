export interface Point2D {
  x: number;
  y: number;
}

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export type HandGesture =
  | 'none'
  | 'open_palm'
  | 'wave'
  | 'peace'
  | 'thumbs_up'
  | 'ok_sign'
  | 'fist';

export type CampusSceneId = 'classroom' | 'auditorium' | 'starlight';

export interface FaceExpressions {
  /** 畫面左側眼睛閉合度 (鏡像模式下對應玩家左眼) 0 ~ 1 */
  blinkLeft: number;
  /** 畫面右側眼睛閉合度 (鏡像模式下對應玩家右眼) 0 ~ 1 */
  blinkRight: number;
  /** 張嘴程度 0 ~ 1 */
  mouthOpen: number;
  /** 微笑／大笑程度 0 ~ 1 */
  mouthSmile: number;
  /** 嘟嘴程度 0 ~ 1 */
  mouthPucker: number;
  /** 抬眉驚訝程度 0 ~ 1 */
  browUp: number;
  /** 皺眉程度 0 ~ 1 */
  browDown: number;
}

export interface HeadRotation {
  /** 點頭（上下）：正值抬頭、負值低頭（弧度） */
  pitch: number;
  /** 轉頭（左右）：正值朝畫面右轉、負值朝畫面左轉（弧度） */
  yaw: number;
  /** 歪頭（左右傾斜）：正值朝畫面右歪、負值朝畫面左歪（弧度） */
  roll: number;
}

export interface HandState {
  visible: boolean;
  /** 畫面正規化座標 (0~1, 已依鏡像設定校正) */
  wrist: Point3D;
  /** 手掌張開程度 0 ~ 1 */
  openness: number;
  /** 是否高舉手部（手腕進入畫面互動區） */
  isRaised: boolean;
  /** 揮手強度 0 ~ 1（由水平擺動速度累積計算） */
  waveIntensity: number;
  /** AI 辨識出的手勢類別（V字、比讚、OK、握拳、揮手、張開手掌） */
  gesture: HandGesture;
}

export interface TrackingFrame {
  hasFace: boolean;
  expressions: FaceExpressions;
  head: HeadRotation;
  headPosition: Point3D;
  /** 點頭動作累積強度 0 ~ 1 */
  nodIntensity: number;
  /** 畫面左側的手（鏡像模式下為玩家左手） */
  leftHand: HandState;
  /** 畫面右側的手（鏡像模式下為玩家右手） */
  rightHand: HandState;
  /** 除錯骨架預覽用臉部關鍵點（已依鏡像校正 0~1） */
  debugFacePoints: Point2D[];
  /** 除錯骨架預覽用手部關鍵點（每隻手 21 點，已依鏡像校正 0~1） */
  debugHandsPoints: Point2D[][];
  fps: number;
}

export type DemoPoseKey =
  | 'idle'
  | 'peace_sign'
  | 'thumbs_up'
  | 'ok_sign'
  | 'fist_cheer'
  | 'wave_hand'
  | 'both_hands_up'
  | 'polite_nod'
  | 'wink_left'
  | 'wink_right'
  | 'big_laugh'
  | 'mouth_open'
  | 'tilt_left'
  | 'tilt_right'
  | 'brow_up';

export type CameraStatus =
  | 'idle'
  | 'loading_model'
  | 'requesting_camera'
  | 'streaming'
  | 'denied'
  | 'no_device'
  | 'demo'
  | 'error';

export type AppMode = 'freecam' | 'game';

export type ChallengeId =
  | 'peace_sign'
  | 'thumbs_up'
  | 'ok_sign'
  | 'fist_cheer'
  | 'wave_hand'
  | 'both_hands_up'
  | 'polite_nod'
  | 'wink_right'
  | 'wink_left'
  | 'big_laugh'
  | 'mouth_open'
  | 'tilt_left'
  | 'tilt_right'
  | 'brow_up';

export interface ChallengeDefinition {
  id: ChallengeId;
  title: string;
  subtitle: string;
  icon: string;
  /** 任務分類標籤（例如：手勢互動／臉部表情／肢體禮儀） */
  category: '手勢互動' | '表情挑戰' | '校園禮儀';
  /** 單題限時（秒） */
  timeLimitSec: number;
  /** 需維持達標的毫秒數 */
  holdDurationMs: number;
  /** 基礎分數 */
  baseScore: number;
  /** 對應模擬模式的快捷鍵 */
  demoPose: DemoPoseKey;
  /** 回傳目前達成率 0 ~ 1 */
  evaluate: (frame: TrackingFrame, sensitivity: number) => number;
}

export interface ChatMessage {
  id: string;
  author: string;
  badge?: '老師' | '會長' | '班代' | '同學' | '應援';
  text: string;
  color: string;
  isCheerCard?: boolean;
  stars?: number;
  timestamp: number;
}

export interface GameStats {
  score: number;
  highScore: number;
  isNewRecord: boolean;
  combo: number;
  maxCombo: number;
  viewers: number;
  peakViewers: number;
  hype: number;
  completedCount: number;
  failedCount: number;
  cheerStarsTotal: number;
}
