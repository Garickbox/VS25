import { useState } from 'react';
import { generateLessonMulti, generatePlan, type GenerateParams, type LessonPlan, type GenerateProgress } from '../services/lessonGenerator';
import { loadSettings, hasKey } from '../services/settings';
import { saveGenerated } from '../services/lessonGenerator';

export function GenerateScreen({ onBack, onGenerated }: { onBack: () => void; onGenerated: () => void }) {
  const [form, setForm] = useState<GenerateParams>({ subject: 'physics', grade: 10, topic: '', difficulty: 'medium' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [progress, setProgress] = useState<GenerateProgress | null>(null);
  const [plan, setPlan] = useState<LessonPlan | null>(null);

  async function runPlan() {
    setError(''); setOk('');
    const s = loadSettings();
    if (!hasKey(s)) { setError('Сначала настрой LLM.'); return; }
    if (!form.topic.trim()) { setError('Введи тему.'); return; }
    setBusy(true);
    try {
      const p = await generatePlan(form, s);
      setPlan(p);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  async function runGenerate(planOverride?: LessonPlan) {
    setError(''); setOk('');
    const s = loadSettings();
    setBusy(true);
    setProgress({ stage: 'plan', message: 'Старт…', done: 0, total: 1 });
    try {
      const lesson = await generateLessonMulti(form, s, (pg) => setProgress(pg), planOverride ?? plan ?? undefined);
      saveGenerated(lesson);
      setOk(`Готово: «${lesson.title}», ${lesson.slides.length} слайдов`);
      setPlan(null);
      setProgress(null);
      onGenerated();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); setProgress(null); }
    finally { setBusy(false); }
  }

  return (
    <div style={{ minHeight: '100vh', background: '#050818', color: '#e2e8f0', padding: 24 }}>
      <div style={{ maxWidth: 560, margin: '0 auto' }}>
        <button onClick={onBack} style={ghost}>← Назад</button>
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: '14px 0' }}>Сгенерировать урок</h1>

        {!plan && (
          <>
            <label style={lbl}>Предмет</label>
            <select value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value as GenerateParams['subject'] })} style={inp}>
              <option value="physics">Физика</option><option value="informatics">Информатика</option><option value="probability">Вероятность</option><option value="finance">Финграмотность</option><option value="extra">Доп. курс</option>
            </select>
            <label style={lbl}>Класс</label>
            <input type="number" min={7} max={11} value={form.grade} onChange={(e) => setForm({ ...form, grade: Number(e.target.value) })} style={inp} />
            <label style={lbl}>Тема</label>
            <input value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} style={inp} placeholder="Например: законы Ньютона" />
            <label style={lbl}>Сложность</label>
            <select value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value as GenerateParams['difficulty'] })} style={inp}>
              <option value="easy">Базовая</option><option value="medium">Средняя</option><option value="hard">Продвинутая</option>
            </select>
            <button onClick={() => void runPlan()} disabled={busy} style={{ ...primary, opacity: busy ? 0.6 : 1 }}>{busy ? 'Планируем…' : '1. Составить план'}</button>
          </>
        )}

        {plan && (
          <div style={{ marginTop: 12 }}>
            <h2 style={{ fontSize: 18, fontWeight: 800 }}>{plan.title}</h2>
            <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 10 }}>~{plan.totalMin} мин · {plan.slides.length} слайдов</div>
            <div style={{ display: 'grid', gap: 6, marginBottom: 12 }}>
              {plan.slides.map((sl, i) => (
                <div key={i} style={{ padding: '8px 10px', borderRadius: 8, background: 'rgba(255,255,255,.04)', border: '1px solid rgba(99,116,168,.25)', fontSize: 12 }}>
                  <span style={{ color: '#22d3ee', fontWeight: 700 }}>{i + 1}. </span>
                  <span style={{ fontWeight: 700 }}>{sl.title}</span>
                  <span style={{ color: '#64748b', marginLeft: 6 }}>({sl.template}, {sl.durationMin} мин)</span>
                  <div style={{ color: '#94a3b8', marginTop: 2 }}>{sl.thesis}</div>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => setPlan(null)} style={ghost}>← Изменить параметры</button>
              <button onClick={() => void runGenerate()} disabled={busy} style={{ ...primary, opacity: busy ? 0.6 : 1 }}>{busy ? 'Генерируем…' : '2. Сгенерировать слайды'}</button>
            </div>
            {progress && (
              <div style={{ marginTop: 12, fontSize: 12, color: '#a5f3fc' }}>
                {progress.message} ({progress.done}/{progress.total})
              </div>
            )}
          </div>
        )}

        {error && <div style={{ marginTop: 12, fontSize: 12, color: '#f87171', whiteSpace: 'pre-wrap' }}>{error}</div>}
        {ok && <div style={{ marginTop: 12, fontSize: 12, color: '#34d399' }}>{ok}</div>}
      </div>
    </div>
  );
}
const inp: React.CSSProperties = { width: '100%', padding: 11, marginBottom: 10, borderRadius: 10, background: 'rgba(255,255,255,.05)', border: '1px solid rgba(99,116,168,.3)', color: '#fff', fontSize: 14, boxSizing: 'border-box' };
const lbl: React.CSSProperties = { fontSize: 12, color: '#94a3b8', display: 'block', marginBottom: 4 };
const primary: React.CSSProperties = { width: '100%', padding: 13, borderRadius: 10, background: 'linear-gradient(135deg,#22d3ee,#a78bfa)', border: 'none', color: '#04101e', fontWeight: 800, cursor: 'pointer' };
const ghost: React.CSSProperties = { padding: '8px 14px', borderRadius: 10, background: 'transparent', border: '1px solid rgba(99,116,168,.3)', color: '#e2e8f0', cursor: 'pointer' };
