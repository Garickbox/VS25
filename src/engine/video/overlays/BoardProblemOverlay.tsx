import { useEffect, useState } from 'react';
import katex from 'katex';
import type { BoardProblem } from '../videoSchema';

function texHtml(tex: string): string {
  try {
    return katex.renderToString(tex, { throwOnError: false, displayMode: false });
  } catch {
    return tex;
  }
}

const STEP_STYLES: Record<string, { border: string; label: string; bg: string }> = {
  given: { border: 'rgba(56,189,248,0.58)', label: '#38bdf8', bg: 'rgba(8, 25, 48, 0.92)' },
  si: { border: 'rgba(129,140,248,0.62)', label: '#a5b4fc', bg: 'rgba(20, 22, 54, 0.92)' },
  hint: { border: 'rgba(251,191,36,0.68)', label: '#fbbf24', bg: 'rgba(42, 28, 8, 0.92)' },
  key: { border: 'rgba(52,211,153,0.68)', label: '#34d399', bg: 'rgba(8, 36, 28, 0.92)' },
  warn: { border: 'rgba(248,113,113,0.65)', label: '#f87171', bg: 'rgba(44, 14, 18, 0.92)' },
  normal: { border: 'rgba(148,163,184,0.28)', label: '#7dd3fc', bg: 'rgba(15, 23, 42, 0.80)' },
};

export function BoardProblemOverlay({ problem, localProgress }: { problem: BoardProblem; localProgress: number }) {
  const [manualStep, setManualStep] = useState<number | null>(null);

  useEffect(() => {
    setManualStep(null);
  }, [problem.id]);

  // Calm pacing synced with narration: step 1 immediately visible, rest revealed evenly across spoken duration
  const p = Math.max(0, Math.min(0.999, localProgress));
  const autoRevealed = Math.max(1, Math.min(problem.steps.length, Math.floor(p * problem.steps.length) + 1));
  const revealed = manualStep ?? autoRevealed;

  return (
    <div
      style={{
        position: 'absolute',
        left: 16,
        top: 106,
        bottom: 186,
        width: 'min(485px, 93vw)',
        overflowY: 'auto',
        background: 'rgba(6, 13, 28, 0.94)',
        border: '1px solid rgba(56, 189, 248, 0.42)',
        borderRadius: 16,
        padding: 15,
        boxShadow: '0 14px 40px rgba(0,0,0,0.6)',
        zIndex: 19,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.09em', color: '#7dd3fc', fontWeight: 800 }}>
          Разбор задачи у доски
        </div>
        <div style={{ fontSize: 10, color: '#cbd5e1', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
          Шаг {revealed} / {problem.steps.length} {manualStep !== null ? '· вручную' : '· авто'}
        </div>
      </div>

      <div style={{ fontSize: 15, fontWeight: 800, color: '#f8fafc', marginTop: 4 }}>{problem.title}</div>
      <div style={{ fontSize: 12, color: '#e2e8f0', lineHeight: 1.46, marginTop: 6, paddingBottom: 10, borderBottom: '1px solid rgba(148,163,184,0.22)' }}>
        {problem.condition}
      </div>

      <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
        {problem.steps.slice(0, revealed).map((st, idx) => {
          const isCurrent = idx === revealed - 1;
          const sty = STEP_STYLES[st.highlight ?? 'normal'] ?? STEP_STYLES.normal;
          return (
            <div
              key={idx}
              style={{
                padding: '9px 11px',
                borderRadius: 10,
                border: `1px solid ${isCurrent ? sty.border : 'rgba(148,163,184,0.22)'}`,
                background: isCurrent ? sty.bg : 'rgba(15, 23, 42, 0.72)',
              }}
            >
              <div style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: sty.label }}>
                {st.label}
              </div>
              <div style={{ fontSize: 12, color: '#f1f5f9', lineHeight: 1.45, marginTop: 2 }}>{st.text}</div>
              {st.tex && (
                <div
                  style={{ marginTop: 5, fontSize: 14, color: '#e0f2fe', overflowX: 'auto' }}
                  dangerouslySetInnerHTML={{ __html: texHtml(st.tex) }}
                />
              )}
            </div>
          );
        })}
      </div>

      <div style={{ display: 'flex', gap: 6, marginTop: 12, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => setManualStep(Math.max(1, revealed - 1))}
          disabled={revealed <= 1}
          style={stepBtn(revealed <= 1)}
        >
          ← Шаг назад
        </button>
        <button
          type="button"
          onClick={() => setManualStep(Math.min(problem.steps.length, revealed + 1))}
          disabled={revealed >= problem.steps.length}
          style={stepBtn(revealed >= problem.steps.length)}
        >
          Следующий шаг →
        </button>
        {manualStep !== null && (
          <button type="button" onClick={() => setManualStep(null)} style={stepBtn(false)}>
            Авто
          </button>
        )}
      </div>
    </div>
  );
}

const stepBtn = (disabled: boolean): React.CSSProperties => ({
  padding: '6px 10px',
  borderRadius: 8,
  border: '1px solid rgba(148,163,184,0.32)',
  background: disabled ? 'rgba(15,23,42,0.45)' : 'rgba(30,41,59,0.9)',
  color: disabled ? '#64748b' : '#e2e8f0',
  fontSize: 11,
  fontWeight: 700,
  cursor: disabled ? 'default' : 'pointer',
});
