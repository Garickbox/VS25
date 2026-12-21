export type AiProviderId = 'custom' | 'deepseek' | 'kilo' | 'gemini';

export interface ProviderMeta {
  id: AiProviderId;
  title: string;
  badge: string;
  desc: string;
  keyUrl: string;
  keyHint: string;
  defaultBaseUrl?: string;
}

export interface ModelCapabilities {
  isFree: boolean;
  supportsThinking: boolean;
  supportsVision: boolean;
  supportsTools: boolean;
  contextLength: number;
  supportedParams: string[];
}

export interface ModelMeta {
  id: string;
  tag: string;
  fitsFor: string;
  limits: string;
  recTemp: string;
  caps: ModelCapabilities;
}

export interface AiSettings {
  provider: AiProviderId;
  customBaseUrl: string;
  customApiKey: string;
  customModel: string;
  apiKey: string;
  model: string;
  kiloApiKey: string;
  kiloModel: string;
  geminiApiKey: string;
  geminiModel: string;
  thinkingEnabled: boolean;
  webSearchEnabled: boolean;
  temperature: number;
  maxTokens: number;
  studentProxyUrl: string;
}

export const DEFAULT_AI_SETTINGS: AiSettings = {
  provider: 'custom',
  customBaseUrl: 'https://api.proxyapi.ru/v1/chat/completions',
  customApiKey: '',
  customModel: 'deepseek/deepseek-v4.1-flash-1017',
  apiKey: '',
  model: 'deepseek-flash',
  kiloApiKey: '',
  kiloModel: 'kilo-auto/free',
  geminiApiKey: '',
  geminiModel: 'gemini-4-hydrogen',
  thinkingEnabled: true,
  webSearchEnabled: false,
  temperature: 0.45,
  maxTokens: 16384,
  studentProxyUrl: '',
};

export const AI_PROVIDERS: ProviderMeta[] = [
  {
    id: 'custom',
    title: 'ProxyAPI / Свой URL',
    badge: 'МИР / СБП · без VPN',
    desc: 'ProxyAPI в рублях без VPN или любой OpenAI-совместимый эндпоинт.',
    keyUrl: 'https://proxyapi.ru',
    keyHint: 'sk-...',
    defaultBaseUrl: 'https://api.proxyapi.ru/v1/chat/completions',
  },
  {
    id: 'deepseek',
    title: 'DeepSeek API',
    badge: 'Напрямую · баланс',
    desc: 'Официальный API с 50× дисковым кэшем, проверкой баланса и веб-поиском.',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    keyHint: 'sk-...',
  },
  {
    id: 'kilo',
    title: 'Kilo AI Gateway',
    badge: 'Free · 1M',
    desc: 'Бесплатные :free модели работают даже без ключа (анонимно).',
    keyUrl: 'https://app.kilo.ai',
    keyHint: 'ключ с app.kilo.ai (или пусто для :free)',
  },
  {
    id: 'gemini',
    title: 'Google Gemini',
    badge: '1M · опц. VPN',
    desc: 'Gemini через AI Studio (требуется VPN в РФ).',
    keyUrl: 'https://aistudio.google.com/apikey',
    keyHint: 'AIza...',
  },
];

export function formatContextLength(len: number): string {
  if (len >= 1_000_000) return `${Math.round(len / 1_000_000)}M`;
  if (len >= 1_000) return `${Math.round(len / 1_000)}K`;
  return len > 0 ? String(len) : '';
}

export function builtinCaps(provider: AiProviderId, id: string): ModelCapabilities {
  const low = id.toLowerCase();
  const isFree = low.endsWith(':free') || low.endsWith('/free');
  const supportsVision =
    low.includes('-vl') || low.includes('vision') || (provider === 'gemini' && low.startsWith('gemini-'));
  const supportsThinking =
    (provider === 'gemini' && low.startsWith('gemini-')) ||
    low.includes('deepseek-reasoner') ||
    low.includes('deepseek-v4') ||
    low === 'deepseek-flash' ||
    low.includes('glm') ||
    low.includes('beam') ||
    low.includes('qwq') ||
    low.includes('ultra');
  const contextLength =
    low === 'recursive/flint-v1.1:free'
      ? 262_144
      : low === 'openrouter/free' || low === 'kilo-auto/free'
        ? 200_000
        : low.includes('gemini-') ||
            low.includes('deepseek') ||
            low.includes('glm') ||
            low.includes('nemotron') ||
            low.includes('beam') ||
            low.includes('muse-ember')
          ? 1_000_000
          : 0;
  return { isFree, supportsThinking, supportsVision, supportsTools: true, contextLength, supportedParams: [] };
}

export function getBuiltinModels(provider: AiProviderId): ModelMeta[] {
  const mk = (id: string, tag: string, fitsFor: string, limits: string, recTemp: string): ModelMeta => ({
    id, tag, fitsFor, limits, recTemp, caps: builtinCaps(provider, id),
  });
  switch (provider) {
    case 'custom':
      return [
        mk('deepseek/deepseek-v4.1-flash-1017', 'Основная · 1M', 'Длинные 30-минутные уроки и задачи.', 'ProxyAPI · 1M', '0.4'),
        mk('deepseek/deepseek-chat', 'Стандарт', 'Быстрая генерация актов и проверка ответов.', 'ProxyAPI', '0.4–0.7'),
        mk('deepseek/deepseek-reasoner', 'Глубокий R1', 'Сложная физика, математика и методика.', 'ProxyAPI', '0.2'),
        mk('google/gemini-4-hydrogen', 'Gemini 4 · 1M', 'Живые сценарии в ₽ без VPN.', 'ProxyAPI · 1M', '0.8'),
        mk('google/gemini-4-neon', 'Gemini 4 Neon', 'Повышенное качество текста.', 'ProxyAPI · 1M', '0.8'),
      ];
    case 'kilo':
      return [
        mk('kilo-auto/free', 'Авто · Free', 'Авто-роутер бесплатных моделей Kilo (без ключа).', 'Kilo · Free', '0.4'),
        mk('z-ai/glm-5.3:free', 'Reasoning · 1M', 'Глубокий разбор задач бесплатно.', 'Kilo · 1M', '0.4'),
        mk('nvidia/nemotron-3-ultra-550b-a55b:free', '550B MoE · 1M', 'Сильный русский текст и диалог.', 'Kilo · 1M', '0.4'),
        mk('nvidia/nemotron-3.5-super-vl:free', 'Мультимодалка · 1M', 'Анализ схем и картинок.', 'Kilo · 1M', '0.3'),
        mk('meta/muse-ember-1.1:free', 'Быстрая · Free · 1M', 'Черновики и проверка ответов.', 'Kilo · 1M', '0.5'),
        mk('openrouter/free', 'Роутер · 200K', 'Резервный роутер бесплатных моделей.', 'Kilo · 200K', '0.4'),
      ];
    case 'gemini':
      return [
        mk('gemini-4-hydrogen', 'Основная · 1M', 'Уроки-фильмы и интерактивные лабы.', 'AI Studio · 1M', '0.8'),
        mk('gemini-4-neon', 'Баланс · 1M', 'Сложные задачи и литературный текст.', 'AI Studio · 1M', '0.8'),
        mk('gemini-3.1-flash-lite', 'Быстрая', 'Проверка коротких ответов.', 'AI Studio Free', '0.3'),
      ];
    default:
      return [
        mk('deepseek-flash', 'V4.1 Flash · Реком.', 'Уроки, кэш промпта и высокая скорость.', 'Pay-as-you-go', '0.4'),
        mk('deepseek-chat', 'Стандарт', 'Живое изложение без долгих раздумий.', 'Pay-as-you-go', '0.4–0.7'),
        mk('deepseek-reasoner', 'Глубокий R1', 'Пошаговый разбор типовых задач.', 'Pay-as-you-go', '0.2'),
      ];
  }
}

export function sortModels(provider: AiProviderId, list: ModelMeta[]): ModelMeta[] {
  return [...list].sort((a, b) => {
    const ca = a.caps ?? builtinCaps(provider, a.id);
    const cb = b.caps ?? builtinCaps(provider, b.id);
    if (ca.isFree !== cb.isFree) return cb.isFree ? 1 : -1;
    if (a.id === 'kilo-auto/free') return -1;
    if (b.id === 'kilo-auto/free') return 1;
    const scoreA = (ca.supportsThinking ? 1 : 0) + (ca.supportsVision ? 1 : 0);
    const scoreB = (cb.supportsThinking ? 1 : 0) + (cb.supportsVision ? 1 : 0);
    if (scoreA !== scoreB) return scoreB - scoreA;
    if (ca.contextLength !== cb.contextLength) return cb.contextLength - ca.contextLength;
    return a.id.localeCompare(b.id);
  });
}
