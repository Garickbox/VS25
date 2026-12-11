import { activeKey, activeModel, hasKey, type LlmSettings } from './settings';

export interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string; }

export async function callLlm(messages: ChatMessage[], settings: LlmSettings): Promise<string> {
  if (!hasKey(settings)) throw new Error('API-ключ не задан. Открой Настройки → LLM.');
  if (settings.provider === 'gemini') return callGemini(messages, settings);
  return callOpenAiCompat(messages, settings);
}

async function callOpenAiCompat(messages: ChatMessage[], s: LlmSettings): Promise<string> {
  const url = s.provider === 'custom'
    ? s.customBaseUrl.trim().replace(/\/+$/, '')
    : 'https://api.deepseek.com/v1/chat/completions';
  const endpoint = url.endsWith('/chat/completions') ? url : `${url}/chat/completions`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeKey(s)}` },
    body: JSON.stringify({
      model: activeModel(s),
      messages,
      temperature: s.temperature,
      max_tokens: s.maxTokens,
      response_format: { type: 'json_object' },
    }),
  });
  if (!res.ok) throw new Error(`LLM ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('LLM вернул пустой ответ');
  return content;
}

async function callGemini(messages: ChatMessage[], s: LlmSettings): Promise<string> {
  const model = activeModel(s);
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
  const user = messages.filter((m) => m.role !== 'system').map((m) => m.content).join('\n');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(activeKey(s))}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: system ? { parts: [{ text: system }] } : undefined,
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: { temperature: s.temperature, maxOutputTokens: s.maxTokens, responseMimeType: 'application/json' },
    }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
  const data = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  const content = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('');
  if (!content) throw new Error('Gemini вернул пустой ответ');
  return content;
}

export async function testLlm(settings: LlmSettings): Promise<string> {
  return (await callLlm([
    { role: 'system', content: 'Отвечай одним словом.' },
    { role: 'user', content: 'Скажи «ок».' },
  ], settings)).slice(0, 100);
}
