import type { VideoLesson } from './videoSchema';

export interface VideoInteractivityStats {
  scorePct: number;
  quizTotal: number;
  quizCorrect: number;
  boardsDone: number;
  boardsTotal: number;
  notesDone: number;
  notesTotal: number;
  interactiveDone: number;
  interactiveTotal: number;
}

/**
 * Автооценка интерактива видеоурока: тесты (вес 3), задачи у доски (1), конспекты с паузой (1).
 * Возвращает процент и детализацию для журнала (оценка 2–5 ставится в App по scorePct).
 */
export function computeInteractivityScore(
  lesson: VideoLesson,
  answeredQuizzes: Record<string, boolean>,
  seenBoards: Record<string, boolean>,
  seenNotes: Record<string, boolean>,
): VideoInteractivityStats {
  const quizCues = lesson.cues.filter((c) => c.quiz);
  const boardCues = lesson.cues.filter((c) => c.boardProblem);
  const noteCues = lesson.cues.filter((c) => c.notebook && c.pauseForNote);

  const quizCorrect = quizCues.filter((c) => Boolean(answeredQuizzes[c.quiz!.id])).length;
  const quizAnswered = quizCues.filter((c) => Object.prototype.hasOwnProperty.call(answeredQuizzes, c.quiz!.id)).length;
  const boardsDone = boardCues.filter((c) => Boolean(seenBoards[c.id])).length;
  const notesDone = noteCues.filter((c) => Boolean(seenNotes[c.id])).length;

  const maxScore = quizCues.length * 3 + boardCues.length + noteCues.length || 1;
  const earned = quizCorrect * 3 + boardsDone + notesDone;
  const scorePct = Math.round((earned / maxScore) * 100);

  const interactiveTotal = new Set([...quizCues, ...boardCues, ...noteCues].map((c) => c.id)).size || 1;
  const interactiveDone = Math.min(interactiveTotal, quizAnswered + boardsDone + notesDone);

  return {
    scorePct,
    quizTotal: quizCues.length,
    quizCorrect,
    boardsDone,
    boardsTotal: boardCues.length,
    notesDone,
    notesTotal: noteCues.length,
    interactiveDone,
    interactiveTotal,
  };
}
