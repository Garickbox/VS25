import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Pause, Play, RotateCcw, RotateCw, Subtitles, Volume2, X } from 'lucide-react';
import { ttsService } from '../../services/ttsService';
import { playChalk, playPencil } from '../../services/sfx';
import { loadSystemVoicePref, loadTtsSettings, resolveVoiceForSpeaker, saveTtsSettings } from '../../services/settings';
import type { VideoAsset, VideoLesson } from './videoSchema';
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
import { computeInteractivityScore, type VideoInteractivityStats } from './interactivityScore';
import type { StagePropSpec, StageSpec } from './fx3d/glbScene';
import type { CameraHudState, CameraRigHandle } from './fx3d/cameraRig';
import { SubtitleAndHud } from './overlays/SubtitleAndHud';
import { CinemaHud } from './overlays/CinemaHud';
import { BoardProblemOverlay } from './overlays/BoardProblemOverlay';
import { NotebookDrawer } from './overlays/NotebookDrawer';
import { TableOverlay } from './overlays/TableOverlay';
import { NotebookPauseOverlay } from './overlays/NotebookPauseOverlay';
import { NumericAnswerOverlay, QuizPauseOverlay, TrueFalseOverlay } from './overlays/InteractiveLabAndQuiz';

interface MoviePlayerProps {
  lesson: VideoLesson;
  onExit: () => void;
  onFinish?: (scorePct: number, completedCount: number, totalCount: number, stats?: VideoInteractivityStats) => void;
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];

export function MoviePlayer({ lesson, onExit, onFinish }: MoviePlayerProps) {
  const [playing, setPlaying] = useState(false);
  const [timeMs, setTimeMs] = useState(0);
  const [speed, setSpeed] = useState(() => loadTtsSettings().speed || 1);
  const [showSubs, setShowSubs] = useState(true);
  const [letterbox, setLetterbox] = useState(true);
  const [notebookOpen, setNotebookOpen] = useState(false);
  const [activeQuizId, setActiveQuizId] = useState<string | null>(null);
  const [activeTFId, setActiveTFId] = useState<string | null>(null);
  const [activeNumericId, setActiveNumericId] = useState<string | null>(null);
  const [notePauseCueId, setNotePauseCueId] = useState<string | null>(null);
  const [answeredQuizzes, setAnsweredQuizzes] = useState<Record<string, boolean>>({});
  const [answeredTF, setAnsweredTF] = useState<Record<string, boolean>>({});
  const [answeredNumeric, setAnsweredNumeric] = useState<Record<string, boolean>>({});
  const [seenNotes, setSeenNotes] = useState<Record<string, boolean>>({});
  const [seenBoards, setSeenBoards] = useState<Record<string, boolean>>({});
  const [activeWordIdx, setActiveWordIdx] = useState(0);
  const [camHud, setCamHud] = useState<CameraHudState>({
    shotLabel: 'ПЛАН 1 · ОБЩИЙ',
    cameraMode: 'auto',
    zoomPct: 100,
    fxFlash: 0,
    fxFlashColor: 'rgba(255,155,66,0.55)',
  });

  const timeMsRef = useRef(0);
  const playingRef = useRef(false);
  const scrubbingRef = useRef(false);
  const phaseRef = useRef(0);
  const genIdRef = useRef(1);
  const speedRef = useRef(speed);
  const lastCueIdxRef = useRef(-1);
  const boardSoundRef = useRef<Set<string>>(new Set());
  const cameraHandleRef = useRef<CameraRigHandle | null>(null);

  useEffect(() => { speedRef.current = speed; }, [speed]);
  useEffect(() => { playingRef.current = playing; }, [playing]);

  const markers = useMemo(() => collectTimelineMarkers(lesson), [lesson]);
  const { cue, index: cueIndex } = useMemo(() => findActiveCue(lesson, timeMs), [lesson, timeMs]);
  const chapter = useMemo(() => findActiveChapter(lesson, timeMs), [lesson, timeMs]);
  const passedNotes = useMemo(() => findPassedNotebookCues(lesson, timeMs), [lesson, timeMs]);

  const syncVisualRefs = useCallback((t: number) => {
    const active = findActiveCue(lesson, t);
    phaseRef.current = computeFxPhase(active.cue, t);
  }, [lesson]);

  useEffect(() => { syncVisualRefs(timeMs); }, [timeMs, syncVisualRefs]);

  // Автоучёт интерактива: просмотренная задача у доски засчитывается сразу.
  useEffect(() => {
    if (!cue.boardProblem) return;
    if (!boardSoundRef.current.has(cue.id)) {
      boardSoundRef.current.add(cue.id);
      playChalk();
    }
    setSeenBoards((prev) => (prev[cue.id] ? prev : { ...prev, [cue.id]: true }));
  }, [cue]);

  const stopSpeech = useCallback(() => {
    genIdRef.current += 1;
    void ttsService.stop();
  }, []);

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
    const sysPref = loadSystemVoicePref();
    const voiceCfg = resolveVoiceForSpeaker(c.speaker, sysPref, ttsCfg, speedRef.current);
    const baseStartMs = startAtMs;

    void ttsService.speakAndAwait(
      slice.text,
      voiceCfg.voiceId,
      voiceCfg.speed,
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
      {
        enginePackage: voiceCfg.enginePackage,
        voiceName: voiceCfg.voiceName,
        pitchSemitones: voiceCfg.pitchSemitones,
      },
    ).then((res) => {
      if (genIdRef.current !== myGen || !playingRef.current || scrubbingRef.current) return;
      if (res.status === 'cancelled') return;

      if (c.pauseForNote && c.notebook && !seenNotes[c.id]) {
        playPencil();
        setPlaying(false);
        setNotePauseCueId(c.id);
        setSeenNotes((prev) => ({ ...prev, [c.id]: true }));
        return;
      }
      if (c.quiz && !answeredQuizzes[c.quiz.id]) {
        setPlaying(false);
        setActiveQuizId(c.quiz.id);
        return;
      }
      if (c.trueFalse && !answeredTF[c.trueFalse.id]) {
        setPlaying(false);
        setActiveTFId(c.trueFalse.id);
        return;
      }
      if (c.numeric && !answeredNumeric[c.numeric.id]) {
        setPlaying(false);
        setActiveNumericId(c.numeric.id);
        return;
      }

      if (idx + 1 < lesson.cues.length) {
        playFromTime(lesson.cues[idx + 1].startMs);
      } else {
        setPlaying(false);
        timeMsRef.current = lesson.durationMs;
        setTimeMs(lesson.durationMs);
        // Автооценка за интерактив: тесты (вес 3), задачи у доски (1), конспекты-паузы (1).
        const stats = computeInteractivityScore(lesson, answeredQuizzes, seenBoards, seenNotes, answeredTF, answeredNumeric);
        onFinish?.(stats.scorePct, stats.interactiveDone, stats.interactiveTotal, stats);
      }
    });
  }, [lesson, syncVisualRefs, answeredQuizzes, answeredTF, answeredNumeric, seenNotes, seenBoards, onFinish]);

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

  const resumeAfterNotePause = () => {
    const pausedCue = notePauseCueId ? lesson.cues.find((x) => x.id === notePauseCueId) : null;
    setNotePauseCueId(null);
    const nextMs = pausedCue ? Math.min(lesson.durationMs - 200, pausedCue.endMs) : timeMsRef.current;
    setPlaying(true);
    playFromTime(nextMs);
  };

  const togglePlay = () => {
    if (notePauseCueId) { resumeAfterNotePause(); return; }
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
  const activeTF = activeTFId ? lesson.cues.find((c) => c.trueFalse?.id === activeTFId)?.trueFalse ?? null : null;
  const activeNumeric = activeNumericId ? lesson.cues.find((c) => c.numeric?.id === activeNumericId)?.numeric ?? null : null;
  const notePauseCue = notePauseCueId ? lesson.cues.find((c) => c.id === notePauseCueId) ?? null : null;

  // Постановка кадра: герой + реквизит из облачных моделей урока, эффект и план камеры.
  const stage = useMemo<StageSpec>(() => {
    const findAsset = (id?: string): VideoAsset | null => {
      if (!id) return null;
      return lesson.assets?.find((a) => a.id === id) ?? { id };
    };
    const hero = cue.assetId ? findAsset(cue.assetId) : lesson.assets?.[0] ?? null;
    const props = (cue.props ?? [])
      .map((p): StagePropSpec | null => {
        const asset = findAsset(p.assetId);
        if (!asset) return null;
        return {
          asset,
          position: p.position ? Array.from(p.position as number[]) : undefined,
          rotation: p.rotation ? Array.from(p.rotation as number[]) : undefined,
          scale: p.scale,
          spin: p.spin,
          bob: p.bob,
        };
      })
      .filter((p): p is StagePropSpec => p !== null);
    return {
      hero,
      props,
      effect: cue.effect,
      cameraPreset: cue.cameraPreset,
      timeOfDay: cue.timeOfDay,
      weather: cue.weather,
      actions: cue.actions,
    };
  }, [cue, lesson.assets]);
  const allNoteCues = useMemo(() => lesson.cues.filter((c) => c.notebook), [lesson]);
  const notePauseIdx = notePauseCue ? allNoteCues.findIndex((c) => c.id === notePauseCue.id) + 1 : 0;

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#040714', color: '#f8fafc', overflow: 'hidden', userSelect: 'none' }}>
      <VideoStage3D
        stage={stage}
        phaseRef={phaseRef}
        cameraHandleRef={cameraHandleRef}
        onHudState={setCamHud}
      />

      <CinemaHud
        hud={camHud}
        letterbox={letterbox}
        showSubtitles={showSubs}
        onToggleLetterbox={() => setLetterbox((v) => !v)}
        onZoomOut={() => cameraHandleRef.current?.zoomBy(1.28)}
        onZoomIn={() => cameraHandleRef.current?.zoomBy(0.78)}
        onResetCamera={() => cameraHandleRef.current?.reset()}
        onToggleMode={(mode) => cameraHandleRef.current?.setMode(mode)}
      />

      <div style={{ position: 'absolute', top: letterbox ? 14 : 0, left: 0, right: 0, zIndex: 25, padding: '8px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, background: 'linear-gradient(180deg, rgba(4,7,20,0.9), transparent)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <button onClick={() => { stopSpeech(); onExit(); }} style={iconBtn} title="Выйти"><X size={16} /></button>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{lesson.title}</div>
            <div style={{ fontSize: 10, color: '#94a3b8' }}>{lesson.subject} · {lesson.grade} кл. · {formatTimeMs(lesson.durationMs)} · реплика {cueIndex + 1}/{lesson.cues.length}</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <button onClick={() => setNotebookOpen((v) => !v)} style={pillBtn(notebookOpen)}><BookOpen size={14} /> Конспект ({passedNotes.length})</button>
          <button onClick={() => setShowSubs((v) => !v)} style={pillBtn(showSubs)} title="Субтитры"><Subtitles size={14} /></button>
        </div>
      </div>

      {cue.boardProblem && <BoardProblemOverlay problem={cue.boardProblem} localProgress={localProg} />}
      {cue.table && <TableOverlay table={cue.table} />}
      <SubtitleAndHud cue={cue} activeWordIndex={activeWordIdx} chapterTitle={chapter.title} showSubtitles={showSubs} />

      <div style={{ position: 'absolute', left: 0, right: 0, bottom: letterbox ? 12 : 0, zIndex: 25, padding: '10px 16px 10px', background: 'linear-gradient(0deg, rgba(4,7,20,0.96) 65%, transparent)' }}>
        <div style={{ position: 'relative', marginBottom: 6 }}>
          <div style={{ position: 'relative', height: 8, pointerEvents: 'none', marginBottom: -4 }}>
            {markers.map((m) => (
              <div
                key={m.id}
                title={`${formatTimeMs(m.timeMs)} — ${m.label}`}
                style={{
                  position: 'absolute', left: `${(m.timeMs / lesson.durationMs) * 100}%`, top: 0,
                  width: 4, height: 6, borderRadius: 2, transform: 'translateX(-50%)',
                  background: m.kind === 'quiz' ? '#fbbf24' : m.kind === 'problem' ? '#a78bfa' : '#38bdf8',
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
            <button onClick={cycleSpeed} style={pillBtn(false)}>{speed}×</button>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: '#94a3b8' }}>
              <Volume2 size={14} /> 2 голоса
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
      {notePauseCue?.notebook && (
        <NotebookPauseOverlay
          note={notePauseCue.notebook}
          noteIndex={Math.max(1, notePauseIdx)}
          totalNotes={Math.max(1, allNoteCues.length)}
          onContinue={resumeAfterNotePause}
        />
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
      {activeTF && (
        <TrueFalseOverlay
          task={activeTF}
          onAnswer={(correct) => {
            setAnsweredTF((p) => ({ ...p, [activeTF.id]: correct }));
            setActiveTFId(null);
            setPlaying(true);
            playFromTime(Math.min(lesson.durationMs - 200, cue.endMs));
          }}
        />
      )}
      {activeNumeric && (
        <NumericAnswerOverlay
          task={activeNumeric}
          onAnswer={(correct) => {
            setAnsweredNumeric((p) => ({ ...p, [activeNumeric.id]: correct }));
            setActiveNumericId(null);
            setPlaying(true);
            playFromTime(Math.min(lesson.durationMs - 200, cue.endMs));
          }}
        />
      )}
    </div>
  );
}

const iconBtn: React.CSSProperties = { height: 34, width: 34, borderRadius: 10, background: 'rgba(15,23,42,0.85)', border: '1px solid rgba(148,163,184,0.3)', color: '#f8fafc', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' };
const pillBtn = (active: boolean): React.CSSProperties => ({ height: 32, padding: '0 10px', borderRadius: 10, background: active ? 'rgba(56,189,248,0.22)' : 'rgba(15,23,42,0.85)', border: `1px solid ${active ? '#38bdf8' : 'rgba(148,163,184,0.3)'}`, color: active ? '#e0f2fe' : '#e2e8f0', fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer', whiteSpace: 'nowrap' });
