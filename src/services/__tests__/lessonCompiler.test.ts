import { describe, it, expect } from 'vitest';
import { compileLesson, compileSlide } from '../lessonCompiler';

describe('lessonCompiler (DSL → Lesson)', () => {
  it('explain: буллеты лежат в сетке 400×300 без налезания и выхода за низ', () => {
    const slide = compileSlide(
      {
        template: 'explain',
        title: 'Законы Ньютона',
        speech: ['Рассмотрим три закона.'],
        bullets: ['Первый закон — инерция', 'Второй — F = ma', 'Третий — действие и противодействие', 'Инерциальные системы отсчёта', 'Сила — векторная величина'],
      },
      0,
    );
    const texts = slide.actions.filter((a) => a.type === 'wb_text');
    const ys = texts.map((a) => (a.type === 'wb_text' ? a.y : 0));
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
    for (let i = 1; i < ys.length; i++) {
      expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(18);
    }
    expect(Math.max(...ys)).toBeLessThanOrEqual(280);
    expect(slide.actions.some((a) => a.type === 'speech')).toBe(true);
  });

  it('formula: tex уходит в wb_formula, а не в ручные примитивы', () => {
    const slide = compileSlide(
      {
        template: 'formula',
        title: 'Кинетическая энергия',
        tex: 'E_k=\\frac{mv^2}{2}',
        formulaNote: 'Скорость входит в квадрате',
        speech: 'Энергия растёт как квадрат скорости.',
      },
      1,
    );
    const formula = slide.actions.find((a) => a.type === 'wb_formula');
    expect(formula).toBeDefined();
    if (formula?.type === 'wb_formula') expect(formula.tex).toContain('\\frac');
  });

  it('orbit3d: сцена webgl, валидный архетип и лазер с anchorId на объект', () => {
    const slide = compileSlide(
      {
        template: 'orbit3d',
        title: 'Солнечная система',
        objectKind: 'planetSystem',
        speech: 'Планеты вращаются по орбитам.',
        callouts: [{ text: 'Солнце' }, { text: 'Земля', x: 320, y: 210 }],
      },
      2,
    );
    expect(slide.background).toBe('webgl');
    expect(slide.scene3d?.objects[0]?.kind).toBe('planetSystem');
    const lasers = slide.actions.filter((a) => a.type === 'laser');
    expect(lasers.length).toBe(2);
    expect(lasers.every((l) => l.type === 'laser' && l.anchorId === 'main')).toBe(true);
    // Невалидный kind откатывается к дефолтному архетипу, а не ломает урок.
    const fallback = compileSlide({ template: 'orbit3d', title: 'X', objectKind: 'nonsense-kind' }, 3);
    expect(fallback.scene3d?.objects[0]?.kind).toBe('planetSystem');
  });

  it('quiz: wait_user с ровно одним верным вариантом', () => {
    const slide = compileSlide(
      {
        template: 'quiz',
        title: 'Проверка',
        question: 'Что такое инерция?',
        options: ['Свойство тел сохранять скорость', 'Рост температуры', 'Гравитация', 'Трение'],
        correctIndex: 0,
        explanation: 'Тело сохраняет состояние покоя или движения.',
      },
      4,
    );
    const wait = slide.actions.find((a) => a.type === 'wait_user');
    expect(wait?.type).toBe('wait_user');
    if (wait?.type === 'wait_user') {
      expect(wait.quiz?.question).toContain('инерция');
      expect(wait.quiz?.options.filter((o) => o.correct)).toHaveLength(1);
      expect(wait.quiz?.options[0].correct).toBe(true);
    }
  });

  it('graph: точки клампятся в сетку, путь строится автоматически', () => {
    const slide = compileSlide(
      {
        template: 'graph',
        title: 'Парабола',
        points: [
          [40, 240],
          [200, 40],
          [999, -50],
        ],
        speech: 'Вершина параболы.',
      },
      5,
    );
    const draw = slide.actions.find((a) => a.type === 'wb_draw');
    expect(draw?.type).toBe('wb_draw');
    if (draw?.type === 'wb_draw') {
      expect(draw.path).toContain('M 40 240');
      expect(draw.path).not.toContain('999');
    }
    expect(slide.content.elements.length).toBeGreaterThanOrEqual(2);
  });

  it('lab-слот превращается в widget_setState для LabWidget', () => {
    const slide = compileSlide(
      {
        template: 'explain',
        title: 'Баллистика',
        speech: 'Попробуй изменить угол и скорость.',
        lab: { id: 'projectile', params: { angle: 45, speed: 22, g: 9.81 } },
      },
      6,
    );
    const set = slide.actions.find((a) => a.type === 'widget_setState');
    expect(set?.type).toBe('widget_setState');
    if (set?.type === 'widget_setState') expect(set.params.angle).toBe(45);
  });

  it('compileLesson собирает валидный Lesson с slug-id', () => {
    const lesson = compileLesson({
      title: 'Законы Ньютона',
      subject: 'physics',
      grade: 10,
      slides: [
        { template: 'explain', title: 'Введение', speech: 'Начнём.', bullets: ['План урока'] },
        { template: 'formula', title: 'Второй закон', tex: 'F=ma', speech: 'Сила равна массе на ускорение.' },
      ],
    });
    expect(lesson.schemaVersion).toBe(1);
    expect(lesson.id).toMatch(/^[a-z0-9-]+$/);
    expect(lesson.slides).toHaveLength(2);
    expect(lesson.slides[1].id).toBe('slide-2');
  });

  it('неизвестный шаблон — понятная ошибка для авторемонта', () => {
    expect(() => compileSlide({ template: 'hologram', title: 'X' }, 0)).toThrow(/template/);
  });
});
