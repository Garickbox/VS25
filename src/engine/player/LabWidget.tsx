import { useEffect, useState } from 'react';

type WidgetParams = Record<string, number | string | boolean>;

/** Русские подписи параметров лабораторий (ключи в DSL остаются английскими). */
export const PARAM_LABELS: Record<string, string> = {
  angle: 'Угол броска, °',
  speed: 'Скорость, м/с',
  g: 'Гравитация, м/с²',
  scaleX: 'Масштаб X',
  scaleY: 'Масштаб Y',
  startX: 'Старт по X',
  startY: 'Старт по Y',
  mass: 'Масса, кг',
  m: 'Масса m, кг',
  a: 'Ускорение a, м/с²',
  force: 'Сила, Н',
  friction: 'Трение',
  iterations: 'Повторы',
  step: 'Шаг',
  height: 'Высота, м',
  velocity: 'Скорость, м/с',
  time: 'Время, с',
  temperature: 'Температура, °C',
};

export const LAB_TITLES: Record<string, string> = {
  projectile: 'Лаборатория: баллистика',
  inertia: 'Лаборатория: инерция',
  'force-calc': 'Лаборатория: сила F = ma',
  'loop-counter': 'Лаборатория: цикл',
};

export function paramLabel(key: string): string {
  return PARAM_LABELS[key] ?? key;
}

interface LabState {
  id: string;
  params: WidgetParams;
  highlightPart: string | null;
}

/** Ballistic preview path (SVG coords) for projectile-style lab params. */
export function computeTrajectoryPath(params: WidgetParams, width = 340, height = 150): string | null {
  const num = (k: string, dflt: number) => {
    const v = params[k];
    return typeof v === 'number' && Number.isFinite(v) ? v : dflt;
  };
  const angle = ((num('angle', 45) * Math.PI) / 180);
  const speed = num('speed', 20);
  const g = num('g', 9.81) || 9.81;
  const sx = num('scaleX', 4);
  const sy = num('scaleY', 4);
  const startX = num('startX', 24);
  const startY = height - 16;
  const vx = speed * Math.cos(angle);
  const vy = speed * Math.sin(angle);
  const tMax = (2 * vy) / g;
  if (!(tMax > 0) || width <= startX) return null;
  const range = vx * tMax * sx;
  const fit = range > width - startX - 10 ? (width - startX - 10) / (vx * sx) : tMax;
  const pts: string[] = [];
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const t = (fit * i) / steps;
    const x = startX + vx * t * sx;
    const y = startY - (vy * t - 0.5 * g * t * t) * sy;
    pts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${Math.max(4, y).toFixed(1)}`);
  }
  return pts.join(' ');
}

/**
 * Interactive mini-lab overlay. Lessons drive it through the existing
 * widget_setState / widget_highlight actions (executor dispatches
 * 'vs25:widget-set' / 'vs25:widget-highlight' window events); the student
 * tweaks numeric params with sliders and sees the result live, e.g. a
 * ballistic trajectory preview, before continuing the lesson.
 */
export function LabWidget() {
  const [lab, setLab] = useState<LabState | null>(null);

  useEffect(() => {
    const onSet = (e: Event) => {
      const detail = (e as CustomEvent<{ id: string; params: WidgetParams }>).detail;
      if (!detail?.id) return;
      setLab((prev) => ({
        id: detail.id,
        params: { ...(prev?.id === detail.id ? prev.params : {}), ...(detail.params ?? {}) },
        highlightPart: prev?.id === detail.id ? prev.highlightPart : null,
      }));
    };
    const onHighlight = (e: Event) => {
      const detail = (e as CustomEvent<{ id: string; part: string }>).detail;
      if (!detail?.id) return;
      setLab((prev) =>
        prev && prev.id === detail.id
          ? { ...prev, highlightPart: detail.part }
          : { id: detail.id, params: prev?.params ?? {}, highlightPart: detail.part },
      );
    };
    window.addEventListener('vs25:widget-set', onSet);
    window.addEventListener('vs25:widget-highlight', onHighlight);
    return () => {
      window.removeEventListener('vs25:widget-set', onSet);
      window.removeEventListener('vs25:widget-highlight', onHighlight);
    };
  }, []);

  if (!lab) return null;

  const numericEntries = Object.entries(lab.params).filter(
    (entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]),
  );
  const trajectory = computeTrajectoryPath(lab.params);
  const highlighted = lab.highlightPart !== null;

  return (
    <div
      data-lab-widget={lab.id}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        position: 'absolute',
        left: 8,
        right: 8,
        bottom: 8,
        zIndex: 6,
        maxHeight: '52%',
        overflowY: 'auto',
        background: 'rgba(5,8,24,.94)',
        border: `1px solid ${highlighted ? '#22d3ee' : 'rgba(99,116,168,.45)'}`,
        borderRadius: 10,
        padding: '10px 12px',
        color: '#e2e8f0',
        boxShadow: highlighted ? '0 0 0 1px rgba(34,211,238,.5)' : undefined,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 800 }}>{LAB_TITLES[lab.id] ?? 'Лаборатория'}</div>
        <button
          onClick={() => setLab(null)}
          style={{ background: 'rgba(255,255,255,.06)', border: '1px solid rgba(99,116,168,.3)', color: '#e2e8f0', borderRadius: 8, padding: '6px 10px', cursor: 'pointer', fontSize: 12 }}
        >
          Закрыть
        </button>
      </div>

      {lab.highlightPart && (
        <div style={{ fontSize: 11, color: '#22d3ee', marginTop: 4 }}>Сейчас посмотрите на: {lab.highlightPart}</div>
      )}

      {trajectory && (
        <svg viewBox="0 0 340 150" style={{ width: '100%', height: 120, marginTop: 6, background: 'rgba(255,255,255,.03)', borderRadius: 8 }}>
          <line x1="0" y1="134" x2="340" y2="134" stroke="rgba(148,163,184,.5)" strokeWidth="1" />
          <path d={trajectory} fill="none" stroke="#22d3ee" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      )}

      <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>
        {numericEntries.map(([key, value]) => {
          const max = Math.max(10, Math.abs(value) * 2.5);
          const min = value < 0 ? -max : 0;
          return (
            <label key={key} style={{ display: 'grid', gridTemplateColumns: '118px 1fr 52px', alignItems: 'center', gap: 8, fontSize: 11, color: '#94a3b8' }}>
              <span>{paramLabel(key)}</span>
              <input
                type="range"
                min={min}
                max={max}
                step={Math.max(0.01, max / 200)}
                value={value}
                onChange={(e) =>
                  setLab((prev) => (prev ? { ...prev, params: { ...prev.params, [key]: Number(e.target.value) } } : prev))
                }
                style={{ width: '100%', accentColor: '#22d3ee' }}
              />
              <span style={{ textAlign: 'right', color: '#e2e8f0' }}>{Number(value).toFixed(1)}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
}
