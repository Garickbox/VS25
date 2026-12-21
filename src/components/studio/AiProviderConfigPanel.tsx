import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  AI_PROVIDERS,
  fetchAndCacheModels,
  fetchDeepSeekBalance,
  formatContextLength,
  getActiveModel,
  loadCachedModels,
  withActiveModel,
  type AiProviderId,
  type AiSettings,
  type ModelMeta,
} from '../../services/aiGateway';

interface AiProviderConfigPanelProps {
  settings: AiSettings;
  onChange: (next: AiSettings) => void;
}

export function AiProviderConfigPanel({ settings, onChange }: AiProviderConfigPanelProps) {
  const [models, setModels] = useState<ModelMeta[]>(() => loadCachedModels(settings.provider));
  const [loadingModels, setLoadingModels] = useState(false);
  const [balanceText, setBalanceText] = useState<string>('');
  const [status, setStatus] = useState('');

  const activeModel = getActiveModel(settings);

  const handleProviderSwitch = (provider: AiProviderId) => {
    const next = { ...settings, provider };
    onChange(next);
    setModels(loadCachedModels(provider));
    setStatus('');
    setBalanceText('');
  };

  const handleRefreshModels = async () => {
    setLoadingModels(true);
    setStatus('');
    try {
      const list = await fetchAndCacheModels(settings);
      setModels(list);
      setStatus(`Обновлён кэш: ${list.length} моделей.`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Не удалось загрузить /models.');
    } finally {
      setLoadingModels(false);
    }
  };

  const handleCheckBalance = async () => {
    const info = await fetchDeepSeekBalance(settings.apiKey);
    setBalanceText(info ? `${info.text} (${info.isAvailable ? 'активен' : 'недоступен'})` : 'Не удалось проверить баланс');
  };

  const activeKeyValue =
    settings.provider === 'custom'
      ? settings.customApiKey
      : settings.provider === 'kilo'
        ? settings.kiloApiKey
        : settings.provider === 'gemini'
          ? settings.geminiApiKey
          : settings.apiKey;

  const setActiveKey = (value: string) => {
    if (settings.provider === 'custom') onChange({ ...settings, customApiKey: value });
    else if (settings.provider === 'kilo') onChange({ ...settings, kiloApiKey: value });
    else if (settings.provider === 'gemini') onChange({ ...settings, geminiApiKey: value });
    else onChange({ ...settings, apiKey: value });
  };

  const meta = AI_PROVIDERS.find((p) => p.id === settings.provider) ?? AI_PROVIDERS[0];

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
      <div>
        <h3 className="text-sm font-semibold">Подключение ИИ (схема DeepApk)</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Ключи хранятся только локально. Для ученических устройств доступен прокси на сервере PocketBase.
        </p>
      </div>

      {/* 4 Provider Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-lg bg-slate-100 dark:bg-slate-950 p-1">
        {AI_PROVIDERS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => handleProviderSwitch(p.id)}
            className={`min-h-[38px] rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap truncate ${
              settings.provider === p.id
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {p.title}
          </button>
        ))}
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        {meta.desc} · {meta.badge}
      </p>

      {settings.provider === 'custom' && (
        <label className="block space-y-1 text-xs">
          <span className="font-medium">Base URL (OpenAI-совместимый)</span>
          <input
            type="url"
            value={settings.customBaseUrl}
            onChange={(e) => onChange({ ...settings, customBaseUrl: e.target.value })}
            className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 font-mono text-xs"
          />
        </label>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <label className="block space-y-1">
          <span className="font-medium">API-ключ</span>
          <input
            type="password"
            value={activeKeyValue}
            onChange={(e) => setActiveKey(e.target.value)}
            placeholder={meta.keyHint}
            className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 font-mono text-xs"
          />
        </label>

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-medium">Модель ({models.length})</span>
            <button
              type="button"
              onClick={() => void handleRefreshModels()}
              disabled={loadingModels}
              className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3 w-3 ${loadingModels ? 'animate-spin' : ''}`} />
              <span>Обновить /models</span>
            </button>
          </div>
          <select
            value={activeModel}
            onChange={(e) => onChange(withActiveModel(settings, e.target.value))}
            className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs"
          >
            {models.map((m) => {
              const flags = [
                m.caps.isFree ? 'FREE' : '',
                m.caps.supportsThinking ? 'Think' : '',
                m.caps.supportsVision ? 'Vision' : '',
                formatContextLength(m.caps.contextLength),
              ]
                .filter(Boolean)
                .join(' · ');
              return (
                <option key={m.id} value={m.id}>
                  {m.id} {flags ? `(${flags})` : ''}
                </option>
              );
            })}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-xs">
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.thinkingEnabled}
            onChange={(e) => onChange({ ...settings, thinkingEnabled: e.target.checked })}
            className="accent-sky-600"
          />
          <span>Режим рассуждений (отключается автоматически, если модель не поддерживает)</span>
        </label>

        {settings.provider === 'deepseek' && (
          <>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.webSearchEnabled}
                onChange={(e) => onChange({ ...settings, webSearchEnabled: e.target.checked })}
                className="accent-sky-600"
              />
              <span>Веб-поиск DeepSeek</span>
            </label>
            <button
              type="button"
              onClick={() => void handleCheckBalance()}
              className="text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
            >
              Проверить баланс
            </button>
          </>
        )}
      </div>

      {(status || balanceText) && (
        <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
          {[status, balanceText && `Баланс: ${balanceText}`].filter(Boolean).join(' · ')}
        </div>
      )}
    </div>
  );
}
