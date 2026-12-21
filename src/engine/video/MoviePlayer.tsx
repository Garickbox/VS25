import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Pause, Play, RotateCcw, RotateCw, Subtitles, Volume2, X } from 'lucide-react';
import { ttsService } from '../../services/ttsService';
import { loadTtsSettings, saveTtsSettings } from '../../services/settings';
import type { VideoLesson } from './videoSchema';
import {
  collectTimelineMarkers,
  computeFxPhase,
  findActiveChapter,
  findActiveCue,
  findPassedNotebookCues,
  formatTimeMs,
  sliceCueAtTime,
} from './videoClock';
import { VideoStage3D } from './fx3d/VideoStage3D';
import { SubtitleAndHud } from './overlays/SubtitleAndHud';
import { BoardProblemOverlay } from './overlays/BoardProblemOverlay';
import { NotebookDrawer } from './overlays/NotebookDrawer';
import { CollisionLabOverlay, QuizPauseOverlay } from './overlays/InteractiveLabAndQuiz';

interface MoviePlayerProps {
  lesson: VideoLesson;
  onExit: () => void;
  onFinish?: (scorePct: number, completedCount: number, totalCount: number) => void;
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];

/**
 * Непрерывный видеоурок VS25 (БЕЗ слайдов!):
 * - Живая перемотка по единому таймлайну (3D-шейдеры, частицы, векторы, доска и конспект — чистая функция от t).
 * - Синхронизированный звук при перемотке: при seek речь мгновенно стартует с ближайшей границы слова.
 */
export function MoviePlayer({ lesson, onExit, onFinish }: MoviePlayerProps) {
  const [playing, setPlaying] = useState(false);
  const [timeMs, setTimeMs] = useState(0);
  const [speed, setSpeed] = useState(() => loadTtsSettings().speed || 1);
  const [showSubs, setShowSubs] = useState(true);
  const [notebookOpen, setNotebookOpen] = useState(false);
  const [activeQuizId, setActiveQuizId] = useState<string | null>(null);
  const [labOpen, setLabOpen] = useState(false);
  const [answeredQuizzes, setAnsweredQuizzes] = useState<Record<string, boolean>>({});
  const [visitedLabs, setVisitedLabs] = useState<Record<string, boolean>>({});
  const [activeWordIdx, setActiveWordIdx] = useState(0);

  const timeMsRef = useRef(0);
  const playingRef = useRef(false);
  const scrubbingRef = useRef(false);
  const phaseRef = useRef(0);
  const variantRef = useRef('');
  const genIdRef = useRef(1);
  const speedRef = useRef(speed);
  const lastCueIdxRef = useRef(-1);

  useEffect(() => { speedRef.current = speed; }, [speed]);
  useEffect(() => { playingRef.current = playing; }, [playing]);

  const markers = useMemo(() => collectTimelineMarkers(lesson), [lesson]);
  const { cue, index: cueIndex } = useMemo(() => findActiveCue(lesson, timeMs), [lesson, timeMs]);
  const chapter = useMemo(() => findActiveChapter(lesson, timeMs), [lesson, timeMs]);
  const passedNotes = useMemo(() => findPassedNotebookCues(lesson, timeMs), [lesson, timeMs]);

  const syncVisualRefs = useCallback((t: number) => {
    const active = findActiveCue(lesson, t);
    phaseRef.current = computeFxPhase(active.cue, t);
    variantRef.current = active.cue.fxVariant ?? '';
  }, [lesson]);

  useEffect(() => { syncVisualRefs(timeMs); }, [timeMs, syncVisualRefs]);

  const stopSpeech = useCallback(() => {
    genIdRef.current += 1;
    void ttsService.stop();
  }, []);

  /** Запускает озвучку реплики точно с нужной секунды (граница слова). */
  const playFromTime = useCallback((startAtMs: number) => {
    const myGen = ++genIdRef.current;
    const { cue: c, index: idx } = findActiveCue(lesson, startAtMs);
    lastCueIdxRef.current = idx;
    timeMsRef.current = startAtMs;
    setTimeMs(startAtMs);
    syncVisualRefs(startAtMs);

    const slice = sliceCueAtTime(c, startAtMs);
    setActiveWordIdx(slice.wordOffset);
    const ttsCfg = loadTtsSettings();
    const cueDur = Math.max(1, c.endMs - c.startMs);
    const baseStartMs = startAtMs;

    void ttsService.speakAndAwait(
      slice.text,
      c.speaker === 'student' ? 'ruslan' : ttsCfg.voiceId,
      Math.max(0.8, Math.min(1.8, speedRef.current)),
      myGen,
      65000,
      undefined,
      (frac) => {
        if (genIdRef.current !== myGen || !playingRef.current || scrubbingRef.current) return;
        const word = Math.min(slice.totalWords - 1, slice.wordOffset + Math.floor(frac * (slice.totalWords - slice.wordOffset)));
        setActiveWordIdx(word);
        const targetMs = Math.min(c.endMs - 80, baseStartMs + frac * (c.endMs - baseStartMs));
        if (targetMs > timeMsRef.current - 250) {
          timeMsRef.current = targetMs;
          setTimeMs(targetMs);
          syncVisualRefs(targetMs);
        }
      },
      { pitchSemitones: c.speaker === 'student' ? 1.5 : ttsCfg.pitchSemitones },
    ).then((res) => {
      if (genIdRef.current !== myGen || !playingRef.current || scrubbingRef.current) return;
      if (res.status === 'cancelled') return;

      // Авто-пауза на квизе или лаборатории
      if (c.quiz && !answeredQuizzes[c.quiz.id]) {
        setPlaying(false);
        setActiveQuizId(c.quiz.id);
        return;
      }
      if (c.pauseForLab && !visitedLabs[c.id]) {
        setPlaying(false);
        setLabOpen(true);
        setVisitedLabs((prev) => ({ ...prev, [c.id]: true }));
        return;
      }

      if (idx + 1 < lesson.cues.length) {
        playFromTime(lesson.cues[idx + 1].startMs);
      } else {
        setPlaying(false);
        timeMsRef.current = lesson.durationMs;
        setTimeMs(lesson.durationMs);
        const totalQ = lesson.cues.filter((x) => x.quiz).length || 1;
        const rightQ = Object.values(answeredQuizzes).filter(Boolean).length;
        onFinish?.(Math.round((rightQ / totalQ) * 100), lesson.cues.length, lesson.cues.length);
      }
    });
    void cueDur;
  }, [lesson, syncVisualRefs, answeredQuizzes, visitedLabs, onFinish]);

  // Фоновый плавный тик 3D-таймлайна (если TTS молчит или не дал progress-событий)
  useEffect(() => {
    if (!playing || scrubbingRef.current) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - last) * speedRef.current;
      last = now;
      const curCue = lesson.cues[lastCueIdxRef.current] ?? cue;
      const next = Math.min(curCue.endMs - 40, timeMsRef.current + dt);
      timeMsRef.current = next;
      syncVisualRefs(next);
      setTimeMs(next);
    }, 60);
    return () => window.clearInterval(id);
  }, [playing, cue, lesson.cues, syncVisualRefs]);

  useEffect(() => () => stopSpeech(), [stopSpeech]);

  const togglePlay = () => {
    if (playing) {
      setPlaying(false);
      stopSpeech();
    } else {
      setPlaying(true);
      playFromTime(timeMsRef.current >= lesson.durationMs - 400 ? 0 : timeMsRef.current);
    }
  };

  const commitSeek = (targetMs: number) => {
    const clamped = Math.max(0, Math.min(lesson.durationMs - 100, targetMs));
    timeMsRef.current = clamped;
    setTimeMs(clamped);
    syncVisualRefs(clamped);
    const { cue: c } = findActiveCue(lesson, clamped);
    setActiveWordIdx(sliceCueAtTime(c, clamped).wordOffset);
    scrubbingRef.current = false;
    if (playingRef.current) {
      stopSpeech();
      playFromTime(clamped);
    }
  };

  const handleScrubPreview = (val: number) => {
    if (!scrubbingRef.current) {
      scrubbingRef.current = true;
      stopSpeech();
    }
    timeMsRef.current = val;
    setTimeMs(val);
    syncVisualRefs(val);
    const { cue: c } = findActiveCue(lesson, val);
    setActiveWordIdx(sliceCueAtTime(c, val).wordOffset);
  };

  const cycleSpeed = () => {
    const idx = SPEEDS.indexOf(speed);
    const next = SPEEDS[(idx + 1) % SPEEDS.length];
    setSpeed(next);
    const cur = loadTtsSettings();
    saveTtsSettings({ ...cur, speed: Math.min(1.5, Math.max(0.8, next)) });
    if (playing) {
      stopSpeech();
      window.setTimeout(() => playFromTime(timeMsRef.current), 40);
    }
  };

  const localProg = Math.min(1, Math.max(0, (timeMs - cue.startMs) / Math.max(1, cue.endMs - cue.startMs)));
  const activeQuiz = activeQuizId ? lesson.cues.find((c) => c.quiz?.id === activeQuizId)?.quiz ?? null : null;

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#040714', color: '#f8fafc', overflow: 'hidden', userSelect: 'none' }}>
      <VideoStage3D sceneId={cue.scene} phaseRef={phaseRef} variantRef={variantRef} />

      {/* Верхняя панель фильма */}
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 25, padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, background: 'linear-gradient(180deg, rgba(4,7,20,0.92), transparent)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <button onClick={() => { stopSpeech(); onExit(); }} style={iconBtn} title="Выйти"><X size={16} /></button>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{lesson.title}</div>
            <div style={{ fontSize: 10, color: '#94a3b8' }}>{lesson.subject} · {lesson.grade} кл. · Видеоурок {formatTimeMs(lesson.durationMs)} · реплика {cueIndex + 1}/{lesson.cues.length}</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <button onClick={() => setNotebookOpen((v) => !v)} style={pillBtn(notebookOpen)}><BookOpen size={14} /> Конспект ({passedNotes.length})</button>
          <button onClick={() => setShowSubs((v) => !v)} style={pillBtn(showSubs)} title="Субтитры"><Subtitles size={14} /></button>
        </div>
      </div>

      {cue.boardProblem && <BoardProblemOverlay problem={cue.boardProblem} localProgress={localProg} />}
      <SubtitleAndHud cue={cue} activeWordIndex={activeWordIdx} chapterTitle={chapter.title} showSubtitles={showSubs} />

      {/* Нижний контрол-бар видеоплеера с живой перемоткой */}
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 25, padding: '14px 16px 12px', background: 'linear-gradient(0deg, rgba(4,7,20,0.96) 65%, transparent)' }}>
        <div style={{ position: 'relative', marginBottom: 8 }}>
          {/* Маркеры глав, квизов, конспектов и лабораторий */}
          <div style={{ position: 'relative', height: 8, pointerEvents: 'none', marginBottom: -4 }}>
            {markers.map((m) => (
              <div
                key={m.id}
                title={`${formatTimeMs(m.timeMs)} — ${m.label}`}
                style={{
                  position: 'absolute', left: `${(m.timeMs / lesson.durationMs) * 100}%`, top: 0,
                  width: 4, height: 6, borderRadius: 2, transform: 'translateX(-50%)',
                  background: m.kind === 'quiz' ? '#fbbf24' : m.kind === 'lab' ? '#34d399' : m.kind === 'problem' ? '#a78bfa' : '#38bdf8',
                }}
              />
            ))}
          </div>
          <input
            type="range"
            min={0}
            max={lesson.durationMs}
            step={250}
            value={timeMs}
            onChange={(e) => handleScrubPreview(Number(e.target.value))}
            onPointerUp={(e) => commitSeek(Number((e.target as HTMLInputElement).value))}
            onKeyUp={(e) => commitSeek(Number((e.target as HTMLInputElement).value))}
            aria-label="Перемотка видеоурока"
            style={{ width: '100%', accentColor: '#38bdf8', cursor: 'pointer', height: 18 }}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button onClick={() => commitSeek(timeMsRef.current - 15000)} style={iconBtn} title="−15 сек"><RotateCcw size={15} /></button>
            <button onClick={togglePlay} style={{ ...iconBtn, background: 'linear-gradient(135deg,#22d3ee,#a78bfa)', color: '#04101e', width: 40, border: 'none' }} title={playing ? 'Пауза' : 'Смотреть'}>
              {playing ? <Pause size={17} /> : <Play size={17} />}
            </button>
            <button onClick={() => commitSeek(timeMsRef.current + 15000)} style={iconBtn} title="+15 сек"><RotateCw size={15} /></button>
            <span style={{ fontSize: 12, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: '#e2e8f0', marginLeft: 4 }}>
              {formatTimeMs(timeMs)} / {formatTimeMs(lesson.durationMs)}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button onClick={() => { setPlaying(false); stopSpeech(); setLabOpen(true); }} style={pillBtn(false)}>Лаба</button>
            <button onClick={cycleSpeed} style={pillBtn(false)}>{speed}×</button>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: '#94a3b8' }}>
              <Volume2 size={14} /> TTS sync
            </span>
          </div>
        </div>
      </div>

      {notebookOpen && (
        <NotebookDrawer
          lessonId={lesson.id}
          entries={passedNotes}
          onJump={(t) => { setNotebookOpen(false); commitSeek(t); }}
          onClose={() => setNotebookOpen(false)}
        />
      )}
      {labOpen && (
        <CollisionLabOverlay onContinue={() => {
          setLabOpen(false);
          setPlaying(true);
          playFromTime(Math.min(lesson.durationMs - 200, cue.endMs));
        }} />
      )}
      {activeQuiz && (
        <QuizPauseOverlay
          quiz={activeQuiz}
          onAnswer={(correct) => {
            setAnsweredQuizzes((p) => ({ ...p, [activeQuiz.id]: correct }));
            setActiveQuizId(null);
            setPlaying(true);
            playFromTime(Math.min(lesson.durationMs - 200, cue.endMs));
          }}
        />
      )}
    </div>
  );
}

const iconBtn: React.CSSProperties = { height: 34, width: 34, borderRadius: 10, background: 'rgba(15,23,42,0.82)', border: '1px solid rgba(148,163,184,0.3)', color: '#f8fafc', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' };
const pillBtn = (active: boolean): React.CSSProperties => ({ height: 32, padding: '0 10px', borderRadius: 10, background: active ? 'rgba(56,189,248,0.22)' : 'rgba(15,23,42,0.82)', border: `1px solid ${active ? '#38bdf8' : 'rgba(148,163,184,0.3)'}`, color: active ? '#e0f2fe' : '#e2e8f0', fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer', whiteSpace: 'nowrap' });
