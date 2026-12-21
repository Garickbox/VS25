import { activeKey, type LlmProvider, type LlmSettings } from './settings';

export interface DiscoveredModel {
  id: string;
  label: string;
  isFree?: boolean;
  supportsThinking?: boolean;
}

const CACHE_KEY = 'vs25.modelCatalog.v1';

export function resolveModelsUrl(s: LlmSettings): string {
  if (s.provider === 'custom') {
    const raw = s.customBaseUrl.trim().replace(/\/+$/, '');
    return raw.replace(/\/chat\/completions$/i, '') + '/models';
  }
  if (s.provider === 'kilo') return 'https://api.kilo.ai/api/gateway/models';
  if (s.provider === 'deepseek') return 'https://api.deepseek.com/v1/models';
  return 'https://generativelanguage.googleapis.com/v1beta/models';
}

export function loadCachedModels(provider: LlmProvider): DiscoveredModel[] {
  try {
    const all = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as Record<string, DiscoveredModel[]>;
    return Array.isArray(all[provider]) ? all[provider] : [];
  } catch { return []; }
}

function saveCachedModels(provider: LlmProvider, list: DiscoveredModel[]): void {
  try {
    const all = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as Record<string, DiscoveredModel[]>;
    all[provider] = list.slice(0, 120);
    localStorage.setItem(CACHE_KEY, JSON.stringify(all));
  } catch { /* ignore */ }
}

export async function fetchProviderModels(s: LlmSettings): Promise<DiscoveredModel[]> {
  const key = activeKey(s);
  if (s.provider === 'gemini') {
    const url = `${resolveModelsUrl(s)}?key=${encodeURIComponent(key)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json() as { models?: Array<{ name?: string; displayName?: string }> };
    const list = (data.models ?? [])
      .map((m) => (m.name ?? '').replace(/^models\//, ''))
      .filter((id) => id.includes('gemini'))
      .map((id) => ({ id, label: id, supportsThinking: /2\.5|thinking|pro/i.test(id) }));
    saveCachedModels(s.provider, list);
    return list;
  }

  const headers: Record<string, string> = {};
  if (key && key !== 'anonymous') headers.Authorization = `Bearer ${key}`;
  const res = await fetch(resolveModelsUrl(s), { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json() as { data?: Array<{ id?: string; name?: string }> };
  const list = (data.data ?? [])
    .filter((m) => typeof m.id === 'string' && m.id.length > 0)
    .map((m) => {
      const id = m.id!;
      const isFree = id.endsWith(':free');
      const supportsThinking = /reasoner|r1|thinking/i.test(id);
      return { id, label: m.name || id, isFree, supportsThinking };
    })
    .sort((a, b) => Number(Boolean(b.isFree)) - Number(Boolean(a.isFree)) || a.id.localeCompare(b.id));
  saveCachedModels(s.provider, list);
  return list;
}

export async function fetchDeepSeekBalance(apiKey: string): Promise<string> {
  const res = await fetch('https://api.deepseek.com/user/balance', {
    headers: { Authorization: `Bearer ${apiKey.trim()}` },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json() as { balance_infos?: Array<{ currency: string; total_balance: string }> };
  const row = data.balance_infos?.[0];
  return row ? `${row.total_balance} ${row.currency}` : 'н/д';
}
