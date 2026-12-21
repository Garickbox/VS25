import {
  AI_PROVIDERS,
  DEFAULT_AI_SETTINGS,
  builtinCaps,
  formatContextLength,
  getBuiltinModels,
  sortModels,
  type AiProviderId,
  type AiSettings,
  type ModelCapabilities,
  type ModelMeta,
  type ProviderMeta,
} from './aiCatalog';
import {
  runSingleGeminiStream,
  runSingleOpenAiStream,
  type ChatTurn,
  type RawStreamResult,
  type StreamCallbacks,
} from './aiSseStream';

export {
  AI_PROVIDERS,
  DEFAULT_AI_SETTINGS,
  formatContextLength,
  getBuiltinModels,
  type AiProviderId,
  type AiSettings,
  type ChatTurn,
  type ModelCapabilities,
  type ModelMeta,
  type ProviderMeta,
  type StreamCallbacks,
};

export interface BalanceInfo {
  isAvailable: boolean;
  text: string;
}

export interface StreamResult extends RawStreamResult {
  usedModel: string;
  fallbackUsed: boolean;
}

const STORAGE_SETTINGS_KEY = 'vs25_deepapk_ai_settings_v1';
const STORAGE_MODELS_PREFIX = 'vs25_deepapk_models_cache_';
const BAD_WORDS = ['lyria', 'whisper', 'tts', 'embedding', 'image', 'audio', 'rerank', 'moderation', 'dall-e', 'stable-diffusion', 'toolcall'];

export function loadAiSettings(): AiSettings {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    return raw ? { ...DEFAULT_AI_SETTINGS, ...JSON.parse(raw) } : DEFAULT_AI_SETTINGS;
  } catch {
    return DEFAULT_AI_SETTINGS;
  }
}

export function saveAiSettings(settings: AiSettings): void {
  try {
    localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}

export function getActiveModel(s: AiSettings): string {
  if (s.provider === 'custom') return s.customModel;
  if (s.provider === 'kilo') return s.kiloModel;
  if (s.provider === 'gemini') return s.geminiModel;
  return s.model;
}

export function withActiveModel(s: AiSettings, model: string): AiSettings {
  const m = model.trim();
  if (s.provider === 'custom') return { ...s, customModel: m };
  if (s.provider === 'kilo') return { ...s, kiloModel: m };
  if (s.provider === 'gemini') return { ...s, geminiModel: m };
  return { ...s, model: m };
}

export function hasProviderKey(s: AiSettings, provider: AiProviderId = s.provider): boolean {
  if (provider === 'kilo') return true;
  if (provider === 'custom') return Boolean(s.customApiKey.trim() && s.customBaseUrl.trim());
  if (provider === 'gemini') return Boolean(s.geminiApiKey.trim());
  return Boolean(s.apiKey.trim());
}

export function loadCachedModels(provider: AiProviderId): ModelMeta[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_MODELS_PREFIX}${provider}`);
    if (!raw) return getBuiltinModels(provider);
    const parsed = JSON.parse(raw) as ModelMeta[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : getBuiltinModels(provider);
  } catch {
    return getBuiltinModels(provider);
  }
}

export async function fetchAndCacheModels(s: AiSettings): Promise<ModelMeta[]> {
  let url = 'https://api.deepseek.com/models';
  let key = s.apiKey.trim();
  if (s.provider === 'kilo') {
    url = 'https://ai-gateway.kilo.ai/api/v1/models';
    key = s.kiloApiKey.trim() || 'anonymous';
  } else if (s.provider === 'custom') {
    const b = s.customBaseUrl.trim().replace(/\/+$/, '');
    url = b.endsWith('/chat/completions') ? `${b.slice(0, -'/chat/completions'.length)}/models` : `${b}/models`;
    key = s.customApiKey.trim();
  } else if (s.provider === 'gemini') {
    url = 'https://generativelanguage.googleapis.com/v1beta/models';
    key = s.geminiApiKey.trim();
  }

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (key) {
    if (s.provider === 'gemini') headers['x-goog-api-key'] = key;
    else headers.Authorization = `Bearer ${key}`;
  }
  const resp = await fetch(url, { headers });
  if (!resp.ok) throw new Error(`Ошибка /models (${resp.status})`);
  const root = (await resp.json()) as Record<string, unknown>;
  const list: ModelMeta[] = [];

  if (s.provider === 'gemini') {
    const arr = Array.isArray(root.models) ? root.models : [];
    for (const item of arr) {
      const o = item as Record<string, unknown>;
      const name = String(o.name ?? '').trim();
      if (!name) continue;
      const methods = Array.isArray(o.supportedGenerationMethods) ? o.supportedGenerationMethods.map(String) : [];
      if (methods.length > 0 && !methods.includes('generateContent')) continue;
      const id = name.replace(/^models\//, '');
      const ctx = Number(o.inputTokenLimit ?? 0);
      list.push({
        id, tag: 'GEMINI', fitsFor: 'Уроки и проверка ответов', limits: `Контекст: ${formatContextLength(ctx) || '—'}`, recTemp: '0.5',
        caps: { isFree: false, supportsThinking: id.startsWith('gemini-'), supportsVision: id.startsWith('gemini-'), supportsTools: true, contextLength: ctx, supportedParams: [] },
      });
    }
  } else {
    const arr = Array.isArray(root.data) ? root.data : [];
    for (const item of arr) {
      const o = item as Record<string, unknown>;
      const id = String(o.id ?? '').trim();
      const low = id.toLowerCase();
      if (!id || id.startsWith('~') || BAD_WORDS.some((w) => low.includes(w))) continue;
      const pr = (o.pricing ?? null) as Record<string, unknown> | null;
      const isFree = Boolean(o.isFree) || low.endsWith(':free') || (pr !== null && Number(pr.prompt) === 0 && Number(pr.completion) === 0);
      const sp = Array.isArray(o.supported_parameters) ? o.supported_parameters.map(String) : [];
      const thinking = sp.some((p) => p.includes('reasoning')) || low.includes('reasoner') || low.includes('qwq') || low.includes('deepseek-r') || low.includes('glm') || low.includes('beam');
      const arch = (o.architecture ?? null) as Record<string, unknown> | null;
      const mods = Array.isArray(arch?.input_modalities) ? arch.input_modalities.map(String) : [];
      const ctx = Number(o.context_length ?? o.contextWindow ?? 0);
      list.push({
        id, tag: isFree ? `FREE · ${s.provider.toUpperCase()}` : s.provider.toUpperCase(),
        fitsFor: 'Чат и генерация уроков', limits: `Контекст: ${formatContextLength(ctx) || '—'}`, recTemp: '0.4',
        caps: { isFree, supportsThinking: thinking, supportsVision: mods.includes('image') || low.includes('-vl'), supportsTools: sp.length === 0 || sp.includes('tools'), contextLength: ctx, supportedParams: sp },
      });
    }
  }

  if (list.length === 0) throw new Error('Провайдер вернул пустой список моделей');
  const sorted = sortModels(s.provider, list);
  localStorage.setItem(`${STORAGE_MODELS_PREFIX}${s.provider}`, JSON.stringify(sorted));
  return sorted;
}

export async function fetchDeepSeekBalance(apiKey: string): Promise<BalanceInfo | null> {
  const key = apiKey.trim();
  if (!key) return null;
  try {
    const resp = await fetch('https://api.deepseek.com/user/balance', {
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
    });
    if (!resp.ok) return null;
    const obj = (await resp.json()) as { is_available?: boolean; balance_infos?: Array<{ total_balance?: string; currency?: string }> };
    const text = (obj.balance_infos ?? []).map((b) => `${b.total_balance ?? '0'} ${b.currency ?? ''}`.trim()).filter(Boolean).join(' · ') || '0.00';
    return { isAvailable: Boolean(obj.is_available), text };
  } catch {
    return null;
  }
}

export async function streamAiChat(
  settings: AiSettings,
  turns: ChatTurn[],
  callbacks: StreamCallbacks = {},
  options?: { continuation?: boolean; signal?: AbortSignal }
): Promise<StreamResult> {
  const prepared: ChatTurn[] = options?.continuation
    ? [...turns, { role: 'user', content: 'Продолжи строго с места обрыва без повторов.' }]
    : [...turns];

  const currentModel = getActiveModel(settings);
  const cached = loadCachedModels(settings.provider);
  const freePool = cached.filter((m) => m.caps.isFree && m.id !== currentModel).map((m) => m.id);
  const candidates = settings.provider === 'kilo' || settings.provider === 'custom' ? [currentModel, ...freePool].slice(0, 4) : [currentModel];

  let lastError: Error | null = null;
  for (let i = 0; i < candidates.length; i += 1) {
    const modelName = candidates[i];
    if (i > 0) callbacks.onStatus?.(`Модель занята, пробую резерв: ${modelName}...`);
    const meta = cached.find((m) => m.id === modelName);
    const caps = meta?.caps ?? builtinCaps(settings.provider, modelName);

    try {
      const result =
        settings.provider === 'gemini'
          ? await runSingleGeminiStream(settings, modelName, prepared, callbacks, options?.signal)
          : settings.provider === 'custom'
            ? await runSingleOpenAiStream(
                settings, modelName, prepared,
                (() => { const b = settings.customBaseUrl.trim().replace(/\/+$/, ''); return b.endsWith('/chat/completions') ? b : `${b}/chat/completions`; })(),
                settings.customApiKey, false, caps.supportedParams, caps.supportsThinking, callbacks, options?.signal
              )
            : settings.provider === 'kilo'
              ? await runSingleOpenAiStream(
                  settings, modelName, prepared, 'https://ai-gateway.kilo.ai/api/v1/chat/completions',
                  settings.kiloApiKey.trim() || 'anonymous', false, caps.supportedParams, caps.supportsThinking, callbacks, options?.signal
                )
              : await runSingleOpenAiStream(
                  settings, modelName, prepared, 'https://api.deepseek.com/chat/completions',
                  settings.apiKey, true, caps.supportedParams, caps.supportsThinking, callbacks, options?.signal
                );

      if (!result.content.trim()) throw new Error('Ответ пуст (возможно, оборвались рассуждения)');
      const fallbackUsed = modelName !== currentModel;
      callbacks.onUsage?.(result.usageLabel, modelName, fallbackUsed);
      return { ...result, usedModel: modelName, fallbackUsed };
    } catch (err) {
      if (options?.signal?.aborted) throw err;
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }
  throw lastError ?? new Error('Не удалось получить ответ ни от одной модели');
}
