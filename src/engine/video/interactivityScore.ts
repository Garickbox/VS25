import type { VideoLesson } from './videoSchema';

export interface VideoInteractivityStats {
  scorePct: number;
  quizTotal: number;
  quizCorrect: number;
  tfTotal: number;
  tfCorrect: number;
  numericTotal: number;
  numericCorrect: number;
  boardsDone: number;
  boardsTotal: number;
  notesDone: number;
  notesTotal: number;
  interactiveDone: number;
  interactiveTotal: number;
}

/**
 * Автооценка интерактива видеоурока:
 * тесты ×3, числовые задачи ×3, «верно/неверно» ×2, задачи у доски ×1, конспекты с паузой ×1.
 */
export function computeInteractivityScore(
  lesson: VideoLesson,
  answeredQuizzes: Record<string, boolean>,
  seenBoards: Record<string, boolean>,
  seenNotes: Record<string, boolean>,
  answeredTF: Record<string, boolean> = {},
  answeredNumeric: Record<string, boolean> = {},
): VideoInteractivityStats {
  const quizCues = lesson.cues.filter((c) => c.quiz);
  const tfCues = lesson.cues.filter((c) => c.trueFalse);
  const numCues = lesson.cues.filter((c) => c.numeric);
  const boardCues = lesson.cues.filter((c) => c.boardProblem);
  const noteCues = lesson.cues.filter((c) => c.notebook && c.pauseForNote);

  const quizCorrect = quizCues.filter((c) => Boolean(answeredQuizzes[c.quiz!.id])).length;
  const quizAnswered = quizCues.filter((c) => Object.prototype.hasOwnProperty.call(answeredQuizzes, c.quiz!.id)).length;
  const tfCorrect = tfCues.filter((c) => Boolean(answeredTF[c.trueFalse!.id])).length;
  const tfAnswered = tfCues.filter((c) => Object.prototype.hasOwnProperty.call(answeredTF, c.trueFalse!.id)).length;
  const numericCorrect = numCues.filter((c) => Boolean(answeredNumeric[c.numeric!.id])).length;
  const numericAnswered = numCues.filter((c) => Object.prototype.hasOwnProperty.call(answeredNumeric, c.numeric!.id)).length;
  const boardsDone = boardCues.filter((c) => Boolean(seenBoards[c.id])).length;
  const notesDone = noteCues.filter((c) => Boolean(seenNotes[c.id])).length;

  const maxScore =
    quizCues.length * 3 + numCues.length * 3 + tfCues.length * 2 + boardCues.length + noteCues.length || 1;
  const earned = quizCorrect * 3 + numericCorrect * 3 + tfCorrect * 2 + boardsDone + notesDone;
  const scorePct = Math.round((earned / maxScore) * 100);

  const interactiveTotal =
    new Set([...quizCues, ...tfCues, ...numCues, ...boardCues, ...noteCues].map((c) => c.id)).size || 1;
  const interactiveDone = Math.min(
    interactiveTotal,
    quizAnswered + tfAnswered + numericAnswered + boardsDone + notesDone,
  );

  return {
    scorePct,
    quizTotal: quizCues.length,
    quizCorrect,
    tfTotal: tfCues.length,
    tfCorrect,
    numericTotal: numCues.length,
    numericCorrect,
    boardsDone,
    boardsTotal: boardCues.length,
    notesDone,
    notesTotal: noteCues.length,
    interactiveDone,
    interactiveTotal,
  };
}
