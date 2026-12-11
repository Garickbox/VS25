import type { Lesson } from '../../engine/schema';

export const informaticsGatesLesson: Lesson = {
  schemaVersion: 1,
  id: 'info-9-logic-gates',
  subject: 'informatics',
  grade: 9,
  title: 'Логические вентили и таблицы истинности',
  description:
    'Базовые элементы процессора: конъюнкция (AND), дизъюнкция (OR), исключающее ИЛИ (XOR) и штрих Шеффера (NAND).',
  author: 'VS25 Методический фонд',
  updatedAt: '2026-12-11',
  estimatedMinutes: 10,
  tags: ['алгебра логики', 'вентили', 'цифровая схемотехника'],
  steps: [
    {
      id: 'info-1-gates',
      title: '1. Эксперимент с логическим вентилем',
      subtitle: 'Как входные сигналы A и B формируют выход Q',
      kind: 'simulation',
      autoAdvance: false,
      calculatorEnabled: false,
      scene: {
        kind: 'logic_gates',
        initialParams: { gate: 'XOR', inputA: true, inputB: false },
        controls: [
          {
            type: 'select',
            id: 'gate',
            label: 'Тип вентиля',
            options: [
              { value: 'AND', label: 'И (AND)' },
              { value: 'OR', label: 'ИЛИ (OR)' },
              { value: 'XOR', label: 'Искл. ИЛИ (XOR)' },
              { value: 'NAND', label: 'И-НЕ (NAND)' },
            ],
          },
          { type: 'toggle', id: 'inputA', label: 'Сигнал на входе A (1 / 0)' },
          { type: 'toggle', id: 'inputB', label: 'Сигнал на входе B (1 / 0)' },
        ],
        formulas: [
          {
            id: 'f-xor',
            title: 'Исключающее ИЛИ',
            expression: 'A ⊕ B = (A ∧ ¬B) ∨ (¬A ∧ B)',
          },
        ],
      },
      beats: [
        {
          id: 'i1-b1',
          text: 'Переключайте сигналы A и B и наблюдайте за таблицей истинности.',
          startOffsetMs: 0,
          durationMs: 4200,
          triggers: [{ type: 'revealFormula', formulaId: 'f-xor' }],
        },
      ],
      task: {
        type: 'simulation_goal',
        prompt: 'Выберите NAND и подайте A = 1, B = 1, чтобы получить 0 на выходе.',
        targetParams: { gate: 'NAND', inputA: true, inputB: true },
        points: 15,
        explanation: 'Вентиль NAND выдаёт 0 только при двух единицах на входе.',
      },
    },
    {
      id: 'info-2-name',
      title: '2. Закрепление: полусумматор',
      subtitle: 'Двоичное сложение битов',
      kind: 'practice',
      autoAdvance: false,
      calculatorEnabled: false,
      scene: {
        kind: 'logic_gates',
        initialParams: { gate: 'AND', inputA: true, inputB: true },
        controls: [],
        formulas: [
          {
            id: 'f-halfadder',
            title: 'Сумматор A + B',
            expression: 'Сумма S = A ⊕ B,  Перенос C = A ∧ B',
          },
        ],
      },
      beats: [
        {
          id: 'i2-b1',
          text: 'Укажите вентиль, дающий 1 только при различных входах A и B.',
          startOffsetMs: 0,
          durationMs: 4200,
          triggers: [{ type: 'revealFormula', formulaId: 'f-halfadder' }],
        },
      ],
      task: {
        type: 'text',
        prompt: 'Латинское обозначение вентиля «Исключающее ИЛИ»:',
        acceptedAnswers: ['XOR'],
        caseSensitive: false,
        points: 10,
        placeholder: 'Например: XOR',
        explanation: 'Это вентиль XOR.',
      },
    },
  ],
};
