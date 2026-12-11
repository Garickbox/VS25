import { useState } from 'react';
import { generateLesson, saveGenerated, type GenerateParams } from '../services/lessonGenerator';
import { loadSettings, hasKey } from '../services/settings';

export function GenerateScreen({ onBack, onGenerated }: { onBack: () => void; onGenerated: () => void }) {
  const [form, setForm] = useState<GenerateParams>({ subject: 'physics', grade: 10, topic: '', difficulty: 'medium' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  async function run() {
    setError(''); setOk('');
    const s = loadSettings();
    if (!hasKey(s)) { setError('Сначала настрой LLM: Настройки LLM.'); return; }
    if (!form.topic.trim()) { setError('Введи тему.'); return; }
    setBusy(true);
    try {
      const lesson = await generateLesson(form, s);
      saveGenerated(lesson);
      setOk(`Готово: «${lesson.title}», ${lesson.slides.length} слайдов`);
      onGenerated();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  return (
    <div style={{ minHeight: '100vh', background: '#050818', color: '#e2e8f0', padding: 24 }}>
      <div style={{ maxWidth: 520, margin: '0 auto' }}>
        <button onClick={onBack} style={btnGhost}>← Назад</button>
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: '14px 0' }}>Сгенерировать урок</h1>

        <label style={lbl}>Предмет</label>
        <select value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value as GenerateParams['subject'] })} style={inp}>
          <option value="physics">Физика</option>
          <option value="informatics">Информатика</option>
          <option value="probability">Вероятность и статистика</option>
          <option value="finance">Финграмотность</option>
          <option value="extra">Доп. курс</option>
        </select>

        <label style={lbl}>Класс</label>
        <input type="number" min={7} max={11} value={form.grade} onChange={(e) => setForm({ ...form, grade: Number(e.target.value) })} style={inp} />

        <label style={lbl}>Тема</label>
        <input value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} style={inp} placeholder="Например: законы Ньютона" />

        <label style={lbl}>Сложность</label>
        <select value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value as GenerateParams['difficulty'] })} style={inp}>
          <option value="easy">Базовая</option>
          <option value="medium">Средняя</option>
          <option value="hard">Продвинутая</option>
        </select>

        <button onClick={() => void run()} disabled={busy} style={{ ...btnPrimary, opacity: busy ? 0.6 : 1 }}>
          {busy ? 'Генерируем...' : 'Сгенерировать'}
        </button>
        {error && <div style={{ marginTop: 12, fontSize: 12, color: '#f87171', whiteSpace: 'pre-wrap' }}>{error}</div>}
        {ok && <div style={{ marginTop: 12, fontSize: 12, color: '#34d399' }}>{ok}</div>}
      </div>
    </div>
  );
}

const inp: React.CSSProperties = { width: '100%', padding: 11, marginBottom: 10, borderRadius: 10, background: 'rgba(255,255,255,.05)', border: '1px solid rgba(99,116,168,.3)', color: '#fff', fontSize: 14, boxSizing: 'border-box' };
const lbl: React.CSSProperties = { fontSize: 12, color: '#94a3b8', display: 'block', marginBottom: 4 };
const btnPrimary: React.CSSProperties = { width: '100%', padding: 13, borderRadius: 10, background: 'linear-gradient(135deg,#22d3ee,#a78bfa)', border: 'none', color: '#04101e', fontWeight: 800, cursor: 'pointer' };
const btnGhost: React.CSSProperties = { padding: '8px 14px', borderRadius: 10, background: 'transparent', border: '1px solid rgba(99,116,168,.3)', color: '#e2e8f0', cursor: 'pointer' };
