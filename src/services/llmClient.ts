import { activeKey, activeModel, hasKey, modelsFor, type LlmSettings } from './settings';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

function stripThinking(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

function resolveChatUrl(s: LlmSettings): string {
  if (s.provider === 'custom') {
    const raw = s.customBaseUrl.trim();
    return raw.endsWith('/chat/completions') ? raw : `${raw.replace(/\/+$/, '')}/chat/completions`;
  }
  if (s.provider === 'kilo') return 'https://api.kilo.ai/api/gateway/chat/completions';
  return 'https://api.deepseek.com/v1/chat/completions';
}

function candidateModels(s: LlmSettings): string[] {
  const primary = activeModel(s).trim();
  const presets = modelsFor(s.provider).map((m) => m.id);
  return Array.from(new Set([primary, ...presets].filter(Boolean))).slice(0, 4);
}

/** Схема DeepApk: авто-fallback по совместимым моделям, Kilo anonymous, очистка <think>. */
export async function callLlm(messages: ChatMessage[], s: LlmSettings): Promise<string> {
  if (!hasKey(s)) throw new Error('API-ключ не задан. Откройте Настройки LLM.');
  const models = candidateModels(s);
  let lastErr: unknown;
  for (const model of models) {
    try {
      return s.provider === 'gemini'
        ? await callGemini(messages, s, model)
        : await callOpenAi(messages, s, model);
    } catch (e) {
      lastErr = e;
      const msg = e instanceof Error ? e.message : String(e);
      if (!/429|5\d\d|model|not found|unavailable|rate/i.test(msg)) break;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr ?? 'Ошибка LLM'));
}

async function callOpenAi(messages: ChatMessage[], s: LlmSettings, model: string): Promise<string> {
  const isReasoner = /reasoner|r1/i.test(model);
  const body: Record<string, unknown> = {
    model,
    messages,
    max_tokens: s.maxTokens,
  };
  if (!isReasoner) {
    body.temperature = s.temperature;
    body.response_format = { type: 'json_object' };
  }
  const key = activeKey(s);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (key && (s.provider !== 'kilo' || key !== 'anonymous')) headers.Authorization = `Bearer ${key}`;
  else if (s.provider === 'kilo') headers.Authorization = 'Bearer anonymous';

  const res = await fetch(resolveChatUrl(s), {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`LLM ${res.status}: ${(await res.text().catch(() => '')).slice(0, 220)}`);
  const data = await res.json() as { choices?: Array<{ message?: { content?: string } }> };
  const raw = data.choices?.[0]?.message?.content;
  const out = raw ? stripThinking(raw) : '';
  if (!out) throw new Error('LLM вернул пустой ответ');
  return out;
}

async function callGemini(messages: ChatMessage[], s: LlmSettings, model: string): Promise<string> {
  const sys = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
  const user = messages.filter((m) => m.role !== 'system').map((m) => m.content).join('\n');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(activeKey(s))}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: sys ? { parts: [{ text: sys }] } : undefined,
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: { temperature: s.temperature, maxOutputTokens: s.maxTokens, responseMimeType: 'application/json' },
    }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text().catch(() => '')).slice(0, 220)}`);
  const data = await res.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  const raw = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  const out = stripThinking(raw);
  if (!out) throw new Error('Gemini вернул пустой ответ');
  return out;
}

export async function testLlm(s: LlmSettings): Promise<string> {
  const reply = await callLlm(
    [{ role: 'system', content: 'Верни короткий JSON {"status":"ok"}.' }, { role: 'user', content: 'Проверка связи.' }],
    s,
  );
  return reply.slice(0, 120);
}
