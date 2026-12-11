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
export function loadSettings(): LlmSettings {
  try { const raw = localStorage.getItem(KEY); return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS; }
  catch { return DEFAULT_SETTINGS; }
}
export function saveSettings(s: LlmSettings): void { localStorage.setItem(KEY, JSON.stringify(s)); }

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
