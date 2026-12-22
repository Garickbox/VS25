import katex from 'katex';
import { PenLine, Play } from 'lucide-react';
import type { NotebookCue } from '../videoSchema';

function texHtml(tex: string): string {
  try {
    return katex.renderToString(tex, { throwOnError: false, displayMode: true });
  } catch {
    return tex;
  }
}

export function NotebookPauseOverlay({
  note,
  noteIndex,
  totalNotes,
  onContinue,
}: {
  note: NotebookCue;
  noteIndex: number;
  totalNotes: number;
  onContinue: () => void;
}) {
  const lines = note.body
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  return (
    <div
      onClick={onContinue}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onContinue();
      }}
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 40,
        background: 'rgba(3, 8, 22, 0.72)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 18,
        cursor: 'pointer',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: 580,
          width: '100%',
          maxHeight: '86vh',
          overflowY: 'auto',
          background: '#0d1526',
          border: '2px solid rgba(251, 191, 36, 0.7)',
          borderLeft: '8px solid #fbbf24',
          borderRadius: 16,
          padding: 22,
          boxShadow: '0 24px 64px rgba(0,0,0,0.72)',
          cursor: 'default',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#fbbf24', fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.09em' }}>
            <PenLine size={16} /> Стоп-кадр · запиши в тетрадь
          </div>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8' }}>
            Конспект {noteIndex} / {totalNotes}
          </div>
        </div>

        <h2 style={{ fontSize: 19, fontWeight: 800, color: '#fff', marginTop: 8, lineHeight: 1.3 }}>
          {note.heading}
        </h2>

        {note.tex && (
          <div
            style={{
              marginTop: 12,
              padding: '10px 14px',
              borderRadius: 12,
              background: '#07111f',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              color: '#e0f2fe',
              fontSize: 18,
              overflowX: 'auto',
            }}
            dangerouslySetInnerHTML={{ __html: texHtml(note.tex) }}
          />
        )}

        <div
          style={{
            marginTop: 12,
            padding: '12px 14px',
            borderRadius: 12,
            background: 'rgba(15, 29, 54, 0.8)',
            border: '1px dashed rgba(251, 191, 36, 0.35)',
            display: 'grid',
            gap: 8,
          }}
        >
          {lines.map((line, i) => (
            <div key={i} style={{ fontSize: 14, color: '#f1f5f9', lineHeight: 1.48 }}>
              {line}
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={onContinue}
          style={{
            width: '100%',
            marginTop: 16,
            height: 46,
            borderRadius: 12,
            border: 'none',
            background: 'linear-gradient(135deg, #fbbf24, #f59e0b)',
            color: '#0f172a',
            fontSize: 14,
            fontWeight: 900,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            cursor: 'pointer',
          }}
        >
          <Play size={16} fill="#0f172a" /> Записал(а) в тетрадь — дальше
        </button>
        <div style={{ textAlign: 'center', fontSize: 11, color: '#94a3b8', marginTop: 8 }}>
          Также можно нажать на любой тёмный участок экрана или кнопку Play внизу
        </div>
      </div>
    </div>
  );
}
