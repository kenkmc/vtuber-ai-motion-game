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
  | 'fist'
  | 'point'
  | 'rock'
  | 'call_me';

export type CampusSceneId = 'classroom' | 'auditorium' | 'starlight' | 'greenscreen';

export type BodyTrackingMode = 'half' | 'full';

export type VoiceEffectId =
  | 'normal'
  | 'anime_high'
  | 'senior_deep'
  | 'auditorium_echo'
  | 'robot';

export type PhotoFrameStyle = 'classic' | 'polaroid' | 'certificate';

export interface LeaderboardEntry {
  id: string;
  playerName: string;
  avatarName: string;
  score: number;
  maxCombo: number;
  grade: string;
  createdAt: number;
}

export interface FaceExpressions {
  /** 畫面左側眼睛閉合度 (鏡像模式下對應玩家左眼) 0 ~ 1 */
  blinkLeft: number;
  /** 畫面右側眼睛閉合度 (鏡像模式下對應玩家右眼) 0 ~ 1 */
  blinkRight: number;
  /** 張嘴程度 (aa) 0 ~ 1 */
  mouthOpen: number;
  /** 微笑／大笑程度 0 ~ 1 */
  mouthSmile: number;
  /** 嘟嘴程度 (ou) 0 ~ 1 */
  mouthPucker: number;
  /** 圓唇張口程度 (oh) 0 ~ 1 */
  mouthOh: number;
  /** 扁唇開口程度 (ih) 0 ~ 1 */
  mouthIh: number;
  /** 抬眉驚訝程度 0 ~ 1 */
  browUp: number;
  /** 皺眉程度 0 ~ 1 */
  browDown: number;
  /** 眼球視線水平偏移 (-1 看畫面左 ~ +1 看畫面右) */
  eyeGazeX: number;
  /** 眼球視線垂直偏移 (-1 往下看 ~ +1 往上看) */
  eyeGazeY: number;
}

export interface HeadRotation {
  /** 點頭（上下）：正值抬頭、負值低頭（弧度） */
  pitch: number;
  /** 轉頭（左右）：正值朝畫面右轉、負值朝畫面左轉（弧度） */
  yaw: number;
  /** 歪頭（左右傾斜）：正值朝畫面右歪、負值朝畫面左歪（弧度） */
  roll: number;
}

export interface FingerJointAngles {
  /** 掌指關節 (MCP) 彎曲弧度 0 ~ 1.6 */
  proximal: number;
  /** 近端指間關節 (PIP) 彎曲弧度 0 ~ 1.7 */
  intermediate: number;
  /** 遠端指間關節 (DIP) 彎曲弧度 0 ~ 1.4 */
  distal: number;
  /** 手指左右分開角度（負值朝拇指側張開、正值朝小指側張開，弧度） */
  splay: number;
}

export interface ThumbJointAngles {
  /** 拇指往掌心對掌收合程度 (-0.25 外展伸直 ~ +0.95 橫跨掌心) */
  opposition: number;
  /** 拇指外展／上翹角度 (-0.35 ~ +0.40) */
  lift: number;
  /** 拇指近端關節彎曲弧度 0 ~ 1.3 */
  proximal: number;
  /** 拇指遠端關節彎曲弧度 0 ~ 1.3 */
  distal: number;
}

export interface HandFingerRig {
  thumb: ThumbJointAngles;
  index: FingerJointAngles;
  middle: FingerJointAngles;
  ring: FingerJointAngles;
  little: FingerJointAngles;
}

/**
 * 手掌在 Viewer Space (+X 畫面右, +Y 向上, +Z 朝鏡頭) 的正交基底：
 * - fingerDir: 手腕指向中指根部單位向量
 * - dorsalDir: 手背法線單位向量（掌心朝鏡頭時指向 -Z，手背朝鏡頭時指向 +Z）
 * - radialDir: 小指根部指向食指／拇指側單位向量
 */
export interface HandBasis3D {
  hasOrientation: boolean;
  fingerDir: Point3D;
  dorsalDir: Point3D;
  radialDir: Point3D;
}

/**
 * 單側手臂在 Viewer Space (+X 畫面右, +Y 向上, +Z 朝鏡頭) 的即時 3D 骨骼方向
 */
export interface ArmKinematics {
  /** 是否有即時追蹤驅動（來自 PoseLandmarker 或 HandLandmarker IK） */
  tracked: boolean;
  /** 肩膀至手肘單位向量 */
  upperDir: Point3D;
  /** 手肘至手腕單位向量 */
  lowerDir: Point3D;
  /** 聳肩幅度 -0.15 ~ +0.35（弧度） */
  shoulderShrug: number;
}

/**
 * 上半身軀幹即時 3D 姿態（來自 PoseLandmarker 雙肩與軀幹追蹤）
 */
export interface TorsoKinematics {
  hasPose: boolean;
  /** 前傾鞠躬／後仰（負值前傾、正值後仰，弧度） */
  pitch: number;
  /** 左右轉身（正值朝畫面右轉、負值朝畫面左轉，弧度） */
  yaw: number;
  /** 左右側傾（正值朝畫面右傾、負值朝畫面左傾，弧度） */
  roll: number;
}

export interface HandState {
  visible: boolean;
  /** 畫面正規化座標 (0~1, 已依鏡像設定校正) */
  wrist: Point3D;
  /** 手掌在畫面中的視角尺度（用於近景深度估計） */
  palmScale: number;
  /** 手掌張開程度 0 ~ 1 */
  openness: number;
  /** 手部是否進入追蹤畫面 */
  isRaised: boolean;
  /** 揮手強度 0 ~ 1（僅用於挑戰任務判定，不再觸發假自動揮手動畫） */
  waveIntensity: number;
  /** AI 辨識出的手勢類別（用於挑戰任務計分與提示徽章） */
  gesture: HandGesture;
  /** 手掌 3D 正交旋轉基底（真實驅動手腕 Pitch/Yaw/Roll 與翻掌） */
  basis: HandBasis3D;
  /** 五指共 15 個關節的連續真實彎曲與分指角度 */
  fingers: HandFingerRig;
}

/**
 * 單側腿部在 Viewer Space (+X 畫面右, +Y 向上, +Z 朝鏡頭) 的即時 3D 骨骼方向
 */
export interface LegKinematics {
  /** 是否有即時腿部追蹤 */
  tracked: boolean;
  /** 髖關節至膝蓋單位向量 */
  upperDir: Point3D;
  /** 膝蓋至腳踝單位向量 */
  lowerDir: Point3D;
  /** 該腳是否踩穩地面（true 時腳底貼平地板，false 時離地自然微壓腳背） */
  isPlanted: boolean;
}

/**
 * 下半身骨盆、雙腿與舞台接地／跳躍運動學狀態（全身模式啟用）
 */
export interface LowerBodyKinematics {
  /** 是否偵測到下半身關鍵點 */
  tracked: boolean;
  /** 骨盆左右傾斜（正值右傾、負值左傾，弧度） */
  pelvisRoll: number;
  /** 骨盆左右轉向（正值朝畫面右轉、負值朝畫面左轉，弧度） */
  pelvisYaw: number;
  /** 角色在舞台上的左右踏步走動位移 (-0.85 ~ +0.85 公尺) */
  hipOffsetX: number;
  /** 深蹲／開腿下沉比例 (0 站直 ~ 0.52 深蹲，乘上模型實際腿長即為精準接地高度補償) */
  crouchRatio: number;
  /** 向上跳躍離地高度 (0 ~ 0.30 公尺) */
  jumpOffset: number;
  /** 畫面左側腿（鏡像模式下對應玩家左腿 -> 角色右腿 'right'） */
  leftLeg: LegKinematics;
  /** 畫面右側腿（鏡像模式下對應玩家右腿 -> 角色左腿 'left'） */
  rightLeg: LegKinematics;
}

export interface TrackingFrame {
  hasFace: boolean;
  expressions: FaceExpressions;
  head: HeadRotation;
  headPosition: Point3D;
  /** 上半身軀幹 3D 轉動與傾斜 */
  torso: TorsoKinematics;
  /** 畫面左側手臂（對應角色右臂 'right'）3D 骨骼向量 */
  leftArm: ArmKinematics;
  /** 畫面右側手臂（對應角色左臂 'left'）3D 骨骼向量 */
  rightArm: ArmKinematics;
  /** 下半身骨盆、雙腿與接地／跳躍狀態 */
  lowerBody: LowerBodyKinematics;
  /** 點頭動作累積強度 0 ~ 1 */
  nodIntensity: number;
  /** 畫面左側的手（鏡像模式下為玩家左手，對應角色右手） */
  leftHand: HandState;
  /** 畫面右側的手（鏡像模式下為玩家右手，對應角色左手） */
  rightHand: HandState;
  /** 除錯骨架預覽用臉部關鍵點（已依鏡像校正 0~1） */
  debugFacePoints: Point2D[];
  /** 除錯骨架預覽用身體關鍵點（[0..5 上半身肩肘腕, 6..11 全身模式髖膝踝]，已依鏡像校正 0~1） */
  debugPosePoints: (Point2D | null)[];
  /** 除錯骨架預覽用手部關鍵點（每隻手 21 點，已依鏡像校正 0~1） */
  debugHandsPoints: Point2D[][];
  fps: number;
}

export type DemoPoseKey =
  | 'idle'
  | 'squat'
  | 'high_knee'
  | 'jumping_jack'
  | 'side_step'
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
  | 'brow_up'
  | 'full_squat'
  | 'jumping_jack'
  | 'high_knee';

export interface ChallengeDefinition {
  id: ChallengeId;
  title: string;
  subtitle: string;
  icon: string;
  /** 任務分類標籤（例如：手勢互動／表情挑戰／校園禮儀／體育律動） */
  category: '手勢互動' | '表情挑戰' | '校園禮儀' | '體育律動';
  /** 是否僅在「全身模式」下抽題 */
  requiresFullBody?: boolean;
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
