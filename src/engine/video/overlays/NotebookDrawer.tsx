import { useState } from 'react';
import katex from 'katex';
import type { NotebookCue } from '../videoSchema';
import { formatTimeMs } from '../videoClock';

interface Props {
  lessonId: string;
  entries: Array<{ cue: NotebookCue; timeMs: number }>;
  onJump: (timeMs: number) => void;
  onClose: () => void;
}

function texHtml(tex: string): string {
  try { return katex.renderToString(tex, { throwOnError: false, displayMode: false }); }
  catch { return tex; }
}

export function NotebookDrawer({ lessonId, entries, onJump, onClose }: Props) {
  const noteKey = `vs25.notebook.${lessonId}`;
  const [notes, setNotes] = useState<string>(() => {
    try { return localStorage.getItem(noteKey) ?? ''; } catch { return ''; }
  });

  function saveNotes(v: string) {
    setNotes(v);
    try { localStorage.setItem(noteKey, v); } catch { /* ignore */ }
  }

  return (
    <div style={{
      position: 'absolute', top: 0, right: 0, bottom: 0, width: 'min(360px, 94vw)', zIndex: 40,
      background: 'rgba(6, 11, 24, 0.96)', borderLeft: '1px solid rgba(56,189,248,0.28)',
      display: 'flex', flexDirection: 'column', backdropFilter: 'blur(12px)',
    }}>
      <div style={{ padding: '14px 16px', borderBottom: '1px solid rgba(148,163,184,0.2)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 800, color: '#f8fafc' }}>Конспект ученика</div>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>Открыто записей: {entries.length} · нажмите на время для перехода</div>
        </div>
        <button onClick={onClose} style={{ padding: '6px 10px', borderRadius: 8, background: 'transparent', border: '1px solid rgba(148,163,184,0.35)', color: '#e2e8f0', cursor: 'pointer', fontSize: 12 }}>✕</button>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: 14, display: 'grid', gap: 10, alignContent: 'start' }}>
        {entries.length === 0 && (
          <div style={{ fontSize: 12, color: '#94a3b8' }}>По мере просмотра здесь автоматически появятся ключевые определения и формулы.</div>
        )}
        {entries.map((it) => (
          <div key={it.cue.id} style={{ padding: 12, borderRadius: 12, background: 'rgba(30, 41, 59, 0.65)', border: '1px solid rgba(56,189,248,0.22)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#e0f2fe' }}>{it.cue.heading}</div>
              <button onClick={() => onJump(it.timeMs)} style={{ fontSize: 11, fontWeight: 700, color: '#38bdf8', background: 'rgba(56,189,248,0.12)', border: '1px solid rgba(56,189,248,0.3)', borderRadius: 6, padding: '2px 7px', cursor: 'pointer' }}>
                {formatTimeMs(it.timeMs)}
              </button>
            </div>
            <div style={{ fontSize: 12, color: '#cbd5e1', lineHeight: 1.45, marginTop: 6 }}>{it.cue.body}</div>
            {it.cue.tex && <div style={{ marginTop: 6, fontSize: 14, color: '#7dd3fc', overflowX: 'auto' }} dangerouslySetInnerHTML={{ __html: texHtml(it.cue.tex) }} />}
          </div>
        ))}
      </div>

      <div style={{ padding: 14, borderTop: '1px solid rgba(148,163,184,0.2)' }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', marginBottom: 6 }}>Мои заметки в тетрадь</div>
        <textarea
          value={notes}
          onChange={(e) => saveNotes(e.target.value)}
          placeholder="Выводы, вопросы учителю, свои примеры…"
          style={{ width: '100%', minHeight: 82, borderRadius: 10, padding: 10, background: '#0f172a', border: '1px solid rgba(148,163,184,0.3)', color: '#f8fafc', fontSize: 12, resize: 'vertical', boxSizing: 'border-box' }}
        />
      </div>
    </div>
  );
}
