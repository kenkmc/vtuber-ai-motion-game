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

const AUTO_ROUTER: OpenRouterModelOption = {
  id: 'openrouter/free',
  label: '⚡ 自動挑選可用免費模型 (openrouter/free，推薦)',
};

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

interface OpenRouterModelRaw {
  id: string;
  name?: string;
  pricing?: { prompt?: string; completion?: string; request?: string };
  architecture?: { output_modalities?: string[]; modality?: string };
}

// 伺服器端快取 OpenRouter 即時免費模型清單（10 分鐘），避免寫死的舊模型 ID 下架後失效
let freeModelCache: { at: number; models: OpenRouterModelOption[] } | null = null;
const CACHE_TTL_MS = 10 * 60 * 1000;

function isZeroPrice(v?: string): boolean {
  if (v === undefined || v === null || v === '') return true;
  const n = Number(v);
  return Number.isFinite(n) && n === 0;
}

function scoreFreeModelQuality(id: string): number {
  const lower = id.toLowerCase();
  if (lower.startsWith('~') || lower.includes('toolcall')) return -10;
  if (lower.includes('gemma-4-31b') || lower.includes('gemma-3-27b')) return 100;
  if (lower.includes('glm-5') || lower.includes('qwen') || lower.includes('deepseek')) return 95;
  if (lower.includes('gemma')) return 90;
  if (lower.includes('llama-3.3') || lower.includes('nemotron-3-ultra') || lower.includes('nemotron-3.5')) return 85;
  if (lower.includes('mistral') || lower.includes('muse')) return 75;
  if (lower.includes('reasoning')) return 60;
  return 50;
}

async function fetchLiveFreeModels(force = false): Promise<OpenRouterModelOption[]> {
  if (!force && freeModelCache && Date.now() - freeModelCache.at < CACHE_TTL_MS) {
    return freeModelCache.models;
  }

  try {
    const res = await fetch('https://openrouter.ai/api/v1/models', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { data?: OpenRouterModelRaw[] };

    const items: { id: string; label: string; score: number }[] = [];
    for (const m of data.data ?? []) {
      // 嚴格只納入官方 :free 後綴且計費全為 $0 的文字模型（排除音樂／圖片預覽模型與非免費模型）
      if (m.id === 'openrouter/free' || !m.id.endsWith(':free')) continue;
      if (m.id.startsWith('~')) continue;

      const p = m.pricing;
      const free = isZeroPrice(p?.prompt) && isZeroPrice(p?.completion) && isZeroPrice(p?.request);
      if (!free) continue;

      const outs = m.architecture?.output_modalities;
      const modality = m.architecture?.modality || '';
      const textOut = outs ? outs.includes('text') : modality.endsWith('->text') || modality === '';
      if (!textOut) continue;

      items.push({
        id: m.id,
        label: `🆓 ${m.name || m.id}`,
        score: scoreFreeModelQuality(m.id),
      });
    }

    items.sort((a, b) => b.score - a.score);
    const list: OpenRouterModelOption[] = [
      AUTO_ROUTER,
      ...items.map(({ id, label }) => ({ id, label })),
    ];

    freeModelCache = { at: Date.now(), models: list };
    return list;
  } catch {
    return freeModelCache?.models ?? [AUTO_ROUTER];
  }
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  if (first === -1 || last <= first) return null;
  try {
    return JSON.parse(cleaned.slice(first, last + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** 將 OpenRouter 錯誤訊息翻譯成老師看得懂的中文指引 */
function explainOpenRouterError(status: number, rawMsg: string): string {
  const msg = rawMsg.toLowerCase();
  if (msg.includes('data policy') || msg.includes('privacy') || msg.includes('no endpoints found')) {
    return '免費模型需要開啟 OpenRouter 隱私設定：請到 https://openrouter.ai/settings/privacy ，開啟「Enable free endpoints that may train on inputs」與「Enable free endpoints that may publish prompts」後再試。';
  }
  if (status === 402 || msg.includes('credit') || msg.includes('insufficient') || msg.includes('not free')) {
    return '此模型不是免費模型或帳戶沒有額度。請在模型選單選「⚡ 自動挑選可用免費模型」或任何標示 🆓 的模型。';
  }
  if (status === 429 || msg.includes('rate limit')) {
    return '免費模型目前請求太多（每分鐘約 20 次、每日約 50 次上限）。請稍等 1 分鐘再試，或換另一個 🆓 模型。';
  }
  if (msg.includes('not a valid model') || msg.includes('model not found') || status === 404) {
    return '這個模型已被 OpenRouter 下架。請按「同步最新免費清單」後重新選擇。';
  }
  return rawMsg || `HTTP ${status}`;
}

export async function GET(req: NextRequest) {
  const hasServerKey = Boolean(process.env.OPENROUTER_API_KEY?.trim());
  const force = req.nextUrl.searchParams.get('live') === '1';
  const models = await fetchLiveFreeModels(force);
  return NextResponse.json({ hasServerKey, models });
}

export async function POST(req: NextRequest) {
  try {
    const clientKey = req.headers.get('x-openrouter-key')?.trim() || '';
    const apiKey = clientKey || process.env.OPENROUTER_API_KEY?.trim() || '';

    if (!apiKey) {
      return NextResponse.json(
        { error: '請先輸入 OpenRouter API Key（sk-or-v1-...），或在 Vercel 設定 OPENROUTER_API_KEY。' },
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

    // 以 OpenRouter 即時清單驗證：只有目前真的 $0 的模型才會被呼叫，確保零費用
    const liveFree = await fetchLiveFreeModels();
    const liveIds = new Set(liveFree.map((m) => m.id));
    const requested = body.model?.trim() || 'openrouter/free';
    const primary = liveIds.has(requested) ? requested : 'openrouter/free';

    // 備援順序：所選模型 → 官方自動免費路由 → 清單中其他免費模型（最多試 4 個）
    const candidates = Array.from(
      new Set([primary, 'openrouter/free', ...liveFree.map((m) => m.id)])
    ).slice(0, 4);

    let messages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [];

    if (body.mode === 'quiz') {
      const topic = (body.topic || '校園趣味科學與常識').slice(0, 80);
      const diff = body.difficulty || '中學趣味互動';
      messages = [
        {
          role: 'system',
          content:
            '你是「JCMKEC 校園 VTuber 互動廣播台」的 AI 出題老師。請使用繁體中文（適合香港中學生，健康正向有趣），針對指定主題出一題三選一（A/B/C）選擇題，讓學生在鏡頭前比手勢搶答（✌️=A, 👍=B, 👌=C）。題目與選項務必簡潔以便寫在黑板上。只輸出純 JSON：{"question":"題目(32字內)","options":{"A":"選項A(12字內)","B":"選項B(12字內)","C":"選項C(12字內)"},"answer":"A或B或C","explanation":"簡短答案解析(45字內)"}',
        },
        {
          role: 'user',
          content: `出題主題：「${topic}」（難度：${diff}，隨機種子：${Math.floor(Math.random() * 9999)}）。請直接回傳 JSON。`,
        },
      ];
    } else if (body.mode === 'teleprompter') {
      const theme = (body.theme || 'JCMKEC 校園開放日歡迎大家').slice(0, 80);
      messages = [
        {
          role: 'system',
          content:
            '你是「JCMKEC 校園 VTuber 互動廣播台」的校園導演。學生準備錄製 15 秒校園 VTuber 短片。請用繁體中文設計：(1) 黑板大標題與 3 條粉筆亮點；(2) 3 句活潑的主持台詞（可加手勢提示如 [比V ✌️]、[揮手 👋]、[比讚 👍]）。只輸出純 JSON：{"blackboardTitle":"標題(14字內)","blackboardBullets":["亮點1","亮點2","亮點3"],"lines":["台詞1","台詞2","台詞3"]}',
        },
        { role: 'user', content: `短片主題：「${theme}」。請直接回傳 JSON。` },
      ];
    } else {
      const avatar = body.avatarName || 'JCMKEC 校園主持同學';
      const userMsg = (body.message || '你好！').slice(0, 300);
      const history = (body.history || []).slice(-6).map((h) => ({
        role: h.role,
        content: h.content.slice(0, 250),
      }));
      messages = [
        {
          role: 'system',
          content: `你是「${avatar}」，JCMKEC 校園 VTuber 互動廣播台的陽光虛擬學長／學姊。請用親切、正向的繁體中文（對方用英文則用英文）回答，35～85 字以便語音朗讀。同時挑選一個動作 pose（只能從 peace_sign, thumbs_up, ok_sign, fist_cheer, wave_hand, both_hands_up, polite_nod, big_laugh 擇一），並給黑板重點。只輸出純 JSON：{"reply":"回答","pose":"peace_sign","blackboardTitle":"小標題(14字內)","blackboardBullets":["重點1","重點2"]}`,
        },
        ...history,
        { role: 'user', content: userMsg },
      ];
    }

    let rawContent = '';
    let usedModel = primary;
    const errors: string[] = [];

    for (const modelId of candidates) {
      try {
        const orRes = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': 'https://vtuber-ai-motion-game.vercel.app',
            'X-Title': 'JCMKEC Campus VTuber Studio',
          },
          body: JSON.stringify({ model: modelId, messages, temperature: 0.75, max_tokens: 1200 }),
        });

        if (orRes.status === 401) {
          return NextResponse.json(
            { error: 'OpenRouter API Key 無效或已被停用，請到 https://openrouter.ai/keys 重新建立後貼上。' },
            { status: 401 }
          );
        }

        if (!orRes.ok) {
          const errJson = (await orRes.json().catch(() => ({}))) as {
            error?: { message?: string; metadata?: { raw?: string } };
          };
          const raw = errJson?.error?.metadata?.raw || errJson?.error?.message || '';
          errors.push(`${modelId}: ${explainOpenRouterError(orRes.status, raw)}`);
          continue;
        }

        const data = (await orRes.json()) as {
          model?: string;
          choices?: { message?: { content?: string } }[];
          error?: { message?: string };
        };
        if (data.error?.message) {
          errors.push(`${modelId}: ${explainOpenRouterError(200, data.error.message)}`);
          continue;
        }
        const content = data.choices?.[0]?.message?.content?.trim() || '';
        if (content) {
          rawContent = content;
          usedModel = data.model || modelId;
          break;
        }
        errors.push(`${modelId}: 模型回傳空白內容`);
      } catch (e: unknown) {
        errors.push(`${modelId}: ${e instanceof Error ? e.message : '網路連線失敗'}`);
      }
    }

    if (!rawContent) {
      // 優先顯示最具指引性的錯誤（隱私設定 > 額度 > 限流）
      const priority =
        errors.find((e) => e.includes('隱私設定')) ||
        errors.find((e) => e.includes('不是免費')) ||
        errors.find((e) => e.includes('請求太多')) ||
        errors[0] ||
        '免費模型暫時無回應';
      return NextResponse.json(
        { error: priority.replace(/^[^:]+:\s*/, ''), details: errors },
        { status: 502 }
      );
    }

    const parsed = extractJsonObject(rawContent);

    if (body.mode === 'quiz') {
      const opts = (parsed?.options as Record<string, string> | undefined) || {};
      const rawAns = String(parsed?.answer || 'A').trim().toUpperCase();
      const answer: 'A' | 'B' | 'C' = rawAns.startsWith('B') ? 'B' : rawAns.startsWith('C') ? 'C' : 'A';
      const quiz: CampusQuizQuestion = {
        topic: body.topic || '校園常識',
        question: String(parsed?.question || '在鏡頭前比出哪個手勢代表「勝利」？').slice(0, 60),
        options: {
          A: String(opts.A || '勝利 V 字手勢').slice(0, 22),
          B: String(opts.B || '雙手抱胸').slice(0, 22),
          C: String(opts.C || '閉上眼睛').slice(0, 22),
        },
        answer,
        explanation: String(parsed?.explanation || '答對啦！保持陽光笑容就是最棒的校園精神！').slice(0, 90),
      };
      return NextResponse.json({ ok: true, model: usedModel, quiz });
    }

    if (body.mode === 'teleprompter') {
      const bullets = Array.isArray(parsed?.blackboardBullets)
        ? (parsed.blackboardBullets as unknown[]).map((x) => String(x).slice(0, 22)).slice(0, 3)
        : ['開放日 AI 動捕體驗 ✨', '歡迎全校師生同樂！', '♪ 活力滿分 100% ♪'];
      const lines = Array.isArray(parsed?.lines)
        ? (parsed.lines as unknown[]).map((x) => String(x).slice(0, 70)).slice(0, 4)
        : [
            '大家好！歡迎來到 JCMKEC 校園 VTuber 互動廣播台！ [揮手 👋]',
            '只要站在鏡頭前，角色就會同步你的表情與手勢喔！ [比V ✌️]',
            '快來錄製專屬短片，掃 QR Code 帶回手機留念吧！ [比讚 👍]',
          ];
      const script: CampusTeleprompterScript = {
        blackboardTitle: String(parsed?.blackboardTitle || body.theme || 'JCMKEC 校園廣播').slice(0, 22),
        blackboardBullets: bullets,
        lines,
      };
      return NextResponse.json({ ok: true, model: usedModel, script });
    }

    const rawPose = String(parsed?.pose || 'wave_hand') as DemoPoseKey;
    const pose: DemoPoseKey = VALID_POSES.includes(rawPose) ? rawPose : 'wave_hand';
    const fallbackReply = rawContent
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/[{}"]/g, '')
      .trim()
      .slice(0, 140);

    const chat: CampusChatReply = {
      reply: String(parsed?.reply || fallbackReply || '哈囉！很高興在 JCMKEC 校園廣播台見到你！✨'),
      pose,
      blackboardTitle: parsed?.blackboardTitle ? String(parsed.blackboardTitle).slice(0, 20) : undefined,
      blackboardBullets: Array.isArray(parsed?.blackboardBullets)
        ? (parsed.blackboardBullets as unknown[]).map((x) => String(x).slice(0, 22)).slice(0, 3)
        : undefined,
    };
    return NextResponse.json({ ok: true, model: usedModel, chat });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'AI 請求處理失敗' },
      { status: 500 }
    );
  }
}
