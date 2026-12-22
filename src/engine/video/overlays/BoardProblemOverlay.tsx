import katex from 'katex';
import type { BoardProblem } from '../videoSchema';

function texHtml(tex: string): string {
  try { return katex.renderToString(tex, { throwOnError: false, displayMode: false }); }
  catch { return tex; }
}

export function BoardProblemOverlay({ problem, localProgress }: { problem: BoardProblem; localProgress: number }) {
  // Calm pacing: step 1 immediately visible, subsequent steps appear evenly across the full spoken duration
  const p = Math.max(0, Math.min(0.999, localProgress));
  const revealed = Math.max(1, Math.min(problem.steps.length, Math.floor(p * problem.steps.length) + 1));

  return (
    <div style={{
      position: 'absolute', left: 16, top: 108, bottom: 186, width: 'min(470px, 92vw)',
      overflowY: 'auto', background: 'rgba(6, 13, 28, 0.93)',
      border: '1px solid rgba(56, 189, 248, 0.35)',
      borderRadius: 16, padding: 16, boxShadow: '0 14px 40px rgba(0,0,0,0.55)',
      zIndex: 19,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.09em', color: '#7dd3fc', fontWeight: 700 }}>
          Разбор задачи у доски
        </div>
        <div style={{ fontSize: 10, color: '#94a3b8', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
          Шаг {revealed} / {problem.steps.length}
        </div>
      </div>
      <div style={{ fontSize: 15, fontWeight: 800, color: '#f8fafc', marginTop: 4 }}>{problem.title}</div>
      <div style={{ fontSize: 12, color: '#cbd5e1', lineHeight: 1.45, marginTop: 6, paddingBottom: 10, borderBottom: '1px solid rgba(148,163,184,0.2)' }}>
        {problem.condition}
      </div>
      <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
        {problem.steps.slice(0, revealed).map((st, idx) => {
          const isCurrent = idx === revealed - 1;
          const border = st.highlight === 'warn'
            ? 'rgba(251,191,36,0.55)'
            : st.highlight === 'key'
              ? 'rgba(52,211,153,0.52)'
              : isCurrent
                ? 'rgba(56,189,248,0.48)'
                : 'rgba(148,163,184,0.22)';
          const labelCol = st.highlight === 'warn' ? '#fbbf24' : st.highlight === 'key' ? '#34d399' : '#7dd3fc';
          return (
            <div key={idx} style={{
              padding: '8px 10px',
              borderRadius: 10,
              border: `1px solid ${border}`,
              background: isCurrent ? 'rgba(15, 29, 54, 0.92)' : 'rgba(15, 23, 42, 0.72)',
            }}>
              <div style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', color: labelCol }}>{st.label}</div>
              <div style={{ fontSize: 12, color: '#e2e8f0', lineHeight: 1.44, marginTop: 2 }}>{st.text}</div>
              {st.tex && <div style={{ marginTop: 5, fontSize: 14, color: '#e0f2fe', overflowX: 'auto' }} dangerouslySetInnerHTML={{ __html: texHtml(st.tex) }} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}
