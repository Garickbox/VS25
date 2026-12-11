import type { Lesson } from '../../engine/schema';

export const probabilityTreeLesson: Lesson = {
  schemaVersion: 1,
  id: 'prob-9-bernoulli-tree',
  subject: 'probability',
  grade: 9,
  title: 'Испытания Бернулли и дерево вероятностей',
  description:
    'Визуализация дерева независимых исходов, расчёт вероятности серии событий и математическое ожидание.',
  author: 'VS25 Методический фонд',
  updatedAt: '2026-12-11',
  estimatedMinutes: 9,
  tags: ['вероятность', 'дерево исходов', 'схема Бернулли'],
  steps: [
    {
      id: 'prob-1-tree',
      title: '1. Биномиальное распределение',
      subtitle: 'Модель независимых испытаний',
      kind: 'simulation',
      autoAdvance: false,
      calculatorEnabled: true,
      scene: {
        kind: 'probability_tree',
        initialParams: { pSuccess: 0.5, trials: 3 },
        controls: [
          {
            type: 'range',
            id: 'pSuccess',
            label: 'Вероятность успеха p',
            unit: '',
            min: 0.1,
            max: 0.9,
            step: 0.1,
          },
          {
            type: 'range',
            id: 'trials',
            label: 'Число испытаний n',
            unit: '',
            min: 2,
            max: 4,
            step: 1,
          },
        ],
        formulas: [
          {
            id: 'f-bern',
            title: 'Формула Бернулли',
            expression: 'Pₙ(k) = C(n, k) · pᵏ · (1 − p)ⁿ⁻ᵏ',
          },
        ],
      },
      beats: [
        {
          id: 'p1-b1',
          text: 'Меняйте вероятность успеха p и наблюдайте, как сдвигаются столбики распределения.',
          startOffsetMs: 0,
          durationMs: 4800,
          triggers: [{ type: 'highlight', targetId: 'prob-bars', durationMs: 2800 }],
        },
      ],
      task: {
        type: 'numeric',
        prompt: 'При n = 3 бросках честной монеты (p = 0,5) найдите вероятность ровно 2 орлов.',
        unit: '',
        expectedValue: 0.375,
        tolerance: 0.005,
        points: 15,
        hint: '3 / 8',
        explanation: 'P₃(2) = 3 · 0,5² · 0,5¹ = 0,375.',
      },
    },
  ],
};
