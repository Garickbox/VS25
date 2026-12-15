import { VS25Native, isNativePlatform } from './nativeBridge';

export type LlmProvider = 'custom' | 'deepseek' | 'gemini';

export interface LlmSettings {
  provider: LlmProvider;
  apiKey: string;
  customApiKey: string;
  geminiApiKey: string;
  model: string;
  customBaseUrl: string;
  customModel: string;
  geminiModel: string;
  temperature: number;
  maxTokens: number;
  systemPrompt: string;
}

export interface ProviderMeta { id: LlmProvider; title: string; badge: string; desc: string; keyUrl: string; keyHint: string; }
export interface ModelMeta { id: string; tag: string; fitsFor: string; limits: string; recTemp: string; }

export const PROVIDERS: ProviderMeta[] = [
  { id: 'custom', title: 'ProxyAPI / Свой', badge: '₽', desc: 'ProxyAPI (deepseek-v4.1-flash) в рублях или свой OpenAI-совместимый URL.', keyUrl: 'https://proxyapi.ru', keyHint: 'sk-...' },
  { id: 'deepseek', title: 'DeepSeek', badge: 'API', desc: 'Официальный API DeepSeek с балансом в $.', keyUrl: 'https://platform.deepseek.com/api_keys', keyHint: 'sk-...' },
  { id: 'gemini', title: 'Gemini', badge: 'AI Studio', desc: 'Google Gemini 4 (AI Studio, VPN).', keyUrl: 'https://aistudio.google.com/apikey', keyHint: 'AIza...' },
];

export function modelsFor(p: LlmProvider): ModelMeta[] {
  if (p === 'custom') return [
    { id: 'deepseek/deepseek-v4.1-flash-1017', tag: 'Осн.', fitsFor: 'Генерация уроков', limits: 'ProxyAPI', recTemp: '0.2' },
    { id: 'deepseek/deepseek-chat', tag: 'Стандарт', fitsFor: 'Быстрые ответы', limits: 'ProxyAPI', recTemp: '0.2' },
    { id: 'deepseek/deepseek-reasoner', tag: 'R1', fitsFor: 'Сложная архитектура', limits: 'ProxyAPI', recTemp: '0.2' },
    { id: 'google/gemini-4-hydrogen', tag: 'Gemini 4', fitsFor: 'Длинные уроки', limits: 'ProxyAPI', recTemp: '1.0' },
  ];
  if (p === 'gemini') return [
    { id: 'gemini-4-hydrogen', tag: 'Осн.', fitsFor: 'Код и 1M', limits: 'AI Studio', recTemp: '1.0' },
    { id: 'gemini-4-neon', tag: 'Баланс', fitsFor: 'Сложный код', limits: 'AI Studio', recTemp: '1.0' },
    { id: 'gemini-3.1-flash-lite', tag: 'Free', fitsFor: 'Лёгкие задачи', limits: 'AI Studio Free', recTemp: '0.5' },
  ];
  return [
    { id: 'deepseek-flash', tag: 'Осн.', fitsFor: 'Генерация', limits: 'Pay-as-you-go', recTemp: '0.2' },
    { id: 'deepseek-chat', tag: 'Стандарт', fitsFor: 'Без раздумий', limits: 'Pay-as-you-go', recTemp: '0.5' },
    { id: 'deepseek-reasoner', tag: 'R1', fitsFor: 'Пошагово', limits: 'Pay-as-you-go', recTemp: '0.2' },
  ];
}

export const DEFAULT_SETTINGS: LlmSettings = {
  provider: 'custom', apiKey: '', customApiKey: '', geminiApiKey: '',
  model: 'deepseek-flash',
  customBaseUrl: 'https://api.proxyapi.ru/v1/chat/completions',
  customModel: 'deepseek/deepseek-v4.1-flash-1017',
  geminiModel: 'gemini-4-hydrogen',
  temperature: 0.2, maxTokens: 8192,
  systemPrompt: 'Ты — методист. Возвращаешь только валидный JSON без markdown.',
};

const KEY = 'vs25_llm_settings';
// ---------------------------------------------------------------------------
// LLM settings storage — in-memory cache + native secure storage for keys.
// On Android the API keys must NOT sit in plain localStorage: they are kept
// in SecurePrefsHelper via VS25Native setSecret/getSecret, and only the
// non-secret remainder of the settings is persisted to localStorage.
// On web there is no secure store, so keys stay in localStorage as before.
// ---------------------------------------------------------------------------

let memorySettings: LlmSettings | null = null;
let hydratePromise: Promise<LlmSettings> | null = null;

const SECRET_FIELDS: Array<{ field: 'apiKey' | 'customApiKey' | 'geminiApiKey'; storageKey: string }> = [
  { field: 'apiKey', storageKey: 'vs25.llm.apiKey' },
  { field: 'customApiKey', storageKey: 'vs25.llm.customApiKey' },
  { field: 'geminiApiKey', storageKey: 'vs25.llm.geminiApiKey' },
];

export function loadSettings(): LlmSettings {
  if (memorySettings) return { ...memorySettings };
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : { ...DEFAULT_SETTINGS };
    memorySettings = parsed;
    return { ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: LlmSettings): void {
  memorySettings = { ...s };
  const native = isNativePlatform();
  try {
    const toStore = native ? { ...s, apiKey: '', customApiKey: '', geminiApiKey: '' } : s;
    localStorage.setItem(KEY, JSON.stringify(toStore));
  } catch { /* storage unavailable */ }
  if (native) {
    void Promise.allSettled(
      SECRET_FIELDS.map(({ field, storageKey }) => VS25Native.setSecret({ key: storageKey, value: s[field] ?? '' })),
    );
  }
}

/**
 * Reads API keys from the native secure store into the in-memory settings
 * (and migrates legacy plain localStorage keys on first run). Call once at
 * app start on Android; a no-op resolving current settings on web.
 */
export function hydrateSecureSettings(): Promise<LlmSettings> {
  if (!isNativePlatform()) return Promise.resolve(loadSettings());
  if (hydratePromise) return hydratePromise;
  hydratePromise = (async () => {
    const s = { ...loadSettings() };
    for (const { field, storageKey } of SECRET_FIELDS) {
      try {
        const { value } = await VS25Native.getSecret({ key: storageKey });
        if (value) {
          s[field] = value;
        } else if (s[field]) {
          await VS25Native.setSecret({ key: storageKey, value: s[field] });
        }
      } catch { /* secure store unavailable — keep whatever we have */ }
    }
    memorySettings = s;
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...s, apiKey: '', customApiKey: '', geminiApiKey: '' }));
    } catch { /* storage unavailable */ }
    return { ...s };
  })();
  return hydratePromise;
}

// ---------------------------------------------------------------------------
// TTS settings — voice/speed/pitch/timbre/deHiss, used by the player and
// executor. Ranges match the native AudioDspProcessor clamps.
// ---------------------------------------------------------------------------

export type TtsVoiceId = 'irina' | 'ruslan';

export interface TtsSettings {
  voiceId: TtsVoiceId;
  speed: number;
  pitchSemitones: number;
  timbre: number;
  deHiss: boolean;
}

export const DEFAULT_TTS_SETTINGS: TtsSettings = {
  voiceId: 'irina',
  speed: 1.12,
  pitchSemitones: 0,
  timbre: 0,
  deHiss: true,
};

const TTS_KEY = 'vs25.ttsSettings.v1';

function clampNumber(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.min(max, Math.max(min, n));
}

export function normalizeTtsSettings(raw: unknown): TtsSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<TtsSettings>;
  return {
    voiceId: r.voiceId === 'ruslan' ? 'ruslan' : 'irina',
    speed: Math.round(clampNumber(r.speed, 0.8, 1.5, DEFAULT_TTS_SETTINGS.speed) * 100) / 100,
    pitchSemitones: clampNumber(r.pitchSemitones, -4, 4, 0),
    timbre: clampNumber(r.timbre, -5, 5, 0),
    deHiss: r.deHiss !== false,
  };
}

export function loadTtsSettings(): TtsSettings {
  try {
    const raw = localStorage.getItem(TTS_KEY);
    return normalizeTtsSettings(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULT_TTS_SETTINGS };
  }
}

export function saveTtsSettings(s: TtsSettings): TtsSettings {
  const normalized = normalizeTtsSettings(s);
  try {
    localStorage.setItem(TTS_KEY, JSON.stringify(normalized));
  } catch { /* storage unavailable */ }
  return normalized;
}

export function hasKey(s: LlmSettings, p: LlmProvider = s.provider): boolean {
  if (p === 'gemini') return s.geminiApiKey.trim().length > 0;
  if (p === 'custom') return s.customApiKey.trim().length > 0 && s.customBaseUrl.trim().length > 0;
  return s.apiKey.trim().length > 0;
}
export function activeKey(s: LlmSettings): string {
  if (s.provider === 'gemini') return s.geminiApiKey;
  if (s.provider === 'custom') return s.customApiKey;
  return s.apiKey;
}
export function activeModel(s: LlmSettings): string {
  if (s.provider === 'gemini') return s.geminiModel;
  if (s.provider === 'custom') return s.customModel;
  return s.model;
}
export function withActiveKey(s: LlmSettings, k: string): LlmSettings {
  if (s.provider === 'gemini') return { ...s, geminiApiKey: k.trim() };
  if (s.provider === 'custom') return { ...s, customApiKey: k.trim() };
  return { ...s, apiKey: k.trim() };
}
export function withActiveModel(s: LlmSettings, m: string): LlmSettings {
  if (s.provider === 'gemini') return { ...s, geminiModel: m };
  if (s.provider === 'custom') return { ...s, customModel: m };
  return { ...s, model: m };
}
export function providerMeta(p: LlmProvider): ProviderMeta { return PROVIDERS.find((x) => x.id === p) ?? PROVIDERS[0]; }
