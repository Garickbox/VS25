import { useState } from 'react';
import type { VideoQuiz } from '../videoSchema';

export function CollisionLabOverlay({ onContinue }: { onContinue: () => void }) {
  const [m1, setM1] = useState(2);
  const [v1, setV1] = useState(6);
  const [m2, setM2] = useState(4);
  const [v2, setV2] = useState(0);
  const [elastic, setElastic] = useState(false);

  const pBefore = m1 * v1 + m2 * v2;
  const eBefore = 0.5 * m1 * v1 * v1 + 0.5 * m2 * v2 * v2;
  let u1 = 0; let u2 = 0;
  if (elastic) {
    u1 = ((m1 - m2) * v1 + 2 * m2 * v2) / (m1 + m2);
    u2 = ((m2 - m1) * v2 + 2 * m1 * v1) / (m1 + m2);
  } else {
    u1 = pBefore / (m1 + m2);
    u2 = u1;
  }
  const pAfter = m1 * u1 + m2 * u2;
  const eAfter = 0.5 * m1 * u1 * u1 + 0.5 * m2 * u2 * u2;
  const lostPct = eBefore > 0 ? Math.max(0, Math.round(((eBefore - eAfter) / eBefore) * 100)) : 0;

  return (
    <div style={backdrop}>
      <div style={card}>
        <div style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', color: '#38bdf8', letterSpacing: '0.09em' }}>Интерактивная лаборатория · закон сохранения импульса</div>
        <h2 style={{ fontSize: 18, fontWeight: 800, color: '#fff', marginTop: 4 }}>Столкновение двух тележек</h2>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 14 }}>
          <Slider label={`m₁ = ${m1} кг`} min={1} max={10} step={0.5} value={m1} onChange={setM1} />
          <Slider label={`v₁ = ${v1} м/с`} min={-10} max={12} step={1} value={v1} onChange={setV1} />
          <Slider label={`m₂ = ${m2} кг`} min={1} max={10} step={0.5} value={m2} onChange={setM2} />
          <Slider label={`v₂ = ${v2} м/с`} min={-10} max={12} step={1} value={v2} onChange={setV2} />
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button onClick={() => setElastic(false)} style={modeBtn(!elastic)}>Неупругий удар (слипаются)</button>
          <button onClick={() => setElastic(true)} style={modeBtn(elastic)}>Упругий удар (отскакивают)</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginTop: 14 }}>
          <Stat title="Импульс ДО / ПОСЛЕ" value={`${pBefore.toFixed(1)} → ${pAfter.toFixed(1)}`} unit="кг·м/с" color="#38bdf8" />
          <Stat title="Скорости ПОСЛЕ" value={`${u1.toFixed(1)} / ${u2.toFixed(1)}`} unit="м/с" color="#34d399" />
          <Stat title="Потеря кинет. энергии" value={`${lostPct}%`} unit={elastic ? 'сохранилась' : 'ушла в тепло'} color="#fbbf24" />
        </div>
        <button onClick={onContinue} style={primaryBtn}>Продолжить просмотр →</button>
      </div>
    </div>
  );
}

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

function Slider({ label, min, max, step, value, onChange }: { label: string; min: number; max: number; step: number; value: number; onChange: (n: number) => void }) {
  return (
    <label style={{ fontSize: 12, color: '#cbd5e1', display: 'block' }}>
      <div style={{ marginBottom: 4 }}>{label}</div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} style={{ width: '100%' }} />
    </label>
  );
}

function Stat({ title, value, unit, color }: { title: string; value: string; unit: string; color: string }) {
  return (
    <div style={{ padding: 10, borderRadius: 10, background: 'rgba(15,23,42,0.8)', border: '1px solid rgba(148,163,184,0.2)' }}>
      <div style={{ fontSize: 10, color: '#94a3b8' }}>{title}</div>
      <div style={{ fontSize: 15, fontWeight: 800, color, marginTop: 3 }}>{value}</div>
      <div style={{ fontSize: 10, color: '#cbd5e1' }}>{unit}</div>
    </div>
  );
}

const backdrop: React.CSSProperties = { position: 'absolute', inset: 0, zIndex: 35, background: 'rgba(2, 6, 18, 0.78)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 };
const card: React.CSSProperties = { maxWidth: 560, width: '100%', maxHeight: '90vh', overflowY: 'auto', background: '#0b1224', border: '1px solid rgba(56,189,248,0.35)', borderRadius: 16, padding: 20, boxShadow: '0 20px 60px rgba(0,0,0,0.6)' };
const modeBtn = (active: boolean): React.CSSProperties => ({ flex: 1, padding: '8px 10px', borderRadius: 8, cursor: 'pointer', fontSize: 12, fontWeight: 700, border: `1px solid ${active ? '#38bdf8' : 'rgba(148,163,184,0.3)'}`, background: active ? 'rgba(56,189,248,0.18)' : 'transparent', color: active ? '#e0f2fe' : '#94a3b8' });
const primaryBtn: React.CSSProperties = { width: '100%', marginTop: 14, padding: 12, borderRadius: 10, background: 'linear-gradient(135deg,#22d3ee,#a78bfa)', border: 'none', color: '#04101e', fontWeight: 800, fontSize: 13, cursor: 'pointer' };
