import type { Lesson, StepTask } from './schema';

export type TaskSubmission =
  | { type: 'choice'; selectedIndex: number }
  | { type: 'numeric'; rawValue: string }
  | { type: 'text'; rawValue: string }
  | { type: 'simulation_goal' }
  | { type: 'reflection'; selectedIndex: number };

export interface GradeResult {
  correct: boolean;
  score: number;
  maxScore: number;
  feedback: string;
}

export interface StepProgressRecord {
  stepId: string;
  completed: boolean;
  score: number;
  maxScore: number;
  attempts: number;
  lastSubmission?: string;
}

export interface LessonSummary {
  lessonId: string;
  lessonTitle: string;
  totalScore: number;
  maxScore: number;
  percent: number;
  schoolGrade: 2 | 3 | 4 | 5;
  completedSteps: number;
  totalSteps: number;
}

export function gradeStepTask(
  task: StepTask,
  submission: TaskSubmission,
  simParams: Record<string, string | number | boolean> = {}
): GradeResult {
  if (task.type === 'choice' && submission.type === 'choice') {
    const isCorrect = submission.selectedIndex === task.correctIndex;
    return {
      correct: isCorrect,
      score: isCorrect ? task.points : 0,
      maxScore: task.points,
      feedback: isCorrect
        ? `Верно! ${task.explanation}`
        : `Неточный выбор. ${task.explanation}`,
    };
  }

  if (task.type === 'numeric' && submission.type === 'numeric') {
    const normalized = submission.rawValue.trim().replace(',', '.').replace(/\s+/g, '');
    const parsed = Number(normalized);
    if (!normalized || Number.isNaN(parsed)) {
      return {
        correct: false,
        score: 0,
        maxScore: task.points,
        feedback: 'Введите числовое значение (допускаются точка или запятая).',
      };
    }
    const diff = Math.abs(parsed - task.expectedValue);
    const isCorrect = diff <= task.tolerance;
    return {
      correct: isCorrect,
      score: isCorrect ? task.points : 0,
      maxScore: task.points,
      feedback: isCorrect
        ? `Точный расчёт! ${task.explanation}`
        : `Получилось ${parsed}${task.unit ? ' ' + task.unit : ''}, ожидалось ≈ ${task.expectedValue}${task.unit ? ' ' + task.unit : ''}. ${task.explanation}`,
    };
  }

  if (task.type === 'text' && submission.type === 'text') {
    const norm = (val: string) => {
      const trimmed = val.trim().replace(/\s+/g, ' ');
      return task.caseSensitive ? trimmed : trimmed.toLowerCase();
    };
    const userAns = norm(submission.rawValue);
    if (!userAns) {
      return {
        correct: false,
        score: 0,
        maxScore: task.points,
        feedback: 'Введите ответ перед проверкой.',
      };
    }
    const isCorrect = task.acceptedAnswers.some((ans) => norm(ans) === userAns);
    return {
      correct: isCorrect,
      score: isCorrect ? task.points : 0,
      maxScore: task.points,
      feedback: isCorrect
        ? `Отлично! ${task.explanation}`
        : `Пока не совпало. ${task.explanation}`,
    };
  }

  if (task.type === 'simulation_goal' && submission.type === 'simulation_goal') {
    const mismatches: string[] = [];
    for (const [key, expected] of Object.entries(task.targetParams)) {
      const actual = simParams[key];
      if (typeof expected === 'number') {
        const tol = task.toleranceMap?.[key] ?? 0.001;
        if (typeof actual !== 'number' || Math.abs(actual - expected) > tol) {
          mismatches.push(key);
        }
      } else if (actual !== expected) {
        mismatches.push(key);
      }
    }
    const isCorrect = mismatches.length === 0;
    return {
      correct: isCorrect,
      score: isCorrect ? task.points : 0,
      maxScore: task.points,
      feedback: isCorrect
        ? `Параметры модели настроены верно! ${task.explanation}`
        : `Проверьте параметры симуляции (${mismatches.join(', ')}). ${task.explanation}`,
    };
  }

  if (task.type === 'reflection' && submission.type === 'reflection') {
    const chosen = task.options[submission.selectedIndex];
    if (!chosen) {
      return {
        correct: false,
        score: 0,
        maxScore: task.points,
        feedback: 'Выберите вариант самооценки.',
      };
    }
    return {
      correct: true,
      score: task.points,
      maxScore: task.points,
      feedback: `Ответ сохранён: «${chosen}».`,
    };
  }

  return {
    correct: false,
    score: 0,
    maxScore: task.points,
    feedback: 'Тип ответа не соответствует заданию.',
  };
}

export function computeLessonSummary(
  lesson: Lesson,
  progressMap: Record<string, StepProgressRecord>
): LessonSummary {
  let totalScore = 0;
  let maxScore = 0;
  let completedSteps = 0;

  for (const step of lesson.steps) {
    const rec = progressMap[step.id];
    if (rec?.completed) completedSteps += 1;
    if (step.task) {
      maxScore += step.task.points;
      totalScore += Math.min(rec?.score ?? 0, step.task.points);
    }
  }

  const percent = maxScore > 0 ? Math.round((totalScore / maxScore) * 100) : 100;
  let schoolGrade: 2 | 3 | 4 | 5 = 2;
  if (percent >= 85) schoolGrade = 5;
  else if (percent >= 68) schoolGrade = 4;
  else if (percent >= 48) schoolGrade = 3;

  return {
    lessonId: lesson.id,
    lessonTitle: lesson.title,
    totalScore,
    maxScore,
    percent,
    schoolGrade,
    completedSteps,
    totalSteps: lesson.steps.length,
  };
}
