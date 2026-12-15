import { NextRequest, NextResponse } from 'next/server';
import {
  AIMode,
  CampusChatReply,
  CampusQuizQuestion,
  CampusTeleprompterScript,
  OpenRouterModelOption,
} from '@/types/ai';
import { DemoPoseKey } from '@/types/tracking';

export const runtime = 'nodejs';

const DEFAULT_FREE_MODELS: OpenRouterModelOption[] = [
  { id: 'openrouter/free', label: '⚡ OpenRouter 自動最佳免費模型 (openrouter/free)' },
  { id: 'google/gemma-3-27b-it:free', label: '🌟 Google Gemma 3 27B (:free)' },
  { id: 'meta-llama/llama-3.3-70b-instruct:free', label: '🦙 Meta Llama 3.3 70B (:free)' },
  { id: 'deepseek/deepseek-chat-v3-0324:free', label: '🐳 DeepSeek V3 Chat (:free)' },
  { id: 'qwen/qwen-2.5-72b-instruct:free', label: '📘 Qwen 2.5 72B Instruct (:free)' },
  { id: 'mistralai/mistral-small-3.1-24b-instruct:free', label: '🌬️ Mistral Small 3.1 24B (:free)' },
];

const FALLBACK_CHAIN = [
  'openrouter/free',
  'google/gemma-3-27b-it:free',
  'meta-llama/llama-3.3-70b-instruct:free',
  'deepseek/deepseek-chat-v3-0324:free',
  'mistralai/mistral-small-3.1-24b-instruct:free',
];

const VALID_POSES: DemoPoseKey[] = [
  'peace_sign',
  'thumbs_up',
  'ok_sign',
  'fist_cheer',
  'wave_hand',
  'both_hands_up',
  'polite_nod',
  'big_laugh',
];

function extractJsonObject(raw: string): Record<string, unknown> | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return null;
  }
  const slice = cleaned.slice(firstBrace, lastBrace + 1);
  try {
    return JSON.parse(slice) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function isStrictlyFreeModel(modelId: string): boolean {
  return modelId === 'openrouter/free' || modelId.endsWith(':free');
}

export async function GET(req: NextRequest) {
  const hasServerKey = Boolean(process.env.OPENROUTER_API_KEY?.trim());
  const fetchLive = req.nextUrl.searchParams.get('live') === '1';

  if (!fetchLive) {
    return NextResponse.json({
      hasServerKey,
      models: DEFAULT_FREE_MODELS,
    });
  }

  try {
    const res = await fetch('https://openrouter.ai/api/v1/models', {
      headers: { Accept: 'application/json' },
      next: { revalidate: 3600 },
    });
    if (!res.ok) {
      return NextResponse.json({ hasServerKey, models: DEFAULT_FREE_MODELS });
    }
    const data = (await res.json()) as {
      data?: {
        id: string;
        name?: string;
        pricing?: { prompt?: string; completion?: string };
      }[];
    };

    const dynamicFree: OpenRouterModelOption[] = [DEFAULT_FREE_MODELS[0]];
    const seen = new Set<string>(['openrouter/free']);

    for (const item of data.data ?? []) {
      if (
        item.id.endsWith(':free') &&
        item.pricing?.prompt === '0' &&
        item.pricing?.completion === '0' &&
        !seen.has(item.id)
      ) {
        seen.add(item.id);
        dynamicFree.push({
          id: item.id,
          label: `🆓 ${item.name || item.id}`,
        });
      }
      if (dynamicFree.length >= 25) break;
    }

    return NextResponse.json({
      hasServerKey,
      models: dynamicFree.length > 1 ? dynamicFree : DEFAULT_FREE_MODELS,
    });
  } catch {
    return NextResponse.json({
      hasServerKey,
      models: DEFAULT_FREE_MODELS,
    });
  }
}

export async function POST(req: NextRequest) {
  try {
    const clientKey = req.headers.get('x-openrouter-key')?.trim() || '';
    const apiKey = clientKey || process.env.OPENROUTER_API_KEY?.trim() || '';

    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            '請先輸入您的 OpenRouter API Key（sk-or-v1-...），或在 Vercel 環境變數設定 OPENROUTER_API_KEY。系統僅會呼叫 $0 免費模型（:free）！',
        },
        { status: 401 }
      );
    }

    const body = (await req.json()) as {
      mode: AIMode;
      model?: string;
      topic?: string;
      difficulty?: string;
      message?: string;
      avatarName?: string;
      theme?: string;
      history?: { role: 'user' | 'assistant'; content: string }[];
    };

    const requestedModel = body.model?.trim() || 'openrouter/free';
    // 強制只允許免費模型 (:free 或 openrouter/free)，100% 確保零費用！
    const primaryModel = isStrictlyFreeModel(requestedModel)
      ? requestedModel
      : 'openrouter/free';

    const candidateModels = [
      primaryModel,
      ...FALLBACK_CHAIN.filter((m) => m !== primaryModel),
    ];

    let messages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [];

    if (body.mode === 'quiz') {
      const topic = (body.topic || '校園趣味科學與常識').slice(0, 80);
      const diff = body.difficulty || '中學趣味互動';
      messages = [
        {
          role: 'system',
          content:
            '你是「JCMKEC 校園 VTuber 互動廣播台」的 AI 出題老師。請使用繁體中文（適合香港／台灣中學生，健康正向有趣），針對指定主題出一題三選一（A/B/C）選擇題，讓學生在鏡頭前比手勢搶答（✌️=A, 👍=B, 👌=C）。題目與選項務必簡潔清晰以便寫在 3D 教室黑板上。請只輸出純 JSON，格式如下：{"question":"題目(32字內)","options":{"A":"選項A(12字內)","B":"選項B(12字內)","C":"選項C(12字內)"},"answer":"A或B或C","explanation":"簡短有趣的答案解析與鼓勵(45字內)"}',
        },
        {
          role: 'user',
          content: `出題主題：「${topic}」（難度：${diff}，隨機種子：${Math.floor(
            Math.random() * 9999
          )}）。請直接回傳 JSON。`,
        },
      ];
    } else if (body.mode === 'teleprompter') {
      const theme = (body.theme || 'JCMKEC 校園開放日歡迎大家').slice(0, 80);
      messages = [
        {
          role: 'system',
          content:
            '你是「JCMKEC 校園 VTuber 互動廣播台」的校園導演。學生準備錄製一段 15 秒的校園 VTuber 短片掃 QR Code 傳到手機留念。請使用繁體中文，根據主題設計：(1) 身後 3D 教室黑板的大標題與 3 條粉筆亮點；(2) 3 句活潑自然的 15 秒主持台詞（每句可加上手勢提示如 [比V ✌️]、[熱情揮手 👋]、[比讚 👍]）。請只輸出純 JSON：{"blackboardTitle":"黑板標題(14字內)","blackboardBullets":["亮點1(14字內)","亮點2(14字內)","亮點3(14字內)"],"lines":["第一句台詞","第二句台詞","第三句結尾台詞"]}',
        },
        {
          role: 'user',
          content: `短片主題：「${theme}」。請直接回傳 JSON。`,
        },
      ];
    } else {
      // mode === 'chat'
      const avatar = body.avatarName || 'JCMKEC 校園主持同學';
      const userMsg = (body.message || '你好！請介紹一下 JCMKEC 校園 VTuber 廣播台！').slice(
        0,
        300
      );
      const history = (body.history || []).slice(-6).map((h) => ({
        role: h.role,
        content: h.content.slice(0, 250),
      }));

      messages = [
        {
          role: 'system',
          content: `你是「${avatar}」，JCMKEC 校園 VTuber 互動廣播台的陽光虛擬學長／學姊。請用親切、有朝氣、正向健康的繁體中文（可自然融入校園生活感，若對方用英文提問則用友善英文回答）回應師生或開放日來賓，字數控制在 35～85 字以便語音朗讀對嘴。同時挑選一個最適合搭配這句話的角色動作 pose（只能從 peace_sign, thumbs_up, ok_sign, fist_cheer, wave_hand, both_hands_up, polite_nod, big_laugh 擇一），並給出身後 3D 黑板的重點粉筆字。請只輸出純 JSON：{"reply":"口語回答內容","pose":"peace_sign","blackboardTitle":"黑板小標題(14字內)","blackboardBullets":["黑板重點1(14字內)","黑板重點2(14字內)"]}`,
        },
        ...history,
        {
          role: 'user',
          content: userMsg,
        },
      ];
    }

    let lastErrText = '免費模型暫時忙碌中';
    let usedModel = primaryModel;
    let rawContent = '';

    // 依序嘗試所選免費模型與備援免費模型，避免單一免費節點 429 限流導致失敗
    for (const modelId of candidateModels) {
      try {
        const orRes = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': 'https://vtuber-ai-motion-game.vercel.app',
            'X-Title': 'JCMKEC Campus VTuber Studio',
          },
          body: JSON.stringify({
            model: modelId,
            messages,
            temperature: 0.75,
            max_tokens: 500,
          }),
        });

        if (orRes.status === 401 || orRes.status === 403) {
          return NextResponse.json(
            { error: 'OpenRouter API Key 無效或已過期，請檢查金鑰是否正確（sk-or-v1-...）。' },
            { status: 401 }
          );
        }

        if (!orRes.ok) {
          const errJson = (await orRes.json().catch(() => ({}))) as {
            error?: { message?: string };
          };
          lastErrText = errJson?.error?.message || `HTTP ${orRes.status}`;
          continue;
        }

        const data = (await orRes.json()) as {
          model?: string;
          choices?: { message?: { content?: string } }[];
        };
        const content = data.choices?.[0]?.message?.content?.trim() || '';
        if (content) {
          rawContent = content;
          usedModel = data.model || modelId;
          break;
        }
      } catch (e: unknown) {
        lastErrText = e instanceof Error ? e.message : '網路連線失敗';
      }
    }

    if (!rawContent) {
      return NextResponse.json(
        { error: `OpenRouter 免費模型回應失敗（${lastErrText}），請稍後再試或切換其他 :free 模型。` },
        { status: 502 }
      );
    }

    const parsed = extractJsonObject(rawContent);

    if (body.mode === 'quiz') {
      const opts = (parsed?.options as Record<string, string> | undefined) || {};
      const rawAns = String(parsed?.answer || 'A')
        .trim()
        .toUpperCase();
      const answer: 'A' | 'B' | 'C' =
        rawAns === 'B' ? 'B' : rawAns === 'C' ? 'C' : 'A';

      const quiz: CampusQuizQuestion = {
        topic: body.topic || '校園常識',
        question: String(
          parsed?.question || '在鏡頭前比出哪個手勢代表「勝利與開心合照」？'
        ).slice(0, 60),
        options: {
          A: String(opts.A || '勝利 V 字手勢').slice(0, 22),
          B: String(opts.B || '雙手抱胸').slice(0, 22),
          C: String(opts.C || '閉上眼睛').slice(0, 22),
        },
        answer,
        explanation: String(
          parsed?.explanation || '答對啦！保持陽光笑容與活力就是最棒的校園精神！'
        ).slice(0, 90),
      };
      return NextResponse.json({ ok: true, model: usedModel, quiz });
    }

    if (body.mode === 'teleprompter') {
      const bullets = Array.isArray(parsed?.blackboardBullets)
        ? (parsed?.blackboardBullets as unknown[]).map((x) => String(x).slice(0, 22)).slice(0, 3)
        : ['開放日 AI 動捕體驗 ✨', '歡迎全校師生同樂！', '♪ 活力滿分 100% ♪'];
      const lines = Array.isArray(parsed?.lines)
        ? (parsed?.lines as unknown[]).map((x) => String(x).slice(0, 70)).slice(0, 4)
        : [
            '大家好！歡迎來到 JCMKEC 校園 VTuber 互動廣播台！ [熱情揮手 👋]',
            '只要站在鏡頭前，角色就會 1:1 同步你的表情與五指手勢喔！ [比V ✌️]',
            '快來一起錄製專屬短片，掃 QR Code 帶回手機留念吧！ [比讚 👍]',
          ];

      const script: CampusTeleprompterScript = {
        blackboardTitle: String(parsed?.blackboardTitle || body.theme || 'JCMKEC 校園廣播').slice(
          0,
          22
        ),
        blackboardBullets: bullets,
        lines,
      };
      return NextResponse.json({ ok: true, model: usedModel, script });
    }

    // chat fallback-safe parsing
    const rawPose = String(parsed?.pose || 'peace_sign') as DemoPoseKey;
    const pose: DemoPoseKey = VALID_POSES.includes(rawPose) ? rawPose : 'wave_hand';
    const cleanFallbackReply = rawContent
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/[{}"]/g, '')
      .trim()
      .slice(0, 140);

    const chat: CampusChatReply = {
      reply: String(parsed?.reply || cleanFallbackReply || '哈囉！很高興在 JCMKEC 校園廣播台見到你！✨'),
      pose,
      blackboardTitle: parsed?.blackboardTitle
        ? String(parsed.blackboardTitle).slice(0, 20)
        : undefined,
      blackboardBullets: Array.isArray(parsed?.blackboardBullets)
        ? (parsed.blackboardBullets as unknown[]).map((x) => String(x).slice(0, 22)).slice(0, 3)
        : undefined,
    };

    return NextResponse.json({ ok: true, model: usedModel, chat });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'AI 請求處理失敗';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
