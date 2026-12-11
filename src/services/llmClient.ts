import { activeKey, activeModel, hasKey, type LlmSettings } from './settings';
export interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string; }

export async function callLlm(messages: ChatMessage[], s: LlmSettings): Promise<string> {
  if (!hasKey(s)) throw new Error('API-ключ не задан. Открой Настройки LLM.');
  if (s.provider === 'gemini') return callGemini(messages, s);
  return callOpenAi(messages, s);
}

async function callOpenAi(messages: ChatMessage[], s: LlmSettings): Promise<string> {
  const raw = s.provider === 'custom' ? s.customBaseUrl.trim() : 'https://api.deepseek.com/v1/chat/completions';
  const url = raw.endsWith('/chat/completions') ? raw : `${raw.replace(/\/+$/, '')}/chat/completions`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeKey(s)}` },
    body: JSON.stringify({ model: activeModel(s), messages, temperature: s.temperature, max_tokens: s.maxTokens, response_format: { type: 'json_object' } }),
  });
  if (!res.ok) throw new Error(`LLM ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
  const data = await res.json() as { choices?: Array<{ message?: { content?: string } }> };
  const out = data.choices?.[0]?.message?.content;
  if (!out) throw new Error('LLM вернул пустой ответ');
  return out;
}

async function callGemini(messages: ChatMessage[], s: LlmSettings): Promise<string> {
  const sys = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
  const user = messages.filter((m) => m.role !== 'system').map((m) => m.content).join('\n');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(activeModel(s))}:generateContent?key=${encodeURIComponent(activeKey(s))}`;
  const res = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: sys ? { parts: [{ text: sys }] } : undefined,
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: { temperature: s.temperature, maxOutputTokens: s.maxTokens, responseMimeType: 'application/json' },
    }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
  const data = await res.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  const out = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('');
  if (!out) throw new Error('Gemini вернул пустой ответ');
  return out;
}

export async function testLlm(s: LlmSettings): Promise<string> {
  return (await callLlm([{ role: 'system', content: 'Отвечай одним словом.' }, { role: 'user', content: 'Скажи «ок».' }], s)).slice(0, 100);
}
