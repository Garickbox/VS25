import { VS25Native, isNativePlatform } from './nativeBridge';

export type LlmProvider = 'custom' | 'deepseek' | 'kilo' | 'gemini';

export interface LlmSettings {
  provider: LlmProvider;
  apiKey: string;
  customApiKey: string;
  kiloApiKey: string;
  geminiApiKey: string;
  model: string;
  customBaseUrl: string;
  customModel: string;
  kiloModel: string;
  geminiModel: string;
  temperature: number;
  maxTokens: number;
  systemPrompt: string;
  pocketBaseUrl?: string;
}

export interface ProviderMeta {
  id: LlmProvider;
  title: string;
  badge: string;
  desc: string;
  keyUrl: string;
  keyHint: string;
  baseUrl?: string;
}

export interface ModelMeta {
  id: string;
  tag: string;
  fitsFor: string;
  limits: string;
  recTemp: string;
}

export const PROVIDERS: ProviderMeta[] = [
  { id: 'custom', title: 'ProxyAPI / Свой', badge: '₽', desc: 'ProxyAPI в РФ или любой OpenAI-совместимый URL.', keyUrl: 'https://proxyapi.ru', keyHint: 'sk-...', baseUrl: 'https://api.proxyapi.ru/v1/chat/completions' },
  { id: 'deepseek', title: 'DeepSeek', badge: 'API', desc: 'Прямой API DeepSeek (баланс + модели).', keyUrl: 'https://platform.deepseek.com/api_keys', keyHint: 'sk-...', baseUrl: 'https://api.deepseek.com/v1/chat/completions' },
  { id: 'kilo', title: 'Kilo AI', badge: 'Free', desc: 'Шлюз Kilo AI (можно без ключа для :free моделей).', keyUrl: 'https://kilo.ai', keyHint: 'anonymous или ключ', baseUrl: 'https://api.kilo.ai/api/gateway/chat/completions' },
  { id: 'gemini', title: 'Gemini', badge: 'VPN', desc: 'Google Gemini (AI Studio, нужен VPN в РФ).', keyUrl: 'https://aistudio.google.com/apikey', keyHint: 'AIza...' },
];

export function modelsFor(p: LlmProvider): ModelMeta[] {
  if (p === 'custom') return [
    { id: 'deepseek/deepseek-v4.1-flash-1017', tag: 'Осн.', fitsFor: 'Уроки ФГОС', limits: 'ProxyAPI', recTemp: '0.3' },
    { id: 'deepseek/deepseek-chat', tag: 'Быстр.', fitsFor: 'План и правки', limits: 'ProxyAPI', recTemp: '0.3' },
    { id: 'deepseek/deepseek-reasoner', tag: 'R1', fitsFor: 'Сложные задачи', limits: 'ProxyAPI', recTemp: '0.2' },
  ];
  if (p === 'kilo') return [
    { id: 'deepseek/deepseek-chat-v3-0324:free', tag: 'Free', fitsFor: 'Бесплатный шлюз', limits: 'Kilo Free', recTemp: '0.3' },
    { id: 'qwen/qwen-2.5-72b-instruct:free', tag: 'Free', fitsFor: 'Русский текст', limits: 'Kilo Free', recTemp: '0.3' },
    { id: 'deepseek/deepseek-r1:free', tag: 'Free R1', fitsFor: 'Логика и задачи', limits: 'Kilo Free', recTemp: '0.2' },
  ];
  if (p === 'gemini') return [
    { id: 'gemini-2.5-flash', tag: 'Осн.', fitsFor: 'Длинные уроки', limits: 'AI Studio', recTemp: '0.4' },
    { id: 'gemini-2.5-pro', tag: 'Pro', fitsFor: 'Глубокий разбор', limits: 'AI Studio', recTemp: '0.4' },
  ];
  return [
    { id: 'deepseek-chat', tag: 'Осн.', fitsFor: 'Генерация уроков', limits: 'Pay-as-you-go', recTemp: '0.3' },
    { id: 'deepseek-reasoner', tag: 'R1', fitsFor: 'Сложные задачи', limits: 'Pay-as-you-go', recTemp: '0.2' },
  ];
}

export const DEFAULT_SETTINGS: LlmSettings = {
  provider: 'custom',
  apiKey: '',
  customApiKey: '',
  kiloApiKey: 'anonymous',
  geminiApiKey: '',
  model: 'deepseek-chat',
  customBaseUrl: 'https://api.proxyapi.ru/v1/chat/completions',
  customModel: 'deepseek/deepseek-v4.1-flash-1017',
  kiloModel: 'deepseek/deepseek-chat-v3-0324:free',
  geminiModel: 'gemini-2.5-flash',
  temperature: 0.3,
  maxTokens: 8192,
  systemPrompt: 'Ты — опытный школьный методист РФ. Соблюдай ФГОС и уважительную субординацию («вы»). Возвращай только валидный JSON без markdown.',
  pocketBaseUrl: '',
};

const KEY = 'vs25_llm_settings';
let memorySettings: LlmSettings | null = null;
let hydratePromise: Promise<LlmSettings> | null = null;

const SECRET_FIELDS: Array<{ field: 'apiKey' | 'customApiKey' | 'kiloApiKey' | 'geminiApiKey'; storageKey: string }> = [
  { field: 'apiKey', storageKey: 'vs25.llm.apiKey' },
  { field: 'customApiKey', storageKey: 'vs25.llm.customApiKey' },
  { field: 'kiloApiKey', storageKey: 'vs25.llm.kiloApiKey' },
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
    const toStore = native ? { ...s, apiKey: '', customApiKey: '', kiloApiKey: '', geminiApiKey: '' } : s;
    localStorage.setItem(KEY, JSON.stringify(toStore));
  } catch { /* storage unavailable */ }
  if (native) {
    void Promise.allSettled(
      SECRET_FIELDS.map(({ field, storageKey }) => VS25Native.setSecret({ key: storageKey, value: s[field] ?? '' })),
    );
  }
}

export function hydrateSecureSettings(): Promise<LlmSettings> {
  if (!isNativePlatform()) return Promise.resolve(loadSettings());
  if (hydratePromise) return hydratePromise;
  hydratePromise = (async () => {
    const s = { ...loadSettings() };
    for (const { field, storageKey } of SECRET_FIELDS) {
      try {
        const { value } = await VS25Native.getSecret({ key: storageKey });
        if (value) s[field] = value;
        else if (s[field]) await VS25Native.setSecret({ key: storageKey, value: s[field] });
      } catch { /* keep fallback */ }
    }
    memorySettings = s;
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...s, apiKey: '', customApiKey: '', kiloApiKey: '', geminiApiKey: '' }));
    } catch { /* storage unavailable */ }
    return { ...s };
  })();
  return hydratePromise;
}

// Совместимость с тестами ttsSettings.test.ts (ключи и диапазоны сохранены)
export type TtsVoiceId = 'irina' | 'ruslan';
export interface TtsSettings {
  voiceId: TtsVoiceId;
  speed: number;
  pitchSemitones: number;
  timbre: number;
  deHiss: boolean;
}
export const DEFAULT_TTS_SETTINGS: TtsSettings = { voiceId: 'irina', speed: 1.12, pitchSemitones: 0, timbre: 0, deHiss: true };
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
  } catch { return { ...DEFAULT_TTS_SETTINGS }; }
}

export function saveTtsSettings(s: TtsSettings): TtsSettings {
  const normalized = normalizeTtsSettings(s);
  try { localStorage.setItem(TTS_KEY, JSON.stringify(normalized)); } catch { /* ignore */ }
  return normalized;
}

// Системный движок и раздельные голоса диалога (учитель / ученик)
export interface SystemVoicePref {
  enginePackage: string;
  voiceName: string;
  teacherPitchSemitones: number;
  studentEnginePackage: string;
  studentVoiceName: string;
  studentPitchSemitones: number;
  studentSpeedMul: number;
  dialogDualVoice: boolean;
}
const SYS_VOICE_KEY = 'vs25.systemVoice.v1';

export const DEFAULT_SYSTEM_VOICE_PREF: SystemVoicePref = {
  enginePackage: '',
  voiceName: '',
  teacherPitchSemitones: 0,
  studentEnginePackage: '',
  studentVoiceName: '',
  studentPitchSemitones: -1.5,
  studentSpeedMul: 1.04,
  dialogDualVoice: true,
};

export function loadSystemVoicePref(): SystemVoicePref {
  try {
    const raw = localStorage.getItem(SYS_VOICE_KEY);
    const p = raw ? (JSON.parse(raw) as Partial<SystemVoicePref>) : {};
    return {
      enginePackage: typeof p.enginePackage === 'string' ? p.enginePackage : '',
      voiceName: typeof p.voiceName === 'string' ? p.voiceName : '',
      teacherPitchSemitones: clampNumber(p.teacherPitchSemitones, -4, 4, 0),
      studentEnginePackage: typeof p.studentEnginePackage === 'string' ? p.studentEnginePackage : '',
      studentVoiceName: typeof p.studentVoiceName === 'string' ? p.studentVoiceName : '',
      studentPitchSemitones: clampNumber(p.studentPitchSemitones, -4, 4, -1.5),
      studentSpeedMul: Math.round(clampNumber(p.studentSpeedMul, 0.85, 1.25, 1.04) * 100) / 100,
      dialogDualVoice: p.dialogDualVoice !== false,
    };
  } catch { return { ...DEFAULT_SYSTEM_VOICE_PREF }; }
}

export function saveSystemVoicePref(pref: SystemVoicePref): void {
  try { localStorage.setItem(SYS_VOICE_KEY, JSON.stringify(pref)); } catch { /* ignore */ }
}

export function resolveVoiceForSpeaker(
  speaker: 'teacher' | 'student',
  pref: SystemVoicePref,
  tts: TtsSettings,
  baseSpeed?: number,
): { voiceId: 'irina' | 'ruslan'; enginePackage: string; voiceName: string; pitchSemitones: number; speed: number } {
  const spd = baseSpeed ?? tts.speed;
  if (speaker === 'student' && pref.dialogDualVoice) {
    return {
      voiceId: 'ruslan',
      enginePackage: pref.studentEnginePackage || pref.enginePackage || '',
      voiceName: pref.studentVoiceName || '',
      pitchSemitones: pref.studentPitchSemitones,
      speed: Math.max(0.8, Math.min(1.5, spd * pref.studentSpeedMul)),
    };
  }
  return {
    voiceId: 'irina',
    enginePackage: pref.enginePackage || '',
    voiceName: pref.voiceName || '',
    pitchSemitones: speaker === 'teacher' ? (pref.teacherPitchSemitones || tts.pitchSemitones) : tts.pitchSemitones,
    speed: Math.max(0.8, Math.min(1.5, spd)),
  };
}

export function hasKey(s: LlmSettings, p: LlmProvider = s.provider): boolean {
  if (p === 'kilo') return true;
  if (p === 'gemini') return s.geminiApiKey.trim().length > 0;
  if (p === 'custom') return s.customApiKey.trim().length > 0 && s.customBaseUrl.trim().length > 0;
  return s.apiKey.trim().length > 0;
}

export function activeKey(s: LlmSettings): string {
  if (s.provider === 'gemini') return s.geminiApiKey;
  if (s.provider === 'custom') return s.customApiKey;
  if (s.provider === 'kilo') return s.kiloApiKey.trim() || 'anonymous';
  return s.apiKey;
}

export function activeModel(s: LlmSettings): string {
  if (s.provider === 'gemini') return s.geminiModel;
  if (s.provider === 'custom') return s.customModel;
  if (s.provider === 'kilo') return s.kiloModel;
  return s.model;
}

export function withActiveKey(s: LlmSettings, k: string): LlmSettings {
  if (s.provider === 'gemini') return { ...s, geminiApiKey: k.trim() };
  if (s.provider === 'custom') return { ...s, customApiKey: k.trim() };
  if (s.provider === 'kilo') return { ...s, kiloApiKey: k.trim() || 'anonymous' };
  return { ...s, apiKey: k.trim() };
}

export function withActiveModel(s: LlmSettings, m: string): LlmSettings {
  if (s.provider === 'gemini') return { ...s, geminiModel: m };
  if (s.provider === 'custom') return { ...s, customModel: m };
  if (s.provider === 'kilo') return { ...s, kiloModel: m };
  return { ...s, model: m };
}

export function providerMeta(p: LlmProvider): ProviderMeta {
  return PROVIDERS.find((x) => x.id === p) ?? PROVIDERS[0];
}
