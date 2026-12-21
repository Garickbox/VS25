import { useRef, useState } from 'react';
import { Download, Play, Square } from 'lucide-react';
import { SUBJECT_LABELS, type GradeLevel, type SubjectId } from '../../engine/schema';
import {
  buildActGenerationPrompt,
  buildDirectorSystemPrompt,
  buildLessonPlanPrompt,
  countWords,
  WORDS_PER_MINUTE_RU,
} from '../../services/aiDirectorPrompt';
import { loadAiSettings, saveAiSettings, streamAiChat, type AiSettings, type ChatTurn } from '../../services/aiGateway';
import { downloadBlob } from '../../services/folderPackService';
import { AiProviderConfigPanel } from './AiProviderConfigPanel';
import { InfourokImportBox } from './InfourokImportBox';

export function LessonStudioView() {
  const [aiSettings, setAiSettings] = useState<AiSettings>(() => loadAiSettings());
  const [topic, setTopic] = useState('Закон Ома для участка цепи');
  const [subject, setSubject] = useState<SubjectId>('physics');
  const [grade, setGrade] = useState<GradeLevel>(8);
  const [goal, setGoal] = useState('Разобрать связь силы тока, напряжения и сопротивления и решить 3 типовые задачи');
  const [includeWorkedProblems, setIncludeWorkedProblems] = useState(true);
  const [dialogueMode, setDialogueMode] = useState(true);

  const [infourokUrl, setInfourokUrl] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [sourceStatus, setSourceStatus] = useState('');

  const [planOutput, setPlanOutput] = useState('');
  const [scriptOutput, setScriptOutput] = useState('');
  const [reasoningOutput, setReasoningOutput] = useState('');
  const [streamStatus, setStreamStatus] = useState('');
  const [usageLabel, setUsageLabel] = useState('');
  const [truncated, setTruncated] = useState(false);
  const [running, setRunning] = useState(false);
  const [lastTurns, setLastTurns] = useState<ChatTurn[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  const handleAiChange = (next: AiSettings) => {
    setAiSettings(next);
    saveAiSettings(next);
  };

  const runStream = async (turns: ChatTurn[], target: 'plan' | 'script', continuation = false) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setRunning(true);
    setTruncated(false);
    setStreamStatus('');
    if (!continuation) {
      if (target === 'plan') setPlanOutput('');
      else setScriptOutput('');
      setReasoningOutput('');
    }
    setLastTurns(turns);

    try {
      const res = await streamAiChat(
        aiSettings,
        turns,
        {
          onStatus: setStreamStatus,
          onReasoning: (d) => setReasoningOutput((p) => p + d),
          onContent: (d) => (target === 'plan' ? setPlanOutput((p) => p + d) : setScriptOutput((p) => p + d)),
          onUsage: (u, model, fb) => setUsageLabel(`${model}${fb ? ' (резерв)' : ''}${u ? ` · ${u}` : ''}`),
        },
        { continuation, signal: ctrl.signal }
      );
      setTruncated(res.truncated);
      setStreamStatus(res.truncated ? 'Ответ упёрся в лимит — нажмите «Продолжить».' : 'Готово.');
    } catch (err) {
      if (!ctrl.signal.aborted) setStreamStatus(err instanceof Error ? err.message : 'Ошибка генерации');
    } finally {
      setRunning(false);
    }
  };

  const baseInput = {
    topic, subject, grade, goal, sourceMaterial: sourceText,
    includeWorkedProblems, dialogueMode, targetVoiceMinutes: 30,
  };
  const scriptWords = countWords(scriptOutput);
  const estVoiceMin = Math.round(scriptWords / WORDS_PER_MINUTE_RU);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Студия уроков-фильмов (ФГОС)</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Генерация сценариев на 30 минут голоса + интерактив, с живым диалогом, разбором задач и импортом с Инфоурока.
        </p>
      </div>

      <AiProviderConfigPanel settings={aiSettings} onChange={handleAiChange} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 text-xs">
          <h3 className="text-sm font-semibold">Параметры урока</h3>

          <label className="block space-y-1">
            <span className="font-medium">Тема урока</span>
            <input type="text" value={topic} onChange={(e) => setTopic(e.target.value)} className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 text-sm" />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="font-medium">Предмет</span>
              <select value={subject} onChange={(e) => setSubject(e.target.value as SubjectId)} className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5">
                {Object.entries(SUBJECT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-medium">Класс</span>
              <select value={grade} onChange={(e) => setGrade(Number(e.target.value) as GradeLevel)} className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5">
                {[7, 8, 9, 10, 11].map((g) => <option key={g} value={g}>{g} класс</option>)}
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-medium">Цель по ФГОС</span>
            <input type="text" value={goal} onChange={(e) => setGoal(e.target.value)} className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3" />
          </label>

          <div className="space-y-2 pt-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={includeWorkedProblems} onChange={(e) => setIncludeWorkedProblems(e.target.checked)} className="accent-sky-600" />
              <span>Разбор 2–3 типовых задач у доски</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={dialogueMode} onChange={(e) => setDialogueMode(e.target.checked)} className="accent-sky-600" />
              <span>Живой диалог (Учитель ↔ Ученик) с субординацией</span>
            </label>
          </div>

          <InfourokImportBox
            infourokUrl={infourokUrl}
            sourceText={sourceText}
            sourceStatus={sourceStatus}
            onUrlChange={setInfourokUrl}
            onTextChange={setSourceText}
            onStatusChange={setSourceStatus}
            onTitleDetected={setTopic}
          />

          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              disabled={running}
              onClick={() => void runStream([{ role: 'system', content: buildDirectorSystemPrompt() }, { role: 'user', content: buildLessonPlanPrompt(baseInput) }], 'plan')}
              className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" /><span>1. Собрать план</span>
            </button>
            {running && (
              <button type="button" onClick={() => abortRef.current?.abort()} className="min-h-[42px] inline-flex items-center gap-1.5 rounded-lg border border-red-400 px-3 font-medium text-red-500">
                <Square className="h-3.5 w-3.5" /><span>Стоп</span>
              </button>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold">План урока (7 этапов ФГОС)</span>
              <span className="font-mono tabular-nums text-slate-500">{usageLabel}</span>
            </div>
            <textarea rows={7} value={planOutput} onChange={(e) => setPlanOutput(e.target.value)} placeholder="Нажмите «1. Собрать план» для потоковой генерации..." className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-xs leading-relaxed" />
            <div className="flex flex-wrap gap-2">
              {['Этапы 1–3', 'Этапы 4–5 (лаба)', 'Этап 6 (задачи)', 'Этап 7 (проверка)'].map((label, idx) => (
                <button
                  key={label}
                  type="button"
                  disabled={running || !planOutput.trim()}
                  onClick={() => void runStream([{ role: 'system', content: buildDirectorSystemPrompt() }, { role: 'user', content: buildActGenerationPrompt(baseInput, planOutput, idx) }], 'script')}
                  className="min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 px-3 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
                >
                  2. {label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold">Сценарий урока · {scriptWords} слов · ~{estVoiceMin} мин голосом</span>
              <div className="flex items-center gap-3">
                {truncated && (
                  <button type="button" onClick={() => void runStream([...lastTurns, { role: 'assistant', content: scriptOutput }], 'script', true)} className="text-amber-600 dark:text-amber-400 font-semibold hover:underline">
                    Продолжить с обрыва
                  </button>
                )}
                {scriptOutput && (
                  <button type="button" onClick={() => void downloadBlob(new Blob([`# ${topic}\n\n${planOutput}\n\n---\n\n${scriptOutput}`], { type: 'text/markdown;charset=utf-8' }), `vs25_scenario_${Date.now()}.md`)} className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline">
                    <Download className="h-3.5 w-3.5" /><span>Скачать</span>
                  </button>
                )}
              </div>
            </div>
            {streamStatus && <div className="text-xs text-slate-500">{streamStatus}</div>}
            <textarea rows={9} value={scriptOutput} onChange={(e) => setScriptOutput(e.target.value)} placeholder="Готовый текст диктора и живой диалог для системного Android TTS..." className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-xs leading-relaxed" />
            {reasoningOutput && (
              <details className="text-xs text-slate-500">
                <summary className="cursor-pointer font-medium">Ход рассуждений модели</summary>
                <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-950 p-3 text-slate-300 font-mono text-[11px]">{reasoningOutput}</pre>
              </details>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
