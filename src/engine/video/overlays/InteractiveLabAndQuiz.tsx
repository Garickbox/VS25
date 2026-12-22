import { useState } from 'react';
import type { VideoQuiz } from '../videoSchema';

export function QuizPauseOverlay({ quiz, onAnswer }: { quiz: VideoQuiz; onAnswer: (correct: boolean) => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const done = picked !== null;
  const correct = picked === quiz.correctIndex;

  return (
    <div style={backdrop}>
      <div style={card}>
        <div style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', color: '#fbbf24', letterSpacing: '0.09em' }}>Пауза · проверка понимания</div>
        <h2 style={{ fontSize: 17, fontWeight: 800, color: '#fff', marginTop: 6, lineHeight: 1.38 }}>{quiz.question}</h2>
        <div style={{ display: 'grid', gap: 8, marginTop: 14 }}>
          {quiz.options.map((opt, idx) => {
            const isRight = idx === quiz.correctIndex;
            const isPicked = idx === picked;
            const border = done ? (isRight ? '#34d399' : isPicked ? '#f87171' : 'rgba(148,163,184,0.22)') : 'rgba(148,163,184,0.32)';
            const bg = done && isRight ? 'rgba(16,185,129,0.16)' : done && isPicked ? 'rgba(239,68,68,0.16)' : 'rgba(15,23,42,0.72)';
            return (
              <button key={idx} disabled={done} onClick={() => setPicked(idx)} style={{ textAlign: 'left', padding: '10px 14px', borderRadius: 10, border: `1px solid ${border}`, background: bg, color: '#f1f5f9', cursor: done ? 'default' : 'pointer', fontSize: 13 }}>
                {opt}
              </button>
            );
          })}
        </div>
        {done && (
          <div style={{ marginTop: 12, padding: 12, borderRadius: 10, background: correct ? 'rgba(16,185,129,0.12)' : 'rgba(248,113,113,0.12)', fontSize: 12, color: '#e2e8f0', lineHeight: 1.48 }}>
            <strong>{correct ? 'Верно! ' : 'Не совсем так. '}</strong>
            {!correct && quiz.wrongHints?.[picked!] ? `${quiz.wrongHints[picked!]} ` : ''}
            {quiz.explanation}
          </div>
        )}
        {done && <button onClick={() => onAnswer(correct)} style={primaryBtn}>Дальше по фильму →</button>}
      </div>
    </div>
  );
}

const backdrop: React.CSSProperties = { position: 'absolute', inset: 0, zIndex: 35, background: 'rgba(2, 6, 18, 0.78)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 };
const card: React.CSSProperties = { maxWidth: 560, width: '100%', maxHeight: '90vh', overflowY: 'auto', background: '#0b1224', border: '1px solid rgba(56,189,248,0.35)', borderRadius: 16, padding: 20, boxShadow: '0 20px 60px rgba(0,0,0,0.6)' };
const primaryBtn: React.CSSProperties = { width: '100%', marginTop: 14, padding: 12, borderRadius: 10, background: 'linear-gradient(135deg,#22d3ee,#a78bfa)', border: 'none', color: '#04101e', fontWeight: 800, fontSize: 13, cursor: 'pointer' };
