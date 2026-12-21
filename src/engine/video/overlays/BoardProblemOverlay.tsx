import katex from 'katex';
import type { BoardProblem } from '../videoSchema';

function texHtml(tex: string): string {
  try { return katex.renderToString(tex, { throwOnError: false, displayMode: false }); }
  catch { return tex; }
}

export function BoardProblemOverlay({ problem, localProgress }: { problem: BoardProblem; localProgress: number }) {
  const revealed = Math.max(1, Math.min(problem.steps.length, Math.ceil(localProgress * problem.steps.length * 1.15)));
  return (
    <div style={{
      position: 'absolute', left: 16, top: 122, bottom: 184, width: 'min(480px, 92vw)',
      overflowY: 'auto', background: 'rgba(6, 13, 28, 0.88)',
      border: '1px solid rgba(56, 189, 248, 0.32)', backdropFilter: 'blur(12px)',
      borderRadius: 16, padding: 16, boxShadow: '0 14px 40px rgba(0,0,0,0.55)',
    }}>
      <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.09em', color: '#7dd3fc', fontWeight: 700 }}>
        Разбор типовой задачи у доски
      </div>
      <div style={{ fontSize: 16, fontWeight: 800, color: '#f8fafc', marginTop: 4 }}>{problem.title}</div>
      <div style={{ fontSize: 12, color: '#cbd5e1', lineHeight: 1.45, marginTop: 6, paddingBottom: 10, borderBottom: '1px solid rgba(148,163,184,0.2)' }}>
        {problem.condition}
      </div>
      <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
        {problem.steps.slice(0, revealed).map((st, idx) => {
          const border = st.highlight === 'warn' ? 'rgba(251,191,36,0.5)' : st.highlight === 'key' ? 'rgba(52,211,153,0.45)' : 'rgba(148,163,184,0.22)';
          const labelCol = st.highlight === 'warn' ? '#fbbf24' : st.highlight === 'key' ? '#34d399' : '#7dd3fc';
          return (
            <div key={idx} style={{ padding: '8px 10px', borderRadius: 10, border: `1px solid ${border}`, background: 'rgba(15, 23, 42, 0.72)' }}>
              <div style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', color: labelCol }}>{st.label}</div>
              <div style={{ fontSize: 12, color: '#e2e8f0', lineHeight: 1.42, marginTop: 2 }}>{st.text}</div>
              {st.tex && <div style={{ marginTop: 5, fontSize: 14, color: '#e0f2fe', overflowX: 'auto' }} dangerouslySetInnerHTML={{ __html: texHtml(st.tex) }} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}
