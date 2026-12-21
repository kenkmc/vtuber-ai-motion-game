'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Clapperboard,
  ExternalLink,
  KeyRound,
  Loader2,
  MessageCircle,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import {
  AIMode,
  CampusChatReply,
  CampusQuizQuestion,
  CampusTeleprompterScript,
  OpenRouterModelOption,
} from '@/types/ai';

const STORAGE_KEY_API = 'jcmkec_openrouter_api_key_v1';
const STORAGE_KEY_MODEL = 'jcmkec_openrouter_free_model_v2';

// 只保留官方自動免費路由作為初始值，其餘一律從 OpenRouter 即時清單載入（避免舊模型下架後失效）
const FALLBACK_MODELS: OpenRouterModelOption[] = [
  { id: 'openrouter/free', label: '⚡ 自動挑選可用免費模型 (openrouter/free，推薦)' },
];

const QUIZ_PRESETS = ['🔬 初中趣味科學', '🔤 實用英文單字', '🌏 世界地理常識', '🧮 趣味數學心算', '🏫 校園禮儀與生活'];
const TELEPROMPTER_PRESETS = ['🎉 校園開放日歡迎詞', '🏀 籃球社熱血招新', '🎵 音樂才藝晚會開場', '👨‍👩‍👧 家長日感謝致詞'];

interface AIAssistantPanelProps {
  isOpen: boolean;
  avatarName: string;
  onClose: () => void;
  onQuizGenerated: (quiz: CampusQuizQuestion) => void;
  onChatReplied: (reply: CampusChatReply) => void;
  onTeleprompterGenerated: (script: CampusTeleprompterScript) => void;
  onResetBlackboard: () => void;
}

export default function AIAssistantPanel({
  isOpen,
  avatarName,
  onClose,
  onQuizGenerated,
  onChatReplied,
  onTeleprompterGenerated,
  onResetBlackboard,
}: AIAssistantPanelProps) {
  const [tab, setTab] = useState<AIMode>('quiz');
  const [apiKey, setApiKey] = useState<string>('');
  const [hasServerKey, setHasServerKey] = useState<boolean>(false);
  const [showKeyBox, setShowKeyBox] = useState<boolean>(false);

  const [models, setModels] = useState<OpenRouterModelOption[]>(FALLBACK_MODELS);
  const [selectedModel, setSelectedModel] = useState<string>('openrouter/free');
  const [loadingModels, setLoadingModels] = useState<boolean>(false);

  const [quizTopic, setQuizTopic] = useState<string>('🔬 初中趣味科學');
  const [teleTheme, setTeleTheme] = useState<string>('🎉 校園開放日歡迎詞');
  const [chatInput, setChatInput] = useState<string>('');
  const [chatHistory, setChatHistory] = useState<{ role: 'user' | 'assistant'; content: string }[]>(
    []
  );

  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [usedModelBadge, setUsedModelBadge] = useState<string | null>(null);
  const [isListeningMic, setIsListeningMic] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const savedKey = window.localStorage.getItem(STORAGE_KEY_API) || '';
    const savedModel = window.localStorage.getItem(STORAGE_KEY_MODEL) || 'openrouter/free';
    setApiKey(savedKey);
    setSelectedModel(savedModel);

    fetch('/api/ai?live=1')
      .then((r) => r.json())
      .then((d: { hasServerKey?: boolean; models?: OpenRouterModelOption[] }) => {
        const srv = Boolean(d?.hasServerKey);
        setHasServerKey(srv);
        if (!srv && !savedKey) {
          setShowKeyBox(true);
        }
        if (d?.models && d.models.length > 0) {
          setModels(d.models);
          // 若之前儲存的模型已不在免費清單中，自動切回官方自動免費路由
          if (!d.models.some((m) => m.id === savedModel)) {
            setSelectedModel('openrouter/free');
            window.localStorage.setItem(STORAGE_KEY_MODEL, 'openrouter/free');
          }
        }
      })
      .catch(() => {});
  }, []);

  const handleSaveKey = (val: string) => {
    setApiKey(val);
    if (typeof window !== 'undefined') {
      if (val.trim()) {
        window.localStorage.setItem(STORAGE_KEY_API, val.trim());
      } else {
        window.localStorage.removeItem(STORAGE_KEY_API);
      }
    }
  };

  const handleRefreshFreeModels = async () => {
    setLoadingModels(true);
    try {
      const res = await fetch('/api/ai?live=1');
      const d = (await res.json()) as { models?: OpenRouterModelOption[] };
      if (d?.models && d.models.length > 0) {
        setModels(d.models);
        if (!d.models.some((m) => m.id === selectedModel)) {
          setSelectedModel('openrouter/free');
          window.localStorage.setItem(STORAGE_KEY_MODEL, 'openrouter/free');
        }
      }
    } catch {
      // ignore
    } finally {
      setLoadingModels(false);
    }
  };

  const callOpenRouter = useCallback(
    async (payload: Record<string, unknown>) => {
      setErrorMsg(null);
      if (!hasServerKey && !apiKey.trim()) {
        setShowKeyBox(true);
        setErrorMsg('請先貼上您的免費 OpenRouter API Key（sk-or-v1-...）即可開始使用！');
        return null;
      }

      setLoading(true);
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (apiKey.trim()) {
          headers['x-openrouter-key'] = apiKey.trim();
        }

        const res = await fetch('/api/ai', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            ...payload,
            model: selectedModel,
          }),
        });

        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          model?: string;
          quiz?: CampusQuizQuestion;
          chat?: CampusChatReply;
          script?: CampusTeleprompterScript;
        };

        if (!res.ok || data.error) {
          setErrorMsg(data.error || '呼叫 OpenRouter 免費模型失敗');
          if (res.status === 401) setShowKeyBox(true);
          return null;
        }

        if (data.model) {
          setUsedModelBadge(data.model);
        }
        return data;
      } catch (e: unknown) {
        setErrorMsg(e instanceof Error ? e.message : '網路連線失敗');
        return null;
      } finally {
        setLoading(false);
      }
    },
    [apiKey, hasServerKey, selectedModel]
  );

  const handleGenerateQuiz = async () => {
    const data = await callOpenRouter({
      mode: 'quiz',
      topic: quizTopic.trim() || '初中趣味科學',
    });
    if (data?.quiz) {
      onQuizGenerated(data.quiz);
      onClose(); // 自動收起側欄，讓師生完整觀看 3D 教室黑板題目並比手勢搶答！
    }
  };

  const handleSendChat = async (overrideText?: string) => {
    const msg = (overrideText ?? chatInput).trim();
    if (!msg) return;
    setChatInput('');

    const nextHist = [...chatHistory, { role: 'user' as const, content: msg }];
    setChatHistory(nextHist);

    const data = await callOpenRouter({
      mode: 'chat',
      message: msg,
      avatarName,
      history: chatHistory,
    });

    if (data?.chat) {
      setChatHistory([...nextHist, { role: 'assistant', content: data.chat.reply }]);
      onChatReplied(data.chat);
    }
  };

  const handleGenerateTeleprompter = async () => {
    const data = await callOpenRouter({
      mode: 'teleprompter',
      theme: teleTheme.trim() || 'JCMKEC 校園開放日歡迎詞',
    });
    if (data?.script) {
      onTeleprompterGenerated(data.script);
      onClose(); // 自動收起側欄，讓同學看著頂部極簡提詞機直接錄影！
    }
  };

  // 語音輸入 (Web Speech Recognition API)
  const handleVoiceInput = () => {
    if (typeof window === 'undefined') return;
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setErrorMsg('此瀏覽器不支援語音辨識，請改用 Chrome / Edge 或直接輸入文字。');
      return;
    }

    if (isListeningMic) {
      setIsListeningMic(false);
      return;
    }

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rec = new (SpeechRec as any)();
      rec.lang = 'zh-HK';
      rec.interimResults = false;
      rec.maxAlternatives = 1;

      setIsListeningMic(true);
      rec.onresult = (ev: { results?: { 0?: { transcript?: string } }[] }) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim() || '';
        setIsListeningMic(false);
        if (transcript) {
          setChatInput(transcript);
          handleSendChat(transcript);
        }
      };
      rec.onerror = () => {
        setIsListeningMic(false);
      };
      rec.onend = () => {
        setIsListeningMic(false);
      };
      rec.start();
    } catch {
      setIsListeningMic(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed top-14 right-3 z-40 w-80 sm:w-96 max-h-[calc(100vh-120px)] rounded-3xl bg-slate-950/92 backdrop-blur-xl border border-amber-400/40 shadow-2xl flex flex-col overflow-hidden animate-pop-in">
      {/* 標題列 */}
      <div className="px-4 py-3 bg-gradient-to-r from-indigo-600/80 via-purple-600/75 to-amber-500/75 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-amber-200" />
          <div>
            <h2 className="text-xs sm:text-sm font-extrabold text-white">
              校園 AI 互動助手 (OpenRouter 免費)
            </h2>
            <p className="text-[10px] text-amber-100/90">
              強制鎖定 $0 免費模型 (:free) · 自動多節點備援
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowKeyBox((v) => !v)}
            title="設定 OpenRouter API Key 與免費模型"
            className={`p-1.5 rounded-xl text-xs transition ${
              hasServerKey || apiKey.trim()
                ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-300/40'
                : 'bg-amber-400 text-slate-950 font-bold animate-pulse'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉 AI 面板"
            className="p-1.5 rounded-xl bg-black/25 hover:bg-black/40 text-white transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="p-3.5 space-y-3 overflow-y-auto">
        {/* API Key 與免費模型選擇區 */}
        {showKeyBox && (
          <div className="p-3 rounded-2xl bg-slate-900/90 border border-white/15 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-amber-200 flex items-center gap-1">
                <KeyRound className="w-3.5 h-3.5" />
                OpenRouter API Key
              </span>
              <a
                href="https://openrouter.ai/keys"
                target="_blank"
                rel="noreferrer"
                className="text-[11px] text-sky-300 hover:underline flex items-center gap-0.5"
              >
                免費申請 Key <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            {hasServerKey && !apiKey && (
              <p className="text-[11px] text-emerald-300">
                ✅ 伺服器已設定 OPENROUTER_API_KEY（您亦可於下方貼上個人 Key 覆蓋）
              </p>
            )}

            <input
              type="password"
              value={apiKey}
              onChange={(e) => handleSaveKey(e.target.value)}
              placeholder="貼上 sk-or-v1-... (僅存於本機瀏覽器)"
              className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 border border-white/15 text-xs text-white focus:outline-none focus:border-amber-400"
            />

            <div className="space-y-1 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-slate-300 font-semibold">選擇 $0 免費模型：</span>
                <button
                  type="button"
                  onClick={handleRefreshFreeModels}
                  disabled={loadingModels}
                  className="text-[10px] text-amber-300 hover:underline flex items-center gap-1"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingModels ? 'animate-spin' : ''}`} />
                  同步最新免費清單
                </button>
              </div>
              <select
                value={selectedModel}
                onChange={(e) => {
                  setSelectedModel(e.target.value);
                  if (typeof window !== 'undefined') {
                    window.localStorage.setItem(STORAGE_KEY_MODEL, e.target.value);
                  }
                }}
                className="w-full px-2 py-1.5 rounded-xl bg-slate-950 border border-white/15 text-[11px] text-amber-200 focus:outline-none"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
              <p className="text-[10px] text-slate-400 leading-snug pt-0.5">
                💡 若首次使用 OpenRouter 免費模型被拒，請至{' '}
                <a
                  href="https://openrouter.ai/settings/privacy"
                  target="_blank"
                  rel="noreferrer"
                  className="text-sky-300 underline"
                >
                  OpenRouter 隱私設定
                </a>{' '}
                開啟「Enable free endpoints...」開關即可免費呼叫。
              </p>
            </div>
          </div>
        )}

        {/* 三大校園 AI 互動模式分頁 */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-900 border border-white/10 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setTab('quiz')}
            className={`py-1.5 px-2 rounded-lg flex items-center justify-center gap-1 transition ${
              tab === 'quiz'
                ? 'bg-gradient-to-r from-emerald-600 to-teal-500 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            黑板搶答
          </button>
          <button
            type="button"
            onClick={() => setTab('chat')}
            className={`py-1.5 px-2 rounded-lg flex items-center justify-center gap-1 transition ${
              tab === 'chat'
                ? 'bg-gradient-to-r from-indigo-600 to-purple-500 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <MessageCircle className="w-3.5 h-3.5" />
            語音對話
          </button>
          <button
            type="button"
            onClick={() => setTab('teleprompter')}
            className={`py-1.5 px-2 rounded-lg flex items-center justify-center gap-1 transition ${
              tab === 'teleprompter'
                ? 'bg-gradient-to-r from-red-600 to-amber-500 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Clapperboard className="w-3.5 h-3.5" />
            短片提詞
          </button>
        </div>

        {errorMsg && (
          <div className="px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-400/40 text-xs text-rose-200 leading-relaxed break-words">
            {errorMsg.split(/(https?:\/\/[^\s，。]+)/g).map((part, i) =>
              /^https?:\/\//.test(part) ? (
                <a
                  key={i}
                  href={part}
                  target="_blank"
                  rel="noreferrer"
                  className="underline text-amber-200 font-semibold"
                >
                  {part}
                </a>
              ) : (
                <span key={i}>{part}</span>
              )
            )}
          </div>
        )}

        {/* 分頁 1：AI 黑板出題 × 肢體動捕搶答 */}
        {tab === 'quiz' && (
          <div className="space-y-2.5 text-xs">
            <p className="text-slate-300 leading-relaxed">
              輸入任意科目或主題，AI 將直接用粉筆把題目寫在身後的 <strong>3D 教室黑板</strong> 上，學生對鏡頭比出{' '}
              <strong className="text-amber-300">✌️=A、👍=B、👌=C</strong> 即可動捕作答！
            </p>

            <div className="flex flex-wrap gap-1.5">
              {QUIZ_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setQuizTopic(preset)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition ${
                    quizTopic === preset
                      ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={quizTopic}
              onChange={(e) => setQuizTopic(e.target.value)}
              placeholder="輸入科目或主題（例如：中二生物光合作用）"
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white focus:outline-none focus:border-emerald-400"
            />

            <div className="flex gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={handleGenerateQuiz}
                className="flex-1 py-2.5 px-4 rounded-xl font-extrabold text-xs bg-gradient-to-r from-emerald-600 to-teal-500 hover:opacity-95 text-white shadow flex items-center justify-center gap-1.5 disabled:opacity-50 transition"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    正在寫上 3D 黑板...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    AI 寫上黑板出題！
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onResetBlackboard}
                className="px-3 py-2.5 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/15 text-slate-300"
                title="還原預設黑板粉筆字"
              >
                還原黑板
              </button>
            </div>
          </div>
        )}

        {/* 分頁 2：AI 校園學長姊對話（自動對嘴說話＋黑板重點＋角色表情動作） */}
        {tab === 'chat' && (
          <div className="space-y-2.5 text-xs">
            <p className="text-slate-300 leading-relaxed">
              與 <strong>{avatarName}</strong> 即時語音或文字對話！角色會<strong>自動張嘴對嘴朗讀</strong>回答、做出對應手勢，並把重點寫在身後黑板上。
            </p>

            <div className="max-h-44 overflow-y-auto space-y-2 p-2.5 rounded-xl bg-slate-900/80 border border-white/10">
              {chatHistory.length === 0 ? (
                <p className="text-[11px] text-slate-400 text-center py-4">
                  試試問：「開放日有哪些好玩的活動？」或點擊麥克風直接說話 🎙️
                </p>
              ) : (
                chatHistory.slice(-4).map((m, i) => (
                  <div
                    key={i}
                    className={`p-2 rounded-xl text-[11px] leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-indigo-500/20 text-indigo-100 ml-4'
                        : 'bg-amber-500/15 text-amber-100 mr-4 border border-amber-400/25'
                    }`}
                  >
                    <span className="font-bold mr-1">
                      {m.role === 'user' ? '你：' : '🎓 VTuber：'}
                    </span>
                    {m.content}
                  </div>
                ))
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleVoiceInput}
                title="語音發問 (廣東話 / 國語)"
                className={`p-2 rounded-xl border transition shrink-0 ${
                  isListeningMic
                    ? 'bg-red-600 text-white border-red-400 animate-pulse'
                    : 'bg-white/10 hover:bg-white/20 text-amber-200 border-white/15'
                }`}
              >
                {isListeningMic ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
              </button>

              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !loading) {
                    handleSendChat();
                  }
                }}
                placeholder={isListeningMic ? '正在聆聽您的說話...' : '輸入問題與校園 VTuber 對話...'}
                className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white focus:outline-none focus:border-purple-400"
              />

              <button
                type="button"
                disabled={loading || !chatInput.trim()}
                onClick={() => handleSendChat()}
                className="p-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-500 text-white disabled:opacity-40 transition shrink-0"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </button>
            </div>
          </div>
        )}

        {/* 分頁 3：AI 15 秒短片提詞機 & 黑板粉筆字佈置 */}
        {tab === 'teleprompter' && (
          <div className="space-y-2.5 text-xs">
            <p className="text-slate-300 leading-relaxed">
              輸入活動主題，AI 會自動佈置身後 <strong>3D 黑板標題</strong> 並產生 <strong>15 秒主持提詞條</strong>，方便同學邊看稿邊「錄製屏幕」掃碼傳回手機！
            </p>

            <div className="flex flex-wrap gap-1.5">
              {TELEPROMPTER_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTeleTheme(preset)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition ${
                    teleTheme === preset
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={teleTheme}
              onChange={(e) => setTeleTheme(e.target.value)}
              placeholder="輸入短片主題（例如：合唱團招新宣傳）"
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white focus:outline-none focus:border-amber-400"
            />

            <button
              type="button"
              disabled={loading}
              onClick={handleGenerateTeleprompter}
              className="w-full py-2.5 px-4 rounded-xl font-extrabold text-xs bg-gradient-to-r from-red-600 to-amber-500 hover:opacity-95 text-white shadow flex items-center justify-center gap-1.5 disabled:opacity-50 transition"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  正在生成台詞與黑板佈置...
                </>
              ) : (
                <>
                  <Clapperboard className="w-4 h-4" />
                  產生提詞機並佈置黑板！
                </>
              )}
            </button>
          </div>
        )}

        {usedModelBadge && (
          <div className="pt-1 flex items-center justify-between text-[10px] text-slate-400 border-t border-white/10">
            <span className="flex items-center gap-1">
              <Volume2 className="w-3 h-3 text-emerald-400" />
              本次回應模型：
            </span>
            <span className="font-mono text-emerald-300 truncate max-w-[180px]">
              {usedModelBadge}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
