import { useEffect, useState } from 'react';
import { Volume2, X } from 'lucide-react';
import type { SystemTtsEngine, SystemTtsVoice } from '../../services/nativeBridge';
import { RECOMMENDED_ANDROID_TTS } from '../../services/speechPreprocessor';
import { ttsService } from '../../services/ttsService';

interface SystemVoiceModalProps {
  enginePackage: string;
  voiceId: string;
  speechRate: number;
  pitchSemitones: number;
  onChange: (patch: {
    ttsEnginePackage?: string;
    voiceId?: string;
    speechRate?: number;
    pitchSemitones?: number;
  }) => void;
  onClose: () => void;
}

export function SystemVoiceModal({
  enginePackage,
  voiceId,
  speechRate,
  pitchSemitones,
  onChange,
  onClose,
}: SystemVoiceModalProps) {
  const [engines, setEngines] = useState<SystemTtsEngine[]>([]);
  const [voices, setVoices] = useState<SystemTtsVoice[]>([]);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    void ttsService.listEngines().then(setEngines);
    void ttsService.listVoices(enginePackage || undefined).then(setVoices);
  }, [enginePackage]);

  const handleTest = async () => {
    setTesting(true);
    await ttsService.speakAndAwait(
      'Здравствуйте! Сегодня мы разберём новую тему наглядным и понятным способом. [пауза] Проверьте громкость и скорость речи.',
      voiceId,
      speechRate,
      Date.now(),
      5000,
      { enginePackage: enginePackage || undefined, pitchSemitones }
    );
    setTesting(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h2 className="text-base font-semibold">Системный офлайн-голос (@Voice-тип)</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Подхватывает RuVoice (Silero), RHVoice и Google Offline без тяжёлых моделей в APK
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Закрыть настройки голоса"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2 text-xs">
          <label className="block font-semibold">Движок синтеза речи</label>
          <select
            value={enginePackage}
            onChange={(e) => onChange({ ttsEnginePackage: e.target.value })}
            className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3"
          >
            <option value="">Системный по умолчанию</option>
            {engines.map((eng) => (
              <option key={eng.packageName} value={eng.packageName}>
                {eng.label} {eng.isDefault ? '(по умолчанию)' : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2 text-xs">
          <label className="block font-semibold">Голос ({voices.length})</label>
          {voices.length === 0 ? (
            <p className="text-slate-500">
              В текущем окружении голоса загружаются с устройства Android (RuVoice / RHVoice / Google TTS).
            </p>
          ) : (
            <select
              value={voiceId}
              onChange={(e) => onChange({ voiceId: e.target.value })}
              className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3"
            >
              {voices.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.label || v.name} · {v.locale} {v.isNetwork ? '(сеть)' : '(офлайн)'}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <label className="space-y-1">
            <div className="flex justify-between font-medium">
              <span>Скорость речи</span>
              <span className="font-mono tabular-nums">{speechRate.toFixed(2)}×</span>
            </div>
            <input
              type="range"
              min={0.7}
              max={1.5}
              step={0.05}
              value={speechRate}
              onChange={(e) => onChange({ speechRate: Number(e.target.value) })}
              className="w-full accent-sky-600"
            />
          </label>
          <label className="space-y-1">
            <div className="flex justify-between font-medium">
              <span>Высота тона</span>
              <span className="font-mono tabular-nums">{pitchSemitones > 0 ? `+${pitchSemitones}` : pitchSemitones} пт</span>
            </div>
            <input
              type="range"
              min={-4}
              max={4}
              step={0.5}
              value={pitchSemitones}
              onChange={(e) => onChange({ pitchSemitones: Number(e.target.value) })}
              className="w-full accent-sky-600"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={() => void handleTest()}
          disabled={testing}
          className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-60"
        >
          <Volume2 className="h-4 w-4" />
          <span>{testing ? 'Воспроизведение...' : 'Прослушать тестовую фразу'}</span>
        </button>

        <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
          <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Рекомендуемые офлайн-движки для Android
          </div>
          <div className="space-y-2">
            {RECOMMENDED_ANDROID_TTS.map((item) => (
              <div key={item.name} className="text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100">{item.name}</span>
                <span className="mx-1.5 text-slate-400">·</span>
                <span className="text-slate-500 dark:text-slate-400">{item.desc}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
