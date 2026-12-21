import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  SlidersHorizontal,
} from 'lucide-react';
import type { LessonFilm } from '../engine/lessonFilmTypes';
import { SUBJECT_LABELS } from '../engine/schema';
import { buildRubricGradingPrompt } from '../services/aiDirectorPrompt';
import { hasProviderKey, loadAiSettings, streamAiChat } from '../services/aiGateway';
import type { StoredCachedSim } from '../services/db';
import { recordJournalAttemptLocal } from '../services/journalSyncService';
import { ttsService } from '../services/ttsService';
import { useAppStore } from '../store/useAppStore';
import { InteractiveGraphLab } from './labs/InteractiveGraphLab';
import { MathFormula } from './labs/MathFormula';
import { MatterPhysicsLab } from './labs/MatterPhysicsLab';
import { MermaidDiagramStage } from './labs/MermaidDiagramStage';
import { RoughBoardStage } from './labs/RoughBoardStage';
import { ThreeProceduralLab } from './labs/ThreeProceduralLab';
import { WorkedProblemBoard } from './labs/WorkedProblemBoard';
import { FilmNotebookDrawer } from './player/FilmNotebookDrawer';
import { FilmTasksDeck } from './player/FilmTasksDeck';

interface LessonFilmPlayerProps {
  film: LessonFilm;
  cachedSims: StoredCachedSim[];
  onExit: () => void;
  onOpenVoiceSettings: () => void;
  onJournalSaved: () => void;
}

export function LessonFilmPlayer({
  film,
  cachedSims,
  onExit,
  onOpenVoiceSettings,
  onJournalSaved,
}: LessonFilmPlayerProps) {
  const settings = useAppStore((s) => s.settings);
  const showNotice = useAppStore((s) => s.showNotice);

  const [sceneIdx, setSceneIdx] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [spokenChar, setSpokenChar] = useState(0);
  const [notebookOpen, setNotebookOpen] = useState(false);
  const [personalNotes, setPersonalNotes] = useState('');
  const [labDone, setLabDone] = useState(false);

  const [quizChoice, setQuizChoice] = useState<number | null>(null);
  const [quizAttempts, setQuizAttempts] = useState(0);
  const [quizResult, setQuizResult] = useState<'idle' | 'hint' | 'correct' | 'revealed'>('idle');
  const [calcInput, setCalcInput] = useState('');
  const [calcAttempts, setCalcAttempts] = useState(0);
  const [calcResult, setCalcResult] = useState<'idle' | 'hint' | 'correct' | 'revealed'>('idle');
  const [openAnswer, setOpenAnswer] = useState('');
  const [aiFeedback, setAiFeedback] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedGrade, setSubmittedGrade] = useState<2 | 3 | 4 | 5 | null>(null);

  const startedAtRef = useRef<number>(Date.now());
  const scene = film.scenes[sceneIdx];

  const collectedNotes = useMemo(
    () =>
      film.scenes
        .slice(0, sceneIdx + 1)
        .filter((sc) => sc.conspectBullet || sc.conspectFormula)
        .map((sc) => ({ id: sc.id, title: sc.title, bullet: sc.conspectBullet, formula: sc.conspectFormula })),
    [film.scenes, sceneIdx]
  );

  useEffect(() => {
    setSpokenChar(0);
    setSpeaking(false);
    void ttsService.stop();
    return () => {
      void ttsService.stop();
    };
  }, [sceneIdx]);

  const handleToggleSpeak = async () => {
    if (speaking) {
      setSpeaking(false);
      await ttsService.stop();
      return;
    }
    setSpeaking(true);
    setSpokenChar(0);
    const estMs = Math.max(4000, scene.narration.split(/\s+/).length * 420);
    const outcome = await ttsService.speakAndAwait(
      scene.narration,
      settings.voiceId,
      settings.speechRate,
      Date.now(),
      estMs,
      {
        enginePackage: settings.ttsEnginePackage || undefined,
        pitchSemitones: settings.pitchSemitones,
        onRange: (_s, end) => setSpokenChar(end),
      }
    );
    setSpeaking(false);
    if (outcome.status === 'completed') setSpokenChar(scene.narration.length);
  };

  const handleCheckQuiz = () => {
    if (!scene.quiz || quizChoice === null) return;
    const next = quizAttempts + 1;
    setQuizAttempts(next);
    setQuizResult(quizChoice === scene.quiz.correctIndex ? 'correct' : next === 1 ? 'hint' : 'revealed');
  };

  const handleCheckCalc = () => {
    if (!scene.calc) return;
    const val = Number(calcInput.trim().replace(',', '.'));
    if (Number.isNaN(val)) {
      setCalcResult('hint');
      return;
    }
    const next = calcAttempts + 1;
    setCalcAttempts(next);
    setCalcResult(Math.abs(val - scene.calc.expectedValue) <= scene.calc.tolerance ? 'correct' : next === 1 ? 'hint' : 'revealed');
  };

  const handleSaveToJournal = async () => {
    setSubmitting(true);
    let aiComment = '';
    let aiBonus = 0;
    const openScene = film.scenes.find((s) => s.openQuestion);
    const aiCfg = loadAiSettings();
    if (openScene?.openQuestion && openAnswer.trim() && hasProviderKey(aiCfg)) {
      try {
        const res = await streamAiChat(aiCfg, [
          { role: 'user', content: buildRubricGradingPrompt(openScene.openQuestion.prompt, openScene.openQuestion.rubric, openAnswer.trim()) },
        ]);
        const m = res.content.match(/\{[\s\S]*\}/);
        if (m) {
          const parsed = JSON.parse(m[0]) as { scorePercent?: number; feedback?: string };
          aiComment = parsed.feedback ?? '';
          aiBonus = Math.round(((parsed.scorePercent ?? 70) / 100) * 30);
        }
      } catch {
        aiComment = 'Ответ сохранён в очередь: будет проверен учителем или при появлении сети.';
      }
    } else if (openAnswer.trim()) {
      aiComment = 'Ответ сохранён офлайн в очередь электронного журнала.';
    }

    const qPts = quizResult === 'correct' ? (quizAttempts <= 1 ? 35 : 26) : quizResult === 'revealed' ? 10 : 0;
    const cPts = calcResult === 'correct' ? (calcAttempts <= 1 ? 35 : 26) : calcResult === 'revealed' ? 10 : 0;
    const oPts = aiBonus > 0 ? aiBonus : openAnswer.trim().length >= 20 ? 22 : openAnswer.trim() ? 12 : 0;
    const percent = Math.min(100, Math.max(0, qPts + cPts + oPts + (labDone ? 5 : 0)));
    const grade: 2 | 3 | 4 | 5 = percent >= 86 ? 5 : percent >= 70 ? 4 : percent >= 50 ? 3 : 2;
    const solved = (quizResult === 'correct' ? 1 : 0) + (calcResult === 'correct' ? 1 : 0) + (openAnswer.trim() ? 1 : 0);

    await recordJournalAttemptLocal({
      attemptId: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      studentName: settings.studentName || 'Ученик',
      studentClass: settings.studentClass || '9А',
      lessonId: film.id,
      lessonTitle: film.title,
      percent,
      autoGrade: grade,
      finalGrade: grade,
      manualOverride: false,
      aiComment,
      openAnswer: openAnswer.trim(),
      notebookSnippet: personalNotes.trim() || collectedNotes.map((b) => b.bullet).filter(Boolean).join(' · '),
      solvedCount: solved,
      totalTasks: 3,
      labCompleted: labDone,
      timeSpentSec: Math.round((Date.now() - startedAtRef.current) / 1000),
    });

    setAiFeedback(aiComment);
    setSubmittedGrade(grade);
    setSubmitting(false);
    showNotice('info', `Оценка «${grade}» (${percent}%) записана в электронный журнал.`);
    onJournalSaved();
  };

  const renderStage = () => {
    if (scene.layer === 'matter_collision') return <MatterPhysicsLab onLabComplete={() => setLabDone(true)} />;
    if (scene.layer === 'function_graph') return <InteractiveGraphLab mode={scene.graphMode} />;
    if (scene.layer === 'rough_board') return <RoughBoardStage sceneId={scene.roughSceneId} />;
    if (scene.layer === 'mermaid_diagram') return <MermaidDiagramStage code={scene.mermaidCode ?? ''} />;
    if (scene.layer === 'three_rocket') return <ThreeProceduralLab />;
    if (scene.layer === 'worked_problem' && scene.problem) return <WorkedProblemBoard problem={scene.problem} />;
    if (scene.layer === 'html5_sandbox') {
      const sim = cachedSims[0];
      return sim ? (
        <iframe title={sim.title} sandbox="allow-scripts" srcDoc={sim.htmlContent} className="h-[340px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white" />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 p-8 text-center text-sm text-slate-300">
          Загрузите HTML5-симуляцию PhET в настройках (Download/vs25).
        </div>
      );
    }
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 p-6 space-y-4 text-slate-100">
        <div className="text-xs text-sky-400">Конспект урока · зафиксируйте главное</div>
        {scene.conspectBullet && <p className="text-base leading-relaxed font-medium">{scene.conspectBullet}</p>}
        {scene.conspectFormula && (
          <div className="overflow-x-auto rounded-lg bg-slate-900 p-4 text-center text-lg">
            <MathFormula latex={scene.conspectFormula} display />
          </div>
        )}
      </div>
    );
  };

  const progressRatio = scene.narration.length > 0 ? Math.min(1, spokenChar / scene.narration.length) : 0;
  const totalVoiceMin = useMemo(() => film.scenes.reduce((a, s) => a + s.voiceMinutes, 0), [film.scenes]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="flex items-center gap-3 min-w-0">
          <button type="button" onClick={() => { void ttsService.stop(); onExit(); }} className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-900 shrink-0" aria-label="Назад">
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold tracking-tight">{film.title}</h1>
            <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {SUBJECT_LABELS[film.subject]} · {film.grade} класс · {totalVoiceMin} мин голосом · Сцена {sceneIdx + 1}/{film.scenes.length}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button type="button" onClick={() => setNotebookOpen(true)} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 px-3 text-xs font-medium whitespace-nowrap shrink-0">
            <BookOpen className="h-4 w-4" />
            <span>Конспект ({collectedNotes.length})</span>
          </button>
          <button type="button" onClick={onOpenVoiceSettings} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 px-3 text-xs font-medium whitespace-nowrap shrink-0">
            <SlidersHorizontal className="h-4 w-4" />
            <span>Голос</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 space-y-4">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{scene.subtitle} · ~{scene.voiceMinutes} мин</div>
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight [text-wrap:balance]">{scene.title}</h2>
          </div>
          {renderStage()}
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {film.scenes.map((sc, idx) => (
              <button key={sc.id} type="button" onClick={() => setSceneIdx(idx)} className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 tabular-nums ${idx === sceneIdx ? 'bg-sky-600 text-white' : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300'}`}>
                {idx + 1}. {sc.layer === 'worked_problem' ? 'Задача' : sc.layer === 'matter_collision' ? 'Лаба' : sc.layer === 'three_rocket' ? '3D' : `Акт ${sc.actNumber}`}
              </button>
            ))}
          </div>
        </section>

        <section className="lg:col-span-4 space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Диктор · {settings.speechRate.toFixed(1)}×</span>
              <span className="font-mono tabular-nums">{Math.round(progressRatio * 100)}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div className="h-full bg-sky-600 transition-transform origin-left duration-150" style={{ transform: `scaleX(${progressRatio})` }} />
            </div>
            <p className="text-sm leading-relaxed max-h-56 overflow-y-auto pr-1">{scene.narration.replace(/\[пауза\]/gi, ' · ')}</p>
            <button type="button" onClick={() => void handleToggleSpeak()} className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-500">
              {speaking ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              <span>{speaking ? 'Пауза' : 'Озвучить сцену'}</span>
            </button>
          </div>

          <FilmTasksDeck
            scene={scene}
            quizChoice={quizChoice}
            quizResult={quizResult}
            onQuizChoice={setQuizChoice}
            onCheckQuiz={handleCheckQuiz}
            calcInput={calcInput}
            calcResult={calcResult}
            onCalcInput={setCalcInput}
            onCheckCalc={handleCheckCalc}
            openAnswer={openAnswer}
            onOpenAnswer={setOpenAnswer}
            submitting={submitting}
            submittedGrade={submittedGrade}
            aiFeedback={aiFeedback}
            onSaveToJournal={() => void handleSaveToJournal()}
          />

          <div className="flex items-center justify-between gap-2">
            <button type="button" disabled={sceneIdx === 0} onClick={() => setSceneIdx((i) => Math.max(0, i - 1))} className="min-h-[42px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 px-4 text-xs font-medium disabled:opacity-40">
              <ChevronLeft className="h-4 w-4" /><span>Назад</span>
            </button>
            <button type="button" disabled={sceneIdx >= film.scenes.length - 1} onClick={() => setSceneIdx((i) => Math.min(film.scenes.length - 1, i + 1))} className="min-h-[42px] inline-flex items-center gap-1 rounded-lg bg-sky-600 px-5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-40">
              <span>Далее</span><ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      </div>

      {notebookOpen && (
        <FilmNotebookDrawer
          items={collectedNotes}
          personalNotes={personalNotes}
          onPersonalNotesChange={setPersonalNotes}
          onClose={() => setNotebookOpen(false)}
        />
      )}
    </div>
  );
}
