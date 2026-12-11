import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calculator,
  ChevronLeft,
  ChevronRight,
  Download,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { applySceneActions, createInitialStageState } from '../engine/actionExecutor';
import { TimelineClock, type ClockSnapshot } from '../engine/clock';
import { computeLessonSummary, type GradeResult } from '../engine/grader';
import { SUBJECT_LABELS, type Lesson, type LessonStep } from '../engine/schema';
import { exportLessonSummaryPng } from '../services/backupService';
import { logger } from '../services/logger';
import { ttsService } from '../services/ttsService';
import { useAppStore } from '../store/useAppStore';
import { DraggableCalculator } from './DraggableCalculator';
import { TaskCard } from './player/TaskCard';
import { VoiceSettingsModal } from './player/VoiceSettingsModal';
import { SceneStage } from './scenes/SceneStage';

interface LessonPlayerProps {
  lesson: Lesson;
  onExit: () => void;
}

function buildStageUpToBeat(step: LessonStep, upToIndex: number) {
  let state = createInitialStageState(step.scene.initialParams);
  for (let i = 0; i <= upToIndex && i < step.beats.length; i += 1) {
    state = applySceneActions(state, step.beats[i].triggers);
  }
  return state;
}

export function LessonPlayer({ lesson, onExit }: LessonPlayerProps) {
  const settings = useAppStore((s) => s.settings);
  const progressMap = useAppStore((s) => s.progressMap);
  const saveStepProgress = useAppStore((s) => s.saveStepProgress);
  const setLastStepIndex = useAppStore((s) => s.setLastStepIndex);
  const setVoice = useAppStore((s) => s.setVoice);
  const setSpeechRate = useAppStore((s) => s.setSpeechRate);
  const updateVoiceTuning = useAppStore((s) => s.updateVoiceTuning);
  const updateAppSettings = useAppStore((s) => s.updateAppSettings);

  const savedProgress = progressMap[lesson.id];
  const initialIndex = Math.min(
    lesson.steps.length - 1,
    Math.max(0, savedProgress?.lastStepIndex ?? 0)
  );

  const [stepIndex, setStepIndex] = useState(initialIndex);
  const step = lesson.steps[stepIndex];

  const [stageState, setStageState] = useState(() =>
    createInitialStageState(step.scene.initialParams)
  );
  const [autoPlayFlow, setAutoPlayFlow] = useState(false);
  const [ttsStatus, setTtsStatus] = useState<'ready' | 'warming' | 'speaking' | 'error'>('ready');
  const [ttsError, setTtsError] = useState<string | null>(null);

  const [clockSnap, setClockSnap] = useState<ClockSnapshot>({
    status: 'idle',
    elapsedMs: 0,
    totalMs: 1,
    rate: settings.speechRate,
    generationId: 1,
    activeBeatIndex: -1,
  });

  const [showPauseDrawer, setShowPauseDrawer] = useState(false);
  const [showCalc, setShowCalc] = useState(false);
  const [calcInjectedVal, setCalcInjectedVal] = useState<string | undefined>(undefined);

  const clockRef = useRef<TimelineClock | null>(null);
  const voiceRef = useRef(settings.voiceId);
  const rateRef = useRef(settings.speechRate);
  const pitchRef = useRef(settings.pitchSemitones);
  const timbreRef = useRef(settings.timbre);
  const deHissRef = useRef(settings.deHiss);
  const stepIndexRef = useRef(stepIndex);
  const stepRef = useRef(step);

  voiceRef.current = settings.voiceId;
  rateRef.current = settings.speechRate;
  pitchRef.current = settings.pitchSemitones;
  timbreRef.current = settings.timbre;
  deHissRef.current = settings.deHiss;
  stepIndexRef.current = stepIndex;
  stepRef.current = step;

  useEffect(() => {
    void ttsService.warmup(voiceRef.current, deHissRef.current);
  }, []);

  useEffect(() => {
    const clock = new TimelineClock(
      {
        onTick: (snap) => setClockSnap(snap),
        onBeatEnter: (beat, idx, genId) => {
          const curStep = stepRef.current;
          setStageState(buildStageUpToBeat(curStep, idx));
          setTtsStatus('speaking');
          setTtsError(null);

          void ttsService
            .speakAndAwait(beat.text, voiceRef.current, rateRef.current, genId, beat.durationMs, {
              pitchSemitones: pitchRef.current,
              timbre: timbreRef.current,
              deHiss: deHissRef.current,
            })
            .then((outcome) => {
              if (outcome.status === 'cancelled') return;
              if (outcome.status === 'error') {
                setTtsStatus('error');
                setTtsError(outcome.message ?? 'Ошибка озвучки');
              } else {
                setTtsStatus('ready');
              }

              const pauseAfterMs = outcome.status === 'completed' ? 320 : 0;
              window.setTimeout(() => {
                clock.notifyBeatAudioEnded(genId);
              }, pauseAfterMs);
            });
        },
        onComplete: () => {
          setTtsStatus('ready');
          const curStep = stepRef.current;
          const curIdx = stepIndexRef.current;
          if (curStep.autoAdvance && !curStep.task && curIdx < lesson.steps.length - 1) {
            logger.info('Player', 'Auto-advancing to next slide', { from: curStep.id });
            void saveStepProgress(lesson.id, curIdx, {
              stepId: curStep.id,
              completed: true,
              score: 0,
              maxScore: 0,
              attempts: 1,
            });
            setAutoPlayFlow(true);
            window.setTimeout(() => {
              setStepIndex((i) => Math.min(lesson.steps.length - 1, i + 1));
            }, 600);
          }
        },
      },
      { audioGated: true }
    );
    clockRef.current = clock;

    return () => {
      clock.destroy();
      void ttsService.stop();
    };
  }, [lesson.id, lesson.steps.length, saveStepProgress]);

  useEffect(() => {
    const currentStep = lesson.steps[stepIndex];
    setStageState(createInitialStageState(currentStep.scene.initialParams));
    setCalcInjectedVal(undefined);
    setTtsStatus('ready');
    void ttsService.stop();
    void setLastStepIndex(lesson.id, stepIndex);

    if (clockRef.current) {
      const snap = clockRef.current.loadBeats(currentStep.beats, rateRef.current);
      setClockSnap(snap);
      if (autoPlayFlow) {
        clockRef.current.play();
      }
    }
  }, [lesson, stepIndex, setLastStepIndex, autoPlayFlow]);

  useEffect(() => {
    clockRef.current?.setRate(settings.speechRate);
  }, [settings.speechRate]);

  const activeBeat =
    clockSnap.activeBeatIndex >= 0 ? step.beats[clockSnap.activeBeatIndex] : step.beats[0];

  const handleTogglePlay = async () => {
    if (!clockRef.current) return;
    if (clockSnap.status === 'playing') {
      setAutoPlayFlow(false);
      clockRef.current.pause();
      setTtsStatus('ready');
      await ttsService.stop();
    } else {
      setTtsStatus('warming');
      await ttsService.warmup(voiceRef.current, deHissRef.current);
      setAutoPlayFlow(true);
      clockRef.current.play();
    }
  };

  const handleRestartStep = async () => {
    if (!clockRef.current) return;
    await ttsService.stop();
    setStageState(createInitialStageState(step.scene.initialParams));
    clockRef.current.loadBeats(step.beats, settings.speechRate);
    clockRef.current.play();
  };

  const handleTestVoice = async () => {
    setTtsStatus('warming');
    setTtsError(null);
    await ttsService.warmup(settings.voiceId, settings.deHiss);
    setTtsStatus('speaking');
    const res = await ttsService.speakAndAwait(
      'Проверка звука. Офлайн-синтезатор речи готов к уроку.',
      settings.voiceId,
      settings.speechRate,
      Date.now(),
      3200,
      {
        pitchSemitones: settings.pitchSemitones,
        timbre: settings.timbre,
        deHiss: settings.deHiss,
      }
    );
    if (res.status === 'error') {
      setTtsStatus('error');
      setTtsError(res.message ?? 'Не удалось воспроизвести звук');
    } else {
      setTtsStatus('ready');
    }
  };

  const handleGraded = async (result: GradeResult) => {
    const existingRec = savedProgress?.steps[step.id];
    await saveStepProgress(lesson.id, stepIndex, {
      stepId: step.id,
      completed: result.correct || Boolean(existingRec?.completed),
      score: Math.max(existingRec?.score ?? 0, result.score),
      maxScore: result.maxScore,
      attempts: (existingRec?.attempts ?? 0) + 1,
    });
  };

  const handleNextStep = async () => {
    if (!step.task) {
      await saveStepProgress(lesson.id, stepIndex, {
        stepId: step.id,
        completed: true,
        score: 0,
        maxScore: 0,
        attempts: 1,
      });
    }
    if (stepIndex < lesson.steps.length - 1) {
      setStepIndex((i) => i + 1);
    } else {
      onExit();
    }
  };

  const summary = useMemo(
    () => computeLessonSummary(lesson, savedProgress?.steps ?? {}),
    [lesson, savedProgress]
  );

  const progressPct =
    clockSnap.totalMs > 0
      ? Math.min(100, Math.round((clockSnap.elapsedMs / clockSnap.totalMs) * 100))
      : 0;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                void ttsService.stop();
                onExit();
              }}
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900 shrink-0"
              aria-label="Вернуться в каталог"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">{lesson.title}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {SUBJECT_LABELS[lesson.subject]} · {lesson.grade} кл. · Шаг {stepIndex + 1} из {lesson.steps.length}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {step.calculatorEnabled && (
              <button
                type="button"
                onClick={() => setShowCalc((v) => !v)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 px-3 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-900"
              >
                <Calculator className="h-4 w-4" />
                <span className="hidden sm:inline">Калькулятор</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowPauseDrawer(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 px-3 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-900"
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span className="hidden sm:inline">Озвучка и шаг</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight [text-wrap:balance]">
              {step.title}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">{step.subtitle}</p>
          </div>

          <SceneStage
            scene={step.scene}
            params={stageState.simParams}
            onParamChange={(k, v) =>
              setStageState((prev) => ({ ...prev, simParams: { ...prev.simParams, [k]: v } }))
            }
            revealedFormulaIds={stageState.revealedFormulas}
            drawnElementIds={stageState.drawnElements}
            erasedElementIds={stageState.erasedElements}
            elementAnimations={stageState.elementAnimations}
            highlightTarget={stageState.highlightTarget}
            spotlightTarget={stageState.spotlightTarget}
            laserPos={stageState.laserPos}
            annotations={stageState.annotations}
          />
        </section>

        <section className="lg:col-span-5 space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Озвучка ({settings.voiceId === 'irina' ? 'Ирина' : 'Руслан'} · {settings.speechRate.toFixed(1)}×)
                {ttsStatus === 'warming' && ' · Загрузка модели...'}
                {ttsStatus === 'speaking' && ' · Говорит'}
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleTestVoice()}
                  className="rounded-md border border-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                >
                  Тест звука
                </button>
                <button
                  type="button"
                  onClick={() => updateAppSettings({ subtitlesEnabled: !settings.subtitlesEnabled })}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  {settings.subtitlesEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                  <span>{settings.subtitlesEnabled ? 'Субтитры вкл' : 'Скрыты'}</span>
                </button>
              </div>
            </div>

            {ttsError && (
              <div className="rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-900 dark:text-red-200">
                Ошибка TTS: {ttsError}
              </div>
            )}

            {settings.subtitlesEnabled && activeBeat && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 text-sm leading-relaxed">
                {activeBeat.text}
              </div>
            )}

            <div className="space-y-2">
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div className="h-full bg-sky-600 transition-all duration-150" style={{ width: `${progressPct}%` }} />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {step.beats.map((b, idx) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      setAutoPlayFlow(true);
                      clockRef.current?.jumpToBeat(idx, true);
                    }}
                    className={`rounded-md px-2.5 py-1 text-xs font-mono tabular-nums ${
                      clockSnap.activeBeatIndex === idx
                        ? 'bg-sky-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Фраза {idx + 1}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleTogglePlay()}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 text-sm font-semibold text-white hover:bg-sky-500"
              >
                {clockSnap.status === 'playing' ? (
                  <>
                    <Pause className="h-4 w-4" /> Пауза
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" /> {clockSnap.status === 'paused' ? 'Продолжить' : 'Смотреть шаг'}
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleRestartStep()}
                aria-label="Сначала"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </div>

          {step.task && (
            <TaskCard
              stepId={step.id}
              task={step.task}
              simParams={stageState.simParams}
              externalNumericValue={calcInjectedVal}
              onGraded={(res) => void handleGraded(res)}
            />
          )}

          {stepIndex === lesson.steps.length - 1 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex items-center justify-between text-sm font-semibold">
                <span>Итог урока</span>
                <span className="font-mono tabular-nums text-sky-700 dark:text-sky-400">
                  {summary.totalScore} / {summary.maxScore} б. ({summary.percent}%) · Отметка {summary.schoolGrade}
                </span>
              </div>
              <button
                type="button"
                onClick={() => exportLessonSummaryPng(lesson, summary, settings.studentName)}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 text-xs font-semibold"
              >
                <Download className="h-4 w-4" />
                <span>Скачать итоговый лист (PNG)</span>
              </button>
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={stepIndex === 0}
              onClick={() => {
                setAutoPlayFlow(false);
                setStepIndex((i) => Math.max(0, i - 1));
              }}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 text-xs font-semibold disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Назад</span>
            </button>
            <button
              type="button"
              onClick={() => void handleNextStep()}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-5 text-xs font-semibold text-white hover:bg-sky-500"
            >
              <span>{stepIndex < lesson.steps.length - 1 ? 'Следующий шаг' : 'Завершить урок'}</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      </main>

      {showPauseDrawer && (
        <VoiceSettingsModal
          voiceId={settings.voiceId}
          speechRate={settings.speechRate}
          pitchSemitones={settings.pitchSemitones}
          timbre={settings.timbre}
          deHiss={settings.deHiss}
          steps={lesson.steps}
          currentStepIndex={stepIndex}
          onVoiceChange={(v) => void setVoice(v)}
          onRateChange={(r) => void setSpeechRate(r)}
          onPitchChange={(p) => void updateVoiceTuning({ pitchSemitones: p })}
          onTimbreChange={(t) => void updateVoiceTuning({ timbre: t })}
          onDeHissChange={(enabled) => void updateVoiceTuning({ deHiss: enabled })}
          onApplyPreset={(preset) => void updateVoiceTuning(preset)}
          onTestVoice={() => void handleTestVoice()}
          onJumpStep={(idx) => {
            setAutoPlayFlow(false);
            setStepIndex(idx);
          }}
          onClose={() => setShowPauseDrawer(false)}
        />
      )}

      {showCalc && (
        <DraggableCalculator
          onClose={() => setShowCalc(false)}
          onUseResult={
            step.task?.type === 'numeric'
              ? (val) => {
                  setCalcInjectedVal(val);
                  setShowCalc(false);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
