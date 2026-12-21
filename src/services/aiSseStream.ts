import { builtinCaps, type AiSettings } from './aiCatalog';

export interface ChatTurn {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface StreamCallbacks {
  onReasoning?: (delta: string) => void;
  onContent?: (delta: string) => void;
  onStatus?: (message: string) => void;
  onUsage?: (usageLabel: string, usedModel: string, fallbackUsed: boolean) => void;
}

export interface RawStreamResult {
  content: string;
  reasoning: string;
  truncated: boolean;
  usageLabel: string;
}

function suffixHold(str: string, tag: string): number {
  const maxK = Math.min(str.length, tag.length - 1);
  for (let k = maxK; k >= 1; k -= 1) {
    if (tag.startsWith(str.slice(-k))) return k;
  }
  return 0;
}

export async function runSingleOpenAiStream(
  s: AiSettings,
  modelName: string,
  turns: ChatTurn[],
  endpointUrl: string,
  rawKey: string,
  isDirectDeepSeek: boolean,
  supportedParams: string[],
  supportsThinking: boolean,
  callbacks: StreamCallbacks,
  signal?: AbortSignal
): Promise<RawStreamResult> {
  const key = rawKey.trim();
  if (!key) throw new Error(`Не задан API-ключ (${s.provider})`);

  const caps = builtinCaps(s.provider, modelName);
  const ml = modelName.toLowerCase();
  const dsThinking = isDirectDeepSeek || ml.includes('deepseek') || ml.includes('glm');
  const knownCaps = supportedParams.length > 0;
  const effThink = knownCaps ? supportsThinking : caps.supportsThinking;
  const wantThinking = s.thinkingEnabled || effThink;

  const body: Record<string, unknown> = {
    model: modelName,
    messages: turns,
    stream: true,
    max_tokens: s.maxTokens,
    stream_options: { include_usage: true },
  };

  let sentThinking = false;
  if (!effThink && knownCaps) {
    // Живая модель из /models без reasoning — не отправляем несовместимые поля
  } else if (dsThinking) {
    body.thinking = { type: wantThinking ? 'enabled' : 'disabled' };
    sentThinking = wantThinking;
  } else if (wantThinking) {
    if (supportedParams.includes('reasoning')) body.reasoning = { effort: 'high' };
    else body.reasoning_effort = 'high';
    sentThinking = true;
  }
  if (!sentThinking) body.temperature = s.temperature;
  if (isDirectDeepSeek && s.webSearchEnabled) {
    body.tools = [{ type: 'deepseek_web_search' }, { type: 'deepseek_read_url' }];
  }

  const resp = await fetch(endpointUrl, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });

  if (!resp.ok || !resp.body) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`${s.provider.toUpperCase()} ${resp.status}: ${errText.slice(0, 300)}`);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let content = '';
  let reasoning = '';
  let usageLabel = '';
  let truncated = false;
  let inThink = false;
  let thinkBuf = '';

  const emitChunk = (rawChunk: string) => {
    let rem = thinkBuf + rawChunk;
    thinkBuf = '';
    while (rem.length > 0) {
      const tag = inThink ? '</think>' : '<think>';
      const idx = rem.indexOf(tag);
      if (idx >= 0) {
        const seg = rem.slice(0, idx);
        if (seg) {
          if (inThink) { reasoning += seg; callbacks.onReasoning?.(seg); }
          else { content += seg; callbacks.onContent?.(seg); }
        }
        rem = rem.slice(idx + tag.length);
        inThink = !inThink;
      } else {
        const h = suffixHold(rem, tag);
        const seg = h > 0 ? rem.slice(0, -h) : rem;
        thinkBuf = h > 0 ? rem.slice(-h) : '';
        if (seg) {
          if (inThink) { reasoning += seg; callbacks.onReasoning?.(seg); }
          else { content += seg; callbacks.onContent?.(seg); }
        }
        rem = '';
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const rawLine of lines) {
      const l = rawLine.trim();
      if (!l.startsWith('data: ')) continue;
      const jsonStr = l.slice(6).trim();
      if (jsonStr === '[DONE]') continue;
      try {
        const obj = JSON.parse(jsonStr) as {
          error?: { message?: string };
          usage?: {
            prompt_tokens?: number;
            completion_tokens?: number;
            prompt_cache_hit_tokens?: number;
            prompt_tokens_details?: { cached_tokens?: number };
          };
          choices?: Array<{
            finish_reason?: string;
            delta?: { content?: string; reasoning_content?: string; reasoning?: string };
          }>;
        };
        if (obj.error?.message) throw new Error(obj.error.message);
        if (obj.usage) {
          const p = obj.usage.prompt_tokens ?? 0;
          const c = obj.usage.completion_tokens ?? 0;
          const h = obj.usage.prompt_cache_hit_tokens ?? obj.usage.prompt_tokens_details?.cached_tokens ?? 0;
          if (p > 0 || c > 0) usageLabel = `↑${p}${p > 0 && h > 0 ? ` ⚡${Math.round((h * 100) / p)}%` : ''} ↓${c}`;
        }
        const ch = obj.choices?.[0];
        if (!ch) continue;
        if (ch.finish_reason === 'length') truncated = true;
        const rText = ch.delta?.reasoning_content || ch.delta?.reasoning || '';
        if (rText) { reasoning += rText; callbacks.onReasoning?.(rText); }
        if (ch.delta?.content) emitChunk(ch.delta.content);
      } catch (e) {
        if (e instanceof Error && !jsonStr.startsWith('{')) throw e;
      }
    }
  }

  if (thinkBuf) {
    if (inThink) { reasoning += thinkBuf; callbacks.onReasoning?.(thinkBuf); }
    else { content += thinkBuf; callbacks.onContent?.(thinkBuf); }
  }
  return { content, reasoning, truncated, usageLabel };
}

export async function runSingleGeminiStream(
  s: AiSettings,
  modelName: string,
  turns: ChatTurn[],
  callbacks: StreamCallbacks,
  signal?: AbortSignal
): Promise<RawStreamResult> {
  const key = s.geminiApiKey.trim();
  if (!key) throw new Error('Не задан API-ключ (Google Gemini)');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:streamGenerateContent?alt=sse`;
  const systemTurn = turns.find((t) => t.role === 'system');
  const contents = turns
    .filter((t) => t.role !== 'system')
    .map((t) => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: t.content }] }));

  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents,
      systemInstruction: systemTurn ? { parts: [{ text: systemTurn.content }] } : undefined,
      generationConfig: { maxOutputTokens: s.maxTokens, temperature: s.temperature },
    }),
    signal,
  });

  if (!resp.ok || !resp.body) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`GEMINI ${resp.status}: ${errText.slice(0, 300)}`);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let content = '';
  let reasoning = '';
  let truncated = false;
  let usageLabel = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const rawLine of lines) {
      const l = rawLine.trim();
      if (!l.startsWith('data: ')) continue;
      const jsonStr = l.slice(6).trim();
      if (jsonStr === '[DONE]') continue;
      try {
        const o = JSON.parse(jsonStr) as {
          usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
          candidates?: Array<{
            finishReason?: string;
            content?: { parts?: Array<{ text?: string; thought?: boolean }> };
          }>;
        };
        if (o.usageMetadata) usageLabel = `↑${o.usageMetadata.promptTokenCount ?? 0} ↓${o.usageMetadata.candidatesTokenCount ?? 0}`;
        const cand = o.candidates?.[0];
        if (!cand) continue;
        if (cand.finishReason === 'MAX_TOKENS') truncated = true;
        for (const pt of cand.content?.parts ?? []) {
          if (!pt.text) continue;
          if (pt.thought) { reasoning += pt.text; callbacks.onReasoning?.(pt.text); }
          else { content += pt.text; callbacks.onContent?.(pt.text); }
        }
      } catch {
        // ignore partial chunk
      }
    }
  }
  return { content, reasoning, truncated, usageLabel };
}
