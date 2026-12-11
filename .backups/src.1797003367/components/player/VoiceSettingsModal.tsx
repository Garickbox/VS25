import type { LessonStep } from '../../engine/schema';
import type { TtsVoiceId } from '../../services/nativeBridge';

interface VoiceSettingsModalProps {
  voiceId: TtsVoiceId;
  speechRate: number;
  pitchSemitones: number;
  timbre: number;
  deHiss: boolean;
  steps: LessonStep[];
  currentStepIndex: number;
  onVoiceChange: (v: TtsVoiceId) => void;
  onRateChange: (r: number) => void;
  onPitchChange: (p: number) => void;
  onTimbreChange: (t: number) => void;
  onDeHissChange: (enabled: boolean) => void;
  onApplyPreset: (preset: { pitchSemitones: number; timbre: number; deHiss: boolean }) => void;
  onTestVoice: () => void;
  onJumpStep: (idx: number) => void;
  onClose: () => void;
}

const VOICE_PRESETS = [
  { label: 'Студийный чистый', pitchSemitones: 0, timbre: 1, deHiss: true },
  { label: 'Тёплый бархатный', pitchSemitones: -1, timbre: -2.5, deHiss: true },
  { label: 'Чёткий диктор', pitchSemitones: 0.5, timbre: 3, deHiss: true },
] as const;

export function VoiceSettingsModal({
  voiceId,
  speechRate,
  pitchSemitones,
  timbre,
  deHiss,
  steps,
  currentStepIndex,
  onVoiceChange,
  onRateChange,
  onPitchChange,
  onTimbreChange,
  onDeHissChange,
  onApplyPreset,
  onTestVoice,
  onJumpStep,
  onClose,
}: VoiceSettingsModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">Настройки диктора и шаг</h2>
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
          <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Профиль звучания
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {VOICE_PRESETS.map((preset) => {
              const active =
                Math.abs(pitchSemitones - preset.pitchSemitones) < 0.05 &&
                Math.abs(timbre - preset.timbre) < 0.05 &&
                deHiss === preset.deHiss;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onApplyPreset(preset)}
                  className={`min-h-[38px] rounded-lg border px-2 py-1 text-[11px] font-semibold leading-tight transition-colors ${
                    active
                      ? 'border-sky-600 bg-sky-600 text-white'
                      : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
              <span>Тон (высота голоса)</span>
              <span className="font-mono tabular-nums text-sky-700 dark:text-sky-400">
                {pitchSemitones > 0 ? `+${pitchSemitones.toFixed(1)}` : pitchSemitones.toFixed(1)} пт
              </span>
            </div>
            <input
              type="range"
              min={-4}
              max={4}
              step={0.5}
              value={pitchSemitones}
              onChange={(e) => onPitchChange(Number(e.target.value))}
              className="w-full accent-sky-600"
            />
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>Ниже (−4)</span>
              <span>Обычный (0)</span>
              <span>Выше (+4)</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
              <span>Тембр (окраска)</span>
              <span className="font-mono tabular-nums text-sky-700 dark:text-sky-400">
                {timbre > 0 ? `+${timbre.toFixed(1)}` : timbre.toFixed(1)}
              </span>
            </div>
            <input
              type="range"
              min={-5}
              max={5}
              step={0.5}
              value={timbre}
              onChange={(e) => onTimbreChange(Number(e.target.value))}
              className="w-full accent-sky-600"
            />
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>Тёплый бархат (−5)</span>
              <span>Ровный (0)</span>
              <span>Звонкий (+5)</span>
            </div>
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-slate-200 dark:border-slate-800">
            <div>
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Подавление шипения (De-Hiss)
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Фильтр ВЧ-шума и пауз INT8-модели
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={deHiss}
              onClick={() => onDeHissChange(!deHiss)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                deHiss ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  deHiss ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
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
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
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
