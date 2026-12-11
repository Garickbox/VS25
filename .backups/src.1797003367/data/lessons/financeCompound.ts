import type { Lesson } from '../../engine/schema';

export const financeCompoundLesson: Lesson = {
  schemaVersion: 1,
  id: 'fin-10-compound-inflation',
  subject: 'finance',
  grade: 10,
  title: 'Сложный процент и влияние инфляции',
  description:
    'Почему реальная покупательная способность сбережений отличается от номинальной суммы на счёте.',
  author: 'VS25 Методический фонд',
  updatedAt: '2026-12-11',
  estimatedMinutes: 10,
  tags: ['финансы', 'сложный процент', 'инфляция'],
  steps: [
    {
      id: 'fin-1-curves',
      title: '1. Номинал против инфляции',
      subtitle: 'Кривые накопления на горизонте лет',
      kind: 'simulation',
      autoAdvance: false,
      calculatorEnabled: true,
      scene: {
        kind: 'compound_interest',
        initialParams: { principal: 100000, annualRate: 12, inflationRate: 7, years: 10 },
        controls: [
          { type: 'range', id: 'annualRate', label: 'Ставка вклада', unit: '%', min: 2, max: 22, step: 1 },
          { type: 'range', id: 'inflationRate', label: 'Годовая инфляция', unit: '%', min: 0, max: 18, step: 1 },
          { type: 'range', id: 'years', label: 'Срок накопления', unit: 'лет', min: 3, max: 20, step: 1 },
        ],
        formulas: [
          {
            id: 'f-compound',
            title: 'Сложный процент с поправкой на инфляцию',
            expression: 'S_реал = P · ((1 + r) / (1 + i))ᵗ',
          },
        ],
      },
      beats: [
        {
          id: 'f1-b1',
          text: 'Сравните номинальную кривую и реальную покупательную способность денег.',
          startOffsetMs: 0,
          durationMs: 4800,
          triggers: [{ type: 'revealFormula', formulaId: 'f-compound' }],
        },
      ],
      task: {
        type: 'numeric',
        prompt: 'Сколько составит вклад 100 000 ₽ через 2 года под 10% годовых (без учёта инфляции)?',
        unit: '₽',
        expectedValue: 121000,
        tolerance: 10,
        points: 15,
        hint: '100 000 · 1,1 · 1,1',
        explanation: '100 000 · 1,21 = 121 000 ₽.',
      },
    },
  ],
};
