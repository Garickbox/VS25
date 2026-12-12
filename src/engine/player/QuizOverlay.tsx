import { useState } from 'react';
import type { Action } from '../core/schema';
import { playSound } from '../core/executor';

type WaitAction = Extract<Action, { type: 'wait_user' }>;

interface QuizOverlayProps {
  action: WaitAction;
  onContinue: () => void;
}

export function QuizOverlay({ action, onContinue }: QuizOverlayProps) {
  const [wrongCount, setWrongCount] = useState(0);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [status, setStatus] = useState<'idle' | 'hint' | 'solved' | 'revealed'>('idle');

  const quiz = action.quiz;

  const handlePick = (idx: number, correct: boolean) => {
    if (status === 'solved' || status === 'revealed') return;
    setSelectedIdx(idx);
    if (correct) {
      playSound('ding');
      setStatus('solved');
      return;
    }
    playSound('buzz');
    const nextWrong = wrongCount + 1;
    setWrongCount(nextWrong);
    setStatus(nextWrong >= 2 ? 'revealed' : 'hint');
  };

  if (!quiz) {
    return (
      <div
        data-control
        onClick={(e) => e.stopPropagation()}
        style={backdropStyle}
      >
        <div style={cardStyle}>
          <div style={titleStyle}>{action.prompt ?? 'Пауза для размышления'}</div>
          <button type="button" onClick={onContinue} style={primaryBtn}>
            Продолжить ▶
          </button>
        </div>
      </div>
    );
  }

  const finished = status === 'solved' || status === 'revealed';

  return (
    <div
      data-control
      onClick={(e) => e.stopPropagation()}
      style={backdropStyle}
    >
      <div style={cardStyle}>
        {action.prompt && (
          <div style={{ fontSize: 12, color: '#38bdf8', fontWeight: 700, marginBottom: 4 }}>
            {action.prompt}
          </div>
        )}
        <div style={titleStyle}>{quiz.question}</div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
          {quiz.options.map((opt, idx) => {
            const isPicked = selectedIdx === idx;
            const showCorrect = finished && opt.correct;
            const showWrong = isPicked && !opt.correct;

            let bg = 'rgba(30, 41, 59, 0.9)';
            let border = '1px solid rgba(100, 116, 139, 0.45)';
            let color = '#e2e8f0';

            if (showCorrect) {
              bg = 'rgba(16, 185, 129, 0.24)';
              border = '1px solid #10b981';
              color = '#6ee7b7';
            } else if (showWrong) {
              bg = 'rgba(239, 68, 68, 0.22)';
              border = '1px solid #ef4444';
              color = '#fca5a5';
            }

            return (
              <button
                key={idx}
                type="button"
                disabled={finished}
                onClick={() => handlePick(idx, opt.correct)}
                style={{
                  textAlign: 'left',
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: bg,
                  border,
                  color,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: finished ? 'default' : 'pointer',
                }}
              >
                {opt.text}
              </button>
            );
          })}
        </div>

        {status === 'hint' && (
          <div style={hintBoxStyle}>
            <strong>Подсказка:</strong>{' '}
            {quiz.hint ?? 'Подумай ещё раз и обрати внимание на ключевой закон.'}
          </div>
        )}

        {finished && (
          <div style={explainBoxStyle}>
            <div style={{ fontWeight: 700, marginBottom: 4, color: status === 'solved' ? '#6ee7b7' : '#fde047' }}>
              {status === 'solved' ? 'Верно!' : 'Правильный ответ выделен зелёным'}
            </div>
            {quiz.explanation && <div style={{ color: '#cbd5e1' }}>{quiz.explanation}</div>}
            <button type="button" onClick={onContinue} style={{ ...primaryBtn, marginTop: 12 }}>
              Дальше ▶
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

const backdropStyle: React.CSSProperties = {
  position: 'absolute',
  inset: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 16,
  background: 'rgba(4, 7, 22, 0.78)',
  zIndex: 15,
};

const cardStyle: React.CSSProperties = {
  width: '100%',
  maxWidth: 420,
  background: '#0f172a',
  border: '1px solid rgba(56, 189, 248, 0.4)',
  borderRadius: 16,
  padding: 16,
  color: '#e2e8f0',
  boxShadow: '0 16px 40px rgba(0,0,0,0.6)',
};

const titleStyle: React.CSSProperties = {
  fontSize: 15,
  fontWeight: 800,
  lineHeight: 1.35,
};

const hintBoxStyle: React.CSSProperties = {
  marginTop: 12,
  padding: '8px 10px',
  borderRadius: 8,
  background: 'rgba(245, 158, 11, 0.16)',
  border: '1px solid rgba(245, 158, 11, 0.45)',
  color: '#fde68a',
  fontSize: 12,
  lineHeight: 1.4,
};

const explainBoxStyle: React.CSSProperties = {
  marginTop: 12,
  padding: '10px 12px',
  borderRadius: 10,
  background: 'rgba(15, 23, 42, 0.95)',
  border: '1px solid rgba(148, 163, 184, 0.35)',
  fontSize: 12,
  lineHeight: 1.45,
};

const primaryBtn: React.CSSProperties = {
  width: '100%',
  padding: '10px 14px',
  borderRadius: 10,
  border: 'none',
  background: 'linear-gradient(90deg, #06b6d4, #6366f1)',
  color: '#ffffff',
  fontWeight: 800,
  fontSize: 13,
  cursor: 'pointer',
};
