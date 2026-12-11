export type LlmProvider = 'custom' | 'deepseek' | 'gemini';

export interface LlmSettings {
  provider: LlmProvider;
  apiKey: string;          // deepseek
  customApiKey: string;    // ProxyAPI / свой URL
  geminiApiKey: string;
  model: string;           // deepseek
  customBaseUrl: string;
  customModel: string;
  geminiModel: string;
  temperature: number;
  maxTokens: number;
  systemPrompt: string;
}

export interface ProviderMeta {
  id: LlmProvider;
  title: string;
  badge: string;
  desc: string;
  keyUrl: string;
  keyHint: string;
}

export interface ModelMeta {
  id: string;
  tag: string;
  fitsFor: string;
  limits: string;
  recTemp: string;
}

export const PROVIDERS: ProviderMeta[] = [
  { id: 'custom', title: 'ProxyAPI / Свой', badge: 'МИР / СБП', desc: 'ProxyAPI (deepseek-v4.1-flash-1017) в рублях без VPN или свой OpenAI-совместимый URL.', keyUrl: 'https://proxyapi.ru', keyHint: 'sk-...' },
  { id: 'deepseek', title: 'DeepSeek API', badge: 'Напрямую', desc: 'Официальный API с 50x дисковым кэшем и балансом в $.', keyUrl: 'https://platform.deepseek.com/api_keys', keyHint: 'sk-...' },
  { id: 'gemini', title: 'Google Gemini', badge: '1M·Think', desc: 'Gemini 4 (AI Studio, VPN).', keyUrl: 'https://aistudio.google.com/apikey', keyHint: 'AIza...' },
];

export function modelsFor(p: LlmProvider): ModelMeta[] {
  if (p === 'custom') {
    return [
      { id: 'deepseek/deepseek-v4.1-flash-1017', tag: 'Осн. · Код + 1M', fitsFor: 'Основная под .kt, патчи и большие чаты.', limits: 'ProxyAPI · 1M', recTemp: '0.2' },
      { id: 'deepseek/deepseek-chat', tag: 'Стандарт', fitsFor: 'Быстрые ответы без длинного thinking.', limits: 'ProxyAPI', recTemp: '0.2–0.7' },
      { id: 'deepseek/deepseek-reasoner', tag: 'Глубокий R1', fitsFor: 'Сложная архитектура и отладка.', limits: 'ProxyAPI', recTemp: '0.2' },
      { id: 'google/gemini-4-hydrogen', tag: 'Gemini 4·Код+1M', fitsFor: 'Gemini 4 в ₽ без VPN.', limits: 'ProxyAPI·1M', recTemp: '1.0' },
      { id: 'google/gemini-4-neon', tag: 'Gemini 4 Neon', fitsFor: 'Сложный код (ProxyAPI).', limits: 'ProxyAPI·1M', recTemp: '1.0' },
    ];
  }
  if (p === 'gemini') {
    return [
      { id: 'gemini-4-hydrogen', tag: 'Осн.·Код+1M', fitsFor: 'Код, агенты, 1M.', limits: 'AI Studio·1M', recTemp: '1.0' },
      { id: 'gemini-4-neon', tag: 'Баланс·Код', fitsFor: 'Сложный код и логика.', limits: 'AI Studio·1M', recTemp: '1.0' },
      { id: 'gemini-4-argon', tag: 'Макс·Архит.', fitsFor: 'Глубокий анализ.', limits: 'AI Studio·1M', recTemp: '1.0' },
      { id: 'gemini-3.1-flash-lite', tag: 'Запас·500/д', fitsFor: 'Лёгкие задачи.', limits: 'AI Studio Free', recTemp: '0.2–1.0' },
    ];
  }
  return [
    { id: 'deepseek-flash', tag: 'V4.1 Flash · Реком.', fitsFor: 'Код, файлы, дешёвый дисковый кэш.', limits: 'Pay-as-you-go', recTemp: '0.2' },
    { id: 'deepseek-chat', tag: 'Стандарт', fitsFor: 'Классический режим без раздумий.', limits: 'Pay-as-you-go', recTemp: '0.2–0.7' },
    { id: 'deepseek-reasoner', tag: 'Глубокий R1', fitsFor: 'Пошаговое мышление.', limits: 'Pay-as-you-go', recTemp: '0.2' },
  ];
}

export const DEFAULT_SETTINGS: LlmSettings = {
  provider: 'custom',
  apiKey: '',
  customApiKey: '',
  geminiApiKey: '',
  model: 'deepseek-flash',
  customBaseUrl: 'https://api.proxyapi.ru/v1/chat/completions',
  customModel: 'deepseek/deepseek-v4.1-flash-1017',
  geminiModel: 'gemini-4-hydrogen',
  temperature: 0.2,
  maxTokens: 8192,
  systemPrompt: 'Ты — методист. Возвращаешь только валидный JSON без markdown.',
};

const KEY = 'vs25_llm_settings';

export function loadSettings(): LlmSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<LlmSettings>) };
  } catch { return DEFAULT_SETTINGS; }
}

export function saveSettings(s: LlmSettings): void {
  localStorage.setItem(KEY, JSON.stringify(s));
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
  if (s.provider === 'gemini') return { ...s, geminiModel: m.trim() };
  if (s.provider === 'custom') return { ...s, customModel: m.trim() };
  return { ...s, model: m.trim() };
}

export function providerMeta(p: LlmProvider): ProviderMeta {
  return PROVIDERS.find((x) => x.id === p) ?? PROVIDERS[0];
}
