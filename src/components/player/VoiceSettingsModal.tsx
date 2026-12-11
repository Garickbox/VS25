import type { LessonStep } from '../../engine/schema';
import type { TtsVoiceId } from '../../services/nativeBridge';

interface VoiceSettingsModalProps {
  voiceId: TtsVoiceId;
  speechRate: number;
  steps: LessonStep[];
  currentStepIndex: number;
  onVoiceChange: (v: TtsVoiceId) => void;
  onRateChange: (r: number) => void;
  onTestVoice: () => void;
  onJumpStep: (idx: number) => void;
  onClose: () => void;
}

export function VoiceSettingsModal({
  voiceId,
  speechRate,
  steps,
  currentStepIndex,
  onVoiceChange,
  onRateChange,
  onTestVoice,
  onJumpStep,
  onClose,
}: VoiceSettingsModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">Настройки озвучки и навигация</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Закрыть
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Голос Piper TTS (офлайн)
            </div>
            <button
              type="button"
              onClick={onTestVoice}
              className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              Проверить звук
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['irina', 'Ирина (женский)'],
                ['ruslan', 'Руслан (мужской)'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => onVoiceChange(id)}
                className={`min-h-[44px] rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  voiceId === id
                    ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/60 text-sky-900 dark:text-sky-200'
                    : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
            <span>Скорость речи</span>
            <span className="font-mono tabular-nums">{speechRate.toFixed(2)}×</span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {[0.7, 1.0, 1.25, 1.5].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onRateChange(r)}
                className={`min-h-[40px] rounded-lg border text-xs font-mono font-semibold ${
                  Math.abs(speechRate - r) < 0.05
                    ? 'border-sky-600 bg-sky-600 text-white'
                    : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {r}×
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Перейти к шагу урока
          </div>
          <div className="space-y-1.5 max-h-44 overflow-y-auto">
            {steps.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  onJumpStep(idx);
                  onClose();
                }}
                className={`w-full text-left rounded-lg px-3 py-2 text-xs font-medium ${
                  idx === currentStepIndex
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {s.title}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
