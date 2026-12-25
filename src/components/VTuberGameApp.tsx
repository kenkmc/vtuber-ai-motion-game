'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera as CameraPhotoIcon,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Eye,
  GraduationCap,
  Headphones,
  Mic,
  MicOff,
  Smartphone,
  Sparkles,
  Square,
  Trophy,
  UploadCloud,
  Volume2,
  X,
} from 'lucide-react';
import {
  AppMode,
  BodyTrackingMode,
  CampusSceneId,
  LeaderboardEntry,
  PhotoFrameStyle,
  VoiceEffectId,
} from '@/types/tracking';
import {
  BlackboardContent,
  CampusChatReply,
  CampusQuizQuestion,
  CampusTeleprompterScript,
} from '@/types/ai';
import { useMotionTracking } from '@/hooks/useMotionTracking';
import { useGameEngine } from '@/hooks/useGameEngine';
import {
  CaptureSource,
  PHOTO_FRAME_OPTIONS,
  useScreenRecorder,
} from '@/hooks/useScreenRecorder';
import {
  VOICE_EFFECT_OPTIONS,
  useVoiceProcessor,
} from '@/hooks/useVoiceProcessor';
import {
  addLeaderboardEntry,
  clearLeaderboard,
  loadLeaderboard,
} from '@/lib/leaderboard';
import { soundFX } from '@/lib/soundEffects';
import VTuberCanvas from '@/components/stage/VTuberCanvas';
import CameraPreview from '@/components/camera/CameraPreview';
import ChallengeBanner from '@/components/hud/ChallengeBanner';
import ControlBar from '@/components/hud/ControlBar';
import ResultModal from '@/components/hud/ResultModal';
import RecordingModal from '@/components/hud/RecordingModal';
import AIAssistantPanel from '@/components/hud/AIAssistantPanel';
import LeaderboardModal from '@/components/hud/LeaderboardModal';

export interface PresetAvatarOption {
  id: string;
  label: string;
  url: string | null;
}

export const PRESET_AVATARS: PresetAvatarOption[] = [
  {
    id: 'jcmkec-girl',
    label: '🏃‍♀️ JCMKEC 女同學 (運動服)',
    url: '/models/jcmkec-girl.vrm?v=2',
  },
  {
    id: 'jcmkec-boy',
    label: '🏃‍♂️ JCMKEC 男同學 (運動服)',
    url: '/models/jcmkec-boy.vrm?v=2',
  },
  {
    id: 'vroid-luna',
    label: '🌟 才藝晚會造型 (天音露娜)',
    url: '/models/vroid-amane-luna.vrm',
  },
  {
    id: 'starlight-aria',
    label: '💜 音樂社造型 (星宮亞莉亞)',
    url: '/models/starlight-aria.vrm',
  },
  {
    id: 'procedural-iris',
    label: '🎀 輕量 3D 小助手',
    url: null,
  },
];

const BUILTIN_VRM_URL = PRESET_AVATARS[0].url!;
const DEFAULT_AVATAR_NAME = 'JCMKEC 女同學 (運動服)';

export default function VTuberGameApp() {
  const [mode, setMode] = useState<AppMode>('freecam');
  const [bodyMode, setBodyMode] = useState<BodyTrackingMode>('half');
  const [duetMode, setDuetMode] = useState<boolean>(false);
  const [cleanHud, setCleanHud] = useState<boolean>(false);
  const [sceneId, setSceneId] = useState<CampusSceneId>('classroom');
  const [mirror, setMirror] = useState<boolean>(true);
  const [sensitivity, setSensitivity] = useState<number>(1.0);
  const [showSkeleton, setShowSkeleton] = useState<boolean>(true);
  const [showFps, setShowFps] = useState<boolean>(true);
  const [muted, setMuted] = useState<boolean>(false);

  // 3D 黑板投影片圖片狀態
  const [slideState, setSlideState] = useState<{
    img: HTMLImageElement;
    title: string;
    version: number;
  } | null>(null);

  // 校內 Top 10 榮譽榜狀態
  const [leaderboardEntries, setLeaderboardEntries] = useState<LeaderboardEntry[]>([]);
  const [isLeaderboardOpen, setIsLeaderboardOpen] = useState<boolean>(false);
  const [latestLeaderboardId, setLatestLeaderboardId] = useState<string | null>(null);

  const [vrmUrl, setVrmUrl] = useState<string | null>(
    process.env.NEXT_PUBLIC_DEFAULT_VRM_URL || BUILTIN_VRM_URL
  );
  const [isCustomUserVrm, setIsCustomUserVrm] = useState<boolean>(false);
  const [avatarName, setAvatarName] = useState<string>(DEFAULT_AVATAR_NAME);
  const [vrmNotice, setVrmNotice] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);

  // OpenRouter AI 互動狀態
  const [isAiPanelOpen, setIsAiPanelOpen] = useState<boolean>(false);
  const [customBoardNotes, setCustomBoardNotes] = useState<{
    rightTitle?: string;
    rightLines?: string[];
  } | null>(null);
  const [activeQuiz, setActiveQuiz] = useState<CampusQuizQuestion | null>(null);
  const [quizSelected, setQuizSelected] = useState<'A' | 'B' | 'C' | null>(null);
  const [quizRevealed, setQuizRevealed] = useState<boolean>(false);
  const [quizHoldPct, setQuizHoldPct] = useState<number>(0);

  const [teleprompter, setTeleprompter] = useState<{
    lines: string[];
    index: number;
  } | null>(null);
  const [aiSubtitle, setAiSubtitle] = useState<string | null>(null);
  const [aiBurstBonus, setAiBurstBonus] = useState<number>(0);

  const aiSpeechRef = useRef<{ speaking: boolean; mouthOpen: number }>({
    speaking: false,
    mouthOpen: 0,
  });
  const speechStopTimerRef = useRef<number | null>(null);
  const speechRafRef = useRef<number | null>(null);

  const {
    micLipSyncEnabled,
    setMicLipSyncEnabled,
    voiceEffect,
    setVoiceEffect,
    monitorEnabled,
    setMonitorEnabled,
    voiceError,
    clearVoiceError,
    micMouthRef,
  } = useVoiceProcessor();

  const {
    videoRef,
    trackingRef,
    secondTrackingRef,
    status,
    errorMessage,
    fps,
    hasFace,
    hasPose,
    hasHands,
    hasLowerBody,
    gestureBadge,
    demoPose,
    devices,
    selectedDeviceId,
    setDemoPose,
    startCamera,
    switchCameraDevice,
    stopCamera,
    startDemoMode,
  } = useMotionTracking({ mirror, sensitivity, bodyMode, duetMode });

  const didInitRef = useRef<boolean>(false);

  const {
    gamePhase,
    currentChallenge,
    roundTimeLeft,
    taskTimeLeft,
    matchRatio,
    holdProgress,
    burstSeed,
    feedback,
    stats,
    startGame,
    skipChallenge,
  } = useGameEngine({
    mode,
    bodyMode,
    duetMode,
    trackingRef,
    secondTrackingRef,
    sensitivity,
  });

  // 雙人模式下自動配對另一位男女同學角色同台演出！
  const partnerVrmUrl = useMemo<string | null>(() => {
    if (vrmUrl === PRESET_AVATARS[0].url) return PRESET_AVATARS[1].url;
    return PRESET_AVATARS[0].url;
  }, [vrmUrl]);

  const {
    isRecording,
    recordingSec,
    captureSource,
    setCaptureSource,
    includeMic,
    setIncludeMic,
    frameStyle,
    setFrameStyle,
    capturedMedia,
    isShareModalOpen,
    setIsShareModalOpen,
    recorderError,
    clearRecorderError,
    startRecording,
    stopRecording,
    takeSnapshot,
  } = useScreenRecorder({
    avatarName: duetMode ? `${avatarName} & 校園搭檔` : avatarName,
    score: stats.score,
    combo: stats.combo,
    cheerStars: stats.cheerStarsTotal,
    mode,
    isGreenScreen: sceneId === 'greenscreen',
    voiceEffect,
  });

  // AI 語音合成朗讀 + 自動驅動 3D VRM 嘴型開合同步
  const speakWithLipSync = useCallback(
    (text: string) => {
      if (typeof window === 'undefined') return;
      if (speechStopTimerRef.current) window.clearTimeout(speechStopTimerRef.current);
      if (speechRafRef.current) cancelAnimationFrame(speechRafRef.current);

      const cleanText = text.replace(/\[.*?\]/g, '').trim();
      if (!cleanText) return;

      setAiSubtitle(cleanText);

      const stopMouth = () => {
        aiSpeechRef.current.speaking = false;
        aiSpeechRef.current.mouthOpen = 0;
        if (speechRafRef.current) {
          cancelAnimationFrame(speechRafRef.current);
          speechRafRef.current = null;
        }
      };

      const startMouthLoop = () => {
        aiSpeechRef.current.speaking = true;
        const startT = performance.now();
        const tick = (now: number) => {
          if (!aiSpeechRef.current.speaking) return;
          const elapsed = (now - startT) / 1000;
          // 模擬自然說話音節節奏 (4.5Hz + 7.8Hz 疊加包絡)
          const syllable =
            Math.max(0, Math.sin(elapsed * 15.5) * 0.55 + Math.sin(elapsed * 24.2) * 0.35 + 0.2);
          aiSpeechRef.current.mouthOpen = Math.min(0.92, syllable);
          speechRafRef.current = requestAnimationFrame(tick);
        };
        speechRafRef.current = requestAnimationFrame(tick);
      };

      const estDurationMs = Math.min(14000, Math.max(2500, cleanText.length * 210));
      startMouthLoop();

      if (!muted && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(cleanText);
          const hasEnglishOnly = /^[A-Za-z0-9\s.,?!'"-]+$/.test(cleanText);
          utter.lang = hasEnglishOnly ? 'en-US' : 'zh-HK';
          const isBoy = avatarName.includes('男');
          utter.pitch = isBoy ? 0.96 : 1.14;
          utter.rate = 1.04;
          utter.onend = () => {
            stopMouth();
          };
          utter.onerror = () => {
            stopMouth();
          };
          window.speechSynthesis.speak(utter);
        } catch {
          // ignore
        }
      }

      speechStopTimerRef.current = window.setTimeout(() => {
        stopMouth();
      }, estDurationMs);
    },
    [avatarName, muted]
  );

  useEffect(() => {
    return () => {
      if (speechStopTimerRef.current) window.clearTimeout(speechStopTimerRef.current);
      if (speechRafRef.current) cancelAnimationFrame(speechRafRef.current);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // 鎖定 AI 黑板搶答答案
  const commitQuizAnswer = useCallback(
    (choice: 'A' | 'B' | 'C', quiz: CampusQuizQuestion) => {
      setQuizSelected(choice);
      setQuizRevealed(true);
      setQuizHoldPct(100);

      if (choice === quiz.answer) {
        soundFX.playSuccess(2);
        setAiBurstBonus((b) => b + 1);
        speakWithLipSync(`答對啦！正確答案是 ${quiz.answer}！${quiz.explanation}`);
      } else {
        soundFX.playFail();
        speakWithLipSync(`差一點點！正確答案是 ${quiz.answer}。${quiz.explanation}`);
      }
    },
    [speakWithLipSync]
  );

  // 即時監測玩家手勢作答：比 V (✌️) = A、比讚 (👍) = B、比 OK (👌) = C（維持 1 秒即鎖定）
  useEffect(() => {
    if (!activeQuiz || quizRevealed) return;

    let holdCandidate: 'A' | 'B' | 'C' | null = null;
    let holdMs = 0;

    const timer = window.setInterval(() => {
      const f = trackingRef.current;
      const g =
        f.rightHand.visible && f.rightHand.gesture !== 'none'
          ? f.rightHand.gesture
          : f.leftHand.visible && f.leftHand.gesture !== 'none'
          ? f.leftHand.gesture
          : 'none';

      const detected: 'A' | 'B' | 'C' | null =
        g === 'peace' ? 'A' : g === 'thumbs_up' ? 'B' : g === 'ok_sign' ? 'C' : null;

      if (detected) {
        if (detected === holdCandidate) {
          holdMs += 80;
        } else {
          holdCandidate = detected;
          holdMs = 80;
        }
        setQuizSelected(detected);
        const pct = Math.min(100, Math.round((holdMs / 1000) * 100));
        setQuizHoldPct(pct);

        if (holdMs >= 1000) {
          window.clearInterval(timer);
          commitQuizAnswer(detected, activeQuiz);
        }
      } else {
        holdMs = Math.max(0, holdMs - 120);
        setQuizHoldPct(Math.round((holdMs / 1000) * 100));
        if (holdMs === 0) {
          setQuizSelected(null);
        }
      }
    }, 80);

    return () => window.clearInterval(timer);
  }, [activeQuiz, commitQuizAnswer, quizRevealed, trackingRef]);

  const handleQuizGenerated = useCallback(
    (quiz: CampusQuizQuestion) => {
      setMode('freecam');
      setSceneId('classroom');
      setTeleprompter(null);
      setActiveQuiz(quiz);
      setQuizSelected(null);
      setQuizRevealed(false);
      setQuizHoldPct(0);
      speakWithLipSync(`請聽題：${quiz.question}。對鏡頭比 V 選 A，比讚選 B，比 OK 選 C！`);
    },
    [speakWithLipSync]
  );

  const handleChatReplied = useCallback(
    (chat: CampusChatReply) => {
      setActiveQuiz(null);
      if (chat.blackboardTitle || chat.blackboardBullets) {
        setCustomBoardNotes({
          rightTitle: chat.blackboardTitle ? `✨ ${chat.blackboardTitle}` : undefined,
          rightLines: chat.blackboardBullets,
        });
      }
      if (status === 'demo') {
        setDemoPose(chat.pose);
        window.setTimeout(() => setDemoPose('idle'), 4500);
      }
      speakWithLipSync(chat.reply);
    },
    [setDemoPose, speakWithLipSync, status]
  );

  const handleTeleprompterGenerated = useCallback(
    (script: CampusTeleprompterScript) => {
      setMode('freecam');
      setSceneId('classroom');
      setActiveQuiz(null);
      setAiSubtitle(null);
      setCustomBoardNotes({
        rightTitle: `🎬 ${script.blackboardTitle}`,
        rightLines: script.blackboardBullets,
      });
      setTeleprompter({ lines: script.lines, index: 0 });
    },
    []
  );

  const handleResetBlackboard = useCallback(() => {
    setActiveQuiz(null);
    setCustomBoardNotes(null);
    setTeleprompter(null);
    setAiSubtitle(null);
  }, []);

  // 組合傳遞給 3D 教室黑板的即時粉筆內容與簡報圖片
  const blackboardContent = useMemo<BlackboardContent | undefined>(() => {
    if (activeQuiz) {
      return {
        quizMode: {
          question: activeQuiz.question,
          optionA: activeQuiz.options.A,
          optionB: activeQuiz.options.B,
          optionC: activeQuiz.options.C,
          selected: quizSelected,
          revealedAnswer: quizRevealed ? activeQuiz.answer : null,
          explanation: activeQuiz.explanation,
        },
      };
    }
    if (slideState || customBoardNotes) {
      return {
        rightTitle: customBoardNotes?.rightTitle,
        rightLines: customBoardNotes?.rightLines,
        slideImage: slideState?.img ?? null,
        slideTitle: slideState?.title,
        slideVersion: slideState?.version,
      };
    }
    return undefined;
  }, [activeQuiz, customBoardNotes, quizRevealed, quizSelected, slideState]);

  const formatRecordTimer = (sec: number) => {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  useEffect(() => {
    if (!recorderError) return;
    const timer = window.setTimeout(() => clearRecorderError(), 5000);
    return () => window.clearTimeout(timer);
  }, [recorderError, clearRecorderError]);

  useEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;
    startDemoMode();
  }, [startDemoMode]);

  useEffect(() => {
    return () => {
      if (vrmUrl && vrmUrl.startsWith('blob:')) {
        URL.revokeObjectURL(vrmUrl);
      }
    };
  }, [vrmUrl]);

  useEffect(() => {
    setLeaderboardEntries(loadLeaderboard());
  }, []);

  useEffect(() => {
    if (!voiceError) return;
    const timer = window.setTimeout(() => clearVoiceError(), 5000);
    return () => window.clearTimeout(timer);
  }, [voiceError, clearVoiceError]);

  const handleToggleDuetMode = useCallback(() => {
    setDuetMode((prev) => {
      const next = !prev;
      if (next) {
        setVrmNotice('👯 已開啟「雙人同台模式」：同一支鏡頭可同時捕捉左右兩位同學，JCMKEC 男女同學同台搭檔！');
      } else {
        setVrmNotice('👤 已切回「單人主持模式」');
      }
      return next;
    });
  }, []);

  const handleUploadSlideImage = useCallback(
    (file: File) => {
      if (!file.type.startsWith('image/')) {
        setVrmNotice('請上傳 PNG / JPG / WebP 等簡報截圖或圖片檔案！');
        return;
      }
      const objUrl = URL.createObjectURL(file);
      const img = new window.Image();
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        const cleanTitle = file.name.replace(/\.[^.]+$/, '').slice(0, 22);
        setActiveQuiz(null);
        if (sceneId === 'starlight' || sceneId === 'greenscreen') {
          setSceneId('classroom');
        }
        setSlideState((prev) => ({
          img,
          title: cleanTitle || '課堂專題簡報',
          version: (prev?.version ?? 0) + 1,
        }));
        setVrmNotice('🖼️ 簡報圖片已投放至 3D 黑板！角色已自動站至左側講台方便指點講解。');
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        setVrmNotice('讀取簡報圖片失敗，請換一張圖片再試。');
      };
      img.src = objUrl;
    },
    [sceneId]
  );

  const handleClearSlideImage = useCallback(() => {
    setSlideState(null);
    setVrmNotice('已清除黑板上的簡報投影片。');
  }, []);

  const handleSubmitLeaderboard = useCallback(
    (playerName: string) => {
      const res = addLeaderboardEntry({
        playerName,
        avatarName: duetMode ? `${avatarName} (雙人組)` : avatarName,
        score: stats.score,
        maxCombo: stats.maxCombo,
      });
      setLeaderboardEntries(res.entries);
      setLatestLeaderboardId(res.entryId);
      return res.rank;
    },
    [avatarName, duetMode, stats.maxCombo, stats.score]
  );

  const handleClearLeaderboard = useCallback(() => {
    setLeaderboardEntries(clearLeaderboard());
    setLatestLeaderboardId(null);
  }, []);
  const handleChangeBodyMode = useCallback((nextMode: BodyTrackingMode) => {
    setBodyMode(nextMode);
    if (nextMode === 'full') {
      setVrmNotice(
        '🏃 已切換至「全身模式」：3D 鏡頭已拉遠，請退後約 1.8~2.5 公尺讓全身入鏡，即可同步深蹲、抬腿、開合跳與走位！'
      );
    } else {
      setVrmNotice('🧍 已切換至「半身特寫模式」：適合桌前近距離捕捉表情、雙臂與五指手勢！');
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundFX.muted = next;
      if (next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      return next;
    });
  }, []);

  const handleUploadVrm = useCallback((file: File) => {
    if (!file.name.toLowerCase().endsWith('.vrm')) {
      setVrmNotice('請選擇副檔名為 .vrm 的 3D 角色模型檔案！');
      return;
    }
    setVrmUrl((prev) => {
      if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    setIsCustomUserVrm(true);
    setAvatarName(file.name.replace(/\.vrm$/i, ''));
    setVrmNotice(`正在載入自訂 VRM 模型：${file.name}...`);
  }, []);

  const handleSelectPresetAvatar = useCallback((presetId: string) => {
    const found = PRESET_AVATARS.find((p) => p.id === presetId) ?? PRESET_AVATARS[0];
    setVrmUrl((prev) => {
      if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
      return found.url;
    });
    setIsCustomUserVrm(false);
    setAvatarName(found.label);
    setVrmNotice(`正在切換角色：${found.label}`);
  }, []);

  const handleResetAvatar = useCallback(() => {
    handleSelectPresetAvatar(PRESET_AVATARS[0].id);
  }, [handleSelectPresetAvatar]);

  const handleVrmLoaded = useCallback((loadedName: string) => {
    setAvatarName(loadedName);
    setVrmNotice(`✅ 已載入角色：${loadedName}`);
  }, []);

  const handleVrmError = useCallback((msg: string) => {
    setIsCustomUserVrm(false);
    setVrmUrl((prev) => (prev && prev !== BUILTIN_VRM_URL ? BUILTIN_VRM_URL : null));
    setAvatarName(DEFAULT_AVATAR_NAME);
    setVrmNotice(`⚠️ ${msg}`);
  }, []);

  useEffect(() => {
    if (!vrmNotice) return;
    const timer = window.setTimeout(() => setVrmNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [vrmNotice]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(true);
  };
  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
  };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      if (file.type.startsWith('image/')) {
        handleUploadSlideImage(file);
      } else {
        handleUploadVrm(file);
      }
    }
  };

  return (
    <main
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="h-screen flex flex-col p-2 sm:p-3 gap-2 overflow-hidden relative"
    >
      {isDraggingFile && (
        <div className="fixed inset-0 z-50 bg-red-950/80 backdrop-blur-md border-4 border-dashed border-amber-400 flex flex-col items-center justify-center gap-3 pointer-events-none">
          <UploadCloud className="w-16 h-16 text-amber-300 animate-bounce" />
          <p className="text-2xl font-extrabold text-white">放開滑鼠以載入自訂 .VRM 校園角色！</p>
        </div>
      )}

      {/* 頂部精簡校園電視台品牌、AI 互動與錄影列 */}
      {!cleanHud && (
        <header className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-2xl bg-slate-950/85 border border-white/15 shadow shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-xl bg-gradient-to-br from-red-600 via-rose-500 to-amber-400 flex items-center justify-center shadow">
              <GraduationCap className="w-4 h-4 text-white" />
            </div>
            <h1 className="text-xs sm:text-sm font-extrabold tracking-wide bg-gradient-to-r from-amber-200 via-white to-sky-200 bg-clip-text text-transparent">
              JCMKEC 校園 VTuber 互動廣播台
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(recorderError || voiceError) && (
              <span className="px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-200 text-[11px] font-medium animate-pop-in">
                {recorderError || voiceError}
              </span>
            )}
            {vrmNotice && (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] font-medium animate-pop-in">
                {vrmNotice}
              </span>
            )}

            {/* 校內 Top 10 榮譽排行榜按鈕 */}
            <button
              type="button"
              onClick={() => setIsLeaderboardOpen(true)}
              className="px-2.5 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-400/35 transition"
              title="查看今日 JCMKEC 校園開放日 Top 10 榮譽榜"
            >
              <Trophy className="w-3.5 h-3.5 text-amber-300" />
              <span className="hidden sm:inline">榮譽榜</span>
            </button>

            {/* OpenRouter 免費 AI 互動按鈕 */}
            <button
              type="button"
              onClick={() => setIsAiPanelOpen((o) => !o)}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 border transition shadow ${
                isAiPanelOpen
                  ? 'bg-gradient-to-r from-indigo-500 via-purple-500 to-amber-400 text-white border-amber-300/60'
                  : 'bg-indigo-500/20 hover:bg-indigo-500/35 text-amber-200 border-indigo-400/40'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>AI 互動</span>
            </button>

            {/* 錄製屏幕、變聲器、紀念相框與即時傳送至電話控制列 */}
            <div className="flex flex-wrap items-center gap-1 p-0.5 rounded-xl bg-slate-900 border border-white/15">
              <select
                aria-label="選擇錄製範圍"
                disabled={isRecording}
                value={captureSource}
                onChange={(e) => setCaptureSource(e.target.value as CaptureSource)}
                className="px-2 py-1 rounded-lg text-[11px] font-bold bg-slate-800 text-slate-200 border border-white/10 focus:outline-none disabled:opacity-50 cursor-pointer"
                title="舞台直錄：免彈窗一鍵錄製 3D 角色與相框；全螢幕：錄製完整網頁或桌面"
              >
                <option value="stage">🎬 舞台直錄</option>
                <option value="screen">🖥️ 全螢幕</option>
              </select>

              <select
                aria-label="選擇拍照與錄影紀念相框"
                disabled={isRecording}
                value={frameStyle}
                onChange={(e) => setFrameStyle(e.target.value as PhotoFrameStyle)}
                className="px-2 py-1 rounded-lg text-[11px] font-bold bg-slate-800 text-amber-200 border border-white/10 focus:outline-none disabled:opacity-50 cursor-pointer"
                title="切換開放日拍立得相框、榮譽證書框或經典廣播台浮水印"
              >
                {PHOTO_FRAME_OPTIONS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={isRecording}
                onClick={() => setIncludeMic((m) => !m)}
                title={includeMic ? '已開啟錄影麥克風收音（可搭配右側變聲器）' : '點擊開啟錄影麥克風同步收音'}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1 transition disabled:opacity-50 ${
                  includeMic
                    ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                    : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                {includeMic ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
                <span className="hidden md:inline">收音</span>
              </button>

              {(includeMic || monitorEnabled || micLipSyncEnabled) && (
                <>
                  <select
                    aria-label="選擇趣味變聲器音效"
                    disabled={isRecording}
                    value={voiceEffect}
                    onChange={(e) => setVoiceEffect(e.target.value as VoiceEffectId)}
                    className="px-2 py-1 rounded-lg text-[11px] font-bold bg-slate-800 text-pink-200 border border-pink-400/30 focus:outline-none disabled:opacity-50 cursor-pointer"
                    title="趣味變聲器：錄製短片與耳機試聽時自動套用變聲效果！"
                  >
                    {VOICE_EFFECT_OPTIONS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => setMonitorEnabled((m) => !m)}
                    title="即時試聽變聲效果（建議佩戴耳機避免喇叭回授嘯叫）"
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1 transition ${
                      monitorEnabled
                        ? 'bg-pink-500/25 border-pink-400/50 text-pink-200'
                        : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Headphones className="w-3 h-3" />
                    <span className="hidden lg:inline">試聽</span>
                  </button>
                </>
              )}

              {isRecording ? (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="px-2.5 py-1 rounded-lg text-xs font-extrabold bg-gradient-to-r from-red-600 to-rose-500 text-white shadow flex items-center gap-1 animate-pulse"
                >
                  <Square className="w-3 h-3 fill-white" />
                  <span>停止 {formatRecordTimer(recordingSec)}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => startRecording()}
                  className="px-2.5 py-1 rounded-lg text-xs font-extrabold bg-gradient-to-r from-red-600 via-rose-500 to-amber-500 hover:opacity-95 text-white shadow flex items-center gap-1 transition"
                >
                  <CircleDot className="w-3 h-3" />
                  <span>錄製屏幕</span>
                </button>
              )}

              <button
                type="button"
                disabled={isRecording}
                onClick={takeSnapshot}
                title="拍攝高清紀念照並掃碼傳至電話"
                className="px-2 py-1 rounded-lg text-xs font-bold bg-white/10 hover:bg-white/20 text-amber-200 border border-white/15 flex items-center gap-1 transition disabled:opacity-40"
              >
                <CameraPhotoIcon className="w-3 h-3" />
                <span className="hidden sm:inline">拍照</span>
              </button>

              {capturedMedia && !isRecording && (
                <button
                  type="button"
                  onClick={() => setIsShareModalOpen(true)}
                  className="px-2 py-1 rounded-lg text-xs font-extrabold bg-amber-400 hover:bg-amber-300 text-slate-950 shadow flex items-center gap-1 transition"
                  title="開啟 QR Code 將最新錄影／紀念照即時傳送至手機"
                >
                  <Smartphone className="w-3 h-3" />
                  <span>傳至電話</span>
                </button>
              )}
            </div>

            {mode === 'game' && (
              <div className="hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-200 text-[11px] font-semibold">
                <Trophy className="w-3 h-3 text-amber-300" />
                <span>最高分：{stats.highScore.toLocaleString()}</span>
              </div>
            )}
          </div>
        </header>
      )}

      {/* 100% 全寬無遮擋 3D 校園舞台 */}
      <section className="relative flex-1 min-h-0 rounded-2xl bg-gradient-to-b from-slate-900/80 via-slate-900/85 to-slate-950/95 border border-white/15 shadow-2xl overflow-hidden">
        <div className="absolute inset-0">
          <VTuberCanvas
            trackingRef={trackingRef}
            secondTrackingRef={secondTrackingRef}
            aiSpeechRef={aiSpeechRef}
            micMouthRef={micMouthRef}
            vrmUrl={vrmUrl}
            partnerVrmUrl={partnerVrmUrl}
            sceneId={sceneId}
            bodyMode={bodyMode}
            duetMode={duetMode}
            blackboard={blackboardContent}
            combo={stats.combo}
            hype={stats.hype}
            burstSeed={burstSeed + aiBurstBonus}
            onVrmLoaded={handleVrmLoaded}
            onVrmError={handleVrmError}
          />
        </div>

        {/* 頂部邊緣極簡列：左上角鏡頭膠囊 + (選用) 單行提詞機 + 右上角挑戰或 AI 搶答小卡 */}
        <div className="relative z-10 p-2.5 flex items-start justify-between gap-2 pointer-events-none">
          <div
            className={`pointer-events-auto ${
              cleanHud ? 'opacity-[0.02] pointer-events-none' : ''
            }`}
          >
            <CameraPreview
              videoRef={videoRef}
              trackingRef={trackingRef}
              secondTrackingRef={secondTrackingRef}
              status={status}
              bodyMode={bodyMode}
              duetMode={duetMode}
              errorMessage={errorMessage}
              mirror={mirror}
              showSkeleton={showSkeleton}
              showFps={showFps}
              fps={fps}
              hasFace={hasFace}
              hasPose={hasPose}
              hasHands={hasHands}
              hasLowerBody={hasLowerBody}
              gestureBadge={gestureBadge}
              devices={devices}
              selectedDeviceId={selectedDeviceId}
              onStartCamera={() => startCamera()}
              onSwitchDevice={switchCameraDevice}
              onStartDemo={startDemoMode}
              onToggleSkeleton={() => setShowSkeleton((s) => !s)}
            />
          </div>

          {/* 極簡單行懸浮提詞條（緊貼舞台最上緣，絕不遮擋角色臉部！） */}
          {teleprompter && !cleanHud && (
            <div className="pointer-events-auto mx-auto max-w-xl px-3 py-1.5 rounded-full bg-slate-950/75 backdrop-blur-md border border-amber-400/40 shadow-lg flex items-center gap-2 text-xs">
              <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-extrabold shrink-0">
                提詞 {teleprompter.index + 1}/{teleprompter.lines.length}
              </span>
              <span className="font-bold text-amber-100 truncate">
                {teleprompter.lines[teleprompter.index]}
              </span>
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setTeleprompter((p) =>
                      p ? { ...p, index: Math.max(0, p.index - 1) } : null
                    )
                  }
                  className="p-1 rounded-full hover:bg-white/15 text-slate-200"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setTeleprompter((p) =>
                      p
                        ? { ...p, index: Math.min(p.lines.length - 1, p.index + 1) }
                        : null
                    )
                  }
                  className="p-1 rounded-full hover:bg-white/15 text-slate-200"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setTeleprompter(null)}
                  className="p-1 rounded-full hover:bg-white/15 text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 右上角：AI 黑板搶答極簡互動列（題目寫在身後 3D 黑板上，此處僅提供手勢進度與滑鼠備用按鈕） */}
          {activeQuiz && mode === 'freecam' && !cleanHud && (
            <div className="pointer-events-auto ml-auto px-3 py-1.5 rounded-2xl bg-slate-950/75 backdrop-blur-md border border-emerald-400/40 shadow-lg flex items-center gap-2 text-xs">
              <span className="font-bold text-emerald-300 hidden sm:inline">
                {quizRevealed
                  ? quizSelected === activeQuiz.answer
                    ? '🎉 答對了！'
                    : `正確答案：${activeQuiz.answer}`
                  : quizSelected
                  ? `辨識 ${quizSelected} (${quizHoldPct}%)`
                  : '比手勢作答：'}
              </span>
              {(['A', 'B', 'C'] as const).map((optKey) => {
                const icon = optKey === 'A' ? '✌️A' : optKey === 'B' ? '👍B' : '👌C';
                const isAns = quizRevealed && activeQuiz.answer === optKey;
                const isSel = quizSelected === optKey;
                return (
                  <button
                    key={optKey}
                    type="button"
                    disabled={quizRevealed}
                    onClick={() => commitQuizAnswer(optKey, activeQuiz)}
                    className={`px-2 py-0.5 rounded-lg font-extrabold text-[11px] border transition ${
                      isAns
                        ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                        : isSel
                        ? 'bg-amber-400 text-slate-950 border-amber-200'
                        : 'bg-white/10 hover:bg-white/20 text-white border-white/15'
                    }`}
                  >
                    {icon}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setIsAiPanelOpen(true)}
                className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-indigo-500/30 hover:bg-indigo-500/45 text-indigo-100"
              >
                出新題
              </button>
              <button
                type="button"
                onClick={handleResetBlackboard}
                className="p-0.5 rounded hover:bg-white/15 text-slate-400 hover:text-white"
                title="結束黑板問答"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {mode === 'game' && !cleanHud && (
            <div className="pointer-events-auto ml-auto">
              <ChallengeBanner
                gamePhase={gamePhase}
                challenge={currentChallenge}
                roundTimeLeft={roundTimeLeft}
                taskTimeLeft={taskTimeLeft}
                matchRatio={matchRatio}
                holdProgress={holdProgress}
                stats={stats}
                feedback={feedback}
                onStartGame={startGame}
                onSkip={skipChallenge}
              />
            </div>
          )}
        </div>

        {/* 舞台最底緣單行 AI 語音字幕膠囊（位於腰部以下最下緣，不遮擋臉與手勢） */}
        {aiSubtitle && !cleanHud && (
          <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 max-w-2xl px-3.5 py-1.5 rounded-full bg-slate-950/78 backdrop-blur-md border border-amber-400/35 text-xs text-amber-100 shadow-lg flex items-center gap-2">
            <Volume2 className="w-3.5 h-3.5 text-amber-300 shrink-0 animate-pulse" />
            <span className="truncate font-medium">{aiSubtitle}</span>
            <button
              type="button"
              onClick={() => setAiSubtitle(null)}
              className="text-slate-400 hover:text-white shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {isRecording && (
          <div className="absolute bottom-3 right-3 z-20 px-3 py-1 rounded-full bg-red-600/90 backdrop-blur-md border border-red-300/50 text-xs font-extrabold text-white shadow-lg flex items-center gap-2 pointer-events-none">
            <span className="w-2 h-2 rounded-full bg-white animate-ping" />
            <span>REC {formatRecordTimer(recordingSec)}</span>
          </div>
        )}

        {cleanHud && (
          <button
            type="button"
            onClick={() => setCleanHud(false)}
            className="absolute bottom-3 left-3 z-20 px-3 py-1.5 rounded-full bg-slate-950/75 hover:bg-slate-900 text-xs font-bold text-slate-200 border border-white/20 backdrop-blur-md flex items-center gap-1.5 shadow-lg transition"
          >
            <Eye className="w-3.5 h-3.5 text-amber-300" />
            顯示控制列
          </button>
        )}
      </section>

      {/* 底部獨立單行控制列 */}
      {!cleanHud && (
        <ControlBar
          mode={mode}
          bodyMode={bodyMode}
          duetMode={duetMode}
          status={status}
          sceneId={sceneId}
          mirror={mirror}
          muted={muted}
          showFps={showFps}
          showSkeleton={showSkeleton}
          micLipSyncEnabled={micLipSyncEnabled}
          hasSlideImage={Boolean(slideState)}
          sensitivity={sensitivity}
          avatarName={avatarName}
          currentVrmUrl={vrmUrl}
          presetAvatars={PRESET_AVATARS}
          hasCustomVrm={isCustomUserVrm}
          demoPose={demoPose}
          onChangeMode={setMode}
          onChangeBodyMode={handleChangeBodyMode}
          onToggleDuetMode={handleToggleDuetMode}
          onToggleMicLipSync={() => setMicLipSyncEnabled((v) => !v)}
          onUploadSlideImage={handleUploadSlideImage}
          onClearSlideImage={handleClearSlideImage}
          onChangeScene={setSceneId}
          onStartCamera={() => startCamera()}
          onStopCamera={stopCamera}
          onStartDemo={startDemoMode}
          onSetDemoPose={setDemoPose}
          onToggleMirror={() => setMirror((m) => !m)}
          onToggleMute={handleToggleMute}
          onToggleFps={() => setShowFps((f) => !f)}
          onToggleSkeleton={() => setShowSkeleton((s) => !s)}
          onChangeSensitivity={setSensitivity}
          onSelectPresetAvatar={handleSelectPresetAvatar}
          onUploadVrm={handleUploadVrm}
          onResetAvatar={handleResetAvatar}
          onHideHud={() => setCleanHud(true)}
        />
      )}

      {/* OpenRouter 免費 AI 互動抽屜 */}
      <AIAssistantPanel
        isOpen={isAiPanelOpen}
        avatarName={avatarName}
        onClose={() => setIsAiPanelOpen(false)}
        onQuizGenerated={handleQuizGenerated}
        onChatReplied={handleChatReplied}
        onTeleprompterGenerated={handleTeleprompterGenerated}
        onResetBlackboard={handleResetBlackboard}
      />

      {mode === 'game' && gamePhase === 'result' && (
        <ResultModal
          stats={stats}
          onSubmitLeaderboard={handleSubmitLeaderboard}
          onOpenLeaderboard={() => setIsLeaderboardOpen(true)}
          onPlayAgain={startGame}
          onBackToFreeCam={() => setMode('freecam')}
        />
      )}

      <LeaderboardModal
        isOpen={isLeaderboardOpen}
        entries={leaderboardEntries}
        highlightId={latestLeaderboardId}
        onClose={() => setIsLeaderboardOpen(false)}
        onClearAll={handleClearLeaderboard}
      />

      {isShareModalOpen && capturedMedia && (
        <RecordingModal
          media={capturedMedia}
          onClose={() => setIsShareModalOpen(false)}
          onRecordAgain={() => {
            setIsShareModalOpen(false);
            startRecording();
          }}
        />
      )}
    </main>
  );
}
