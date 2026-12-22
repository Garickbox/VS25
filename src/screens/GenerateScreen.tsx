import { useState } from 'react';
import { hasKey, loadSettings } from '../services/settings';
import {
  generatePlan, generateLessonMulti, generateVideoLesson, saveGenerated,
  type GenerateParams, type GenerateProgress, type LessonPlan,
} from '../services/lessonGenerator';
import { fetchInfourokMaterial, parseInfourokText } from '../services/infourokImporter';
import { exportLessonToVs25, saveExternalLesson } from '../services/folderPackService';

export function GenerateScreen({ onBack, onGenerated }: { onBack: () => void; onGenerated: () => void }) {
  const [form, setForm] = useState<GenerateParams>({
    subject: 'physics', grade: 10, topic: '', difficulty: 'medium', dialogueMode: true, sourceMaterial: '',
  });
  const [infourokOpen, setInfourokOpen] = useState(false);
  const [infourokUrl, setInfourokUrl] = useState('');
  const [infourokRaw, setInfourokRaw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [progress, setProgress] = useState<GenerateProgress | null>(null);
  const [plan, setPlan] = useState<LessonPlan | null>(null);

  async function importUrl() {
    setError('');
    try {
      const m = await fetchInfourokMaterial(infourokUrl);
      setInfourokRaw(m.rawText);
      setForm((f) => ({ ...f, topic: f.topic || m.title.slice(0, 80), sourceMaterial: m.rawText }));
      setOk(`Загружен материал: «${m.title}»`);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }

  function applyPastedText() {
    if (!infourokRaw.trim()) return;
    const m = parseInfourokText(infourokRaw, infourokUrl || undefined);
    setForm((f) => ({ ...f, topic: f.topic || m.title.slice(0, 80), sourceMaterial: m.rawText }));
    setOk(`Материал прикреплён: ${m.keyPoints.length} тезисов`);
  }

  async function runVideoLesson() {
    if (!form.topic.trim()) { setError('Введите тему урока.'); return; }
    const s = loadSettings();
    if (!hasKey(s)) { setError('Сначала укажите API-ключ в Настройках.'); return; }
    setBusy(true); setError(''); setOk('');
    try {
      const vid = await generateVideoLesson(form, s, (m) => setOk(m));
      saveExternalLesson(vid, `${vid.id}.json`);
      const exp = await exportLessonToVs25(vid).catch(() => 'сохранено локально');
      setOk(`Готов 3D-видеоурок «${vid.title}» (моделей: ${vid.assets?.length ?? 0}, реплик: ${vid.cues.length}) · ${exp}`);
      onGenerated();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  async function runPlan() {
    setError(''); setOk('');
    const s = loadSettings();
    if (!hasKey(s)) { setError('Сначала настройте провайдер ИИ.'); return; }
    if (!form.topic.trim()) { setError('Введите тему урока.'); return; }
    setBusy(true);
    try { setPlan(await generatePlan(form, s)); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  async function runGenerate() {
    setError(''); setOk('');
    const s = loadSettings();
    setBusy(true);
    setProgress({ stage: 'plan', message: 'Старт…', done: 0, total: 1 });
    try {
      const lesson = await generateLessonMulti(form, s, (pg) => setProgress(pg), plan ?? undefined);
      saveGenerated(lesson);
      const exportMsg = await exportLessonToVs25(lesson).catch(() => '');
      setOk(`Готово: «${lesson.title}», ${lesson.slides.length} слайдов.${exportMsg ? ` ${exportMsg}` : ''}`);
      setPlan(null);
      setProgress(null);
      onGenerated();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); setProgress(null); }
    finally { setBusy(false); }
  }

  return (
    <div style={{ minHeight: '100vh', background: '#050818', color: '#e2e8f0', padding: 20, overflowY: 'auto' }}>
      <div style={{ maxWidth: 580, margin: '0 auto', paddingBottom: 40 }}>
        <button onClick={onBack} style={ghost}>← Назад</button>
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: '14px 0 4px' }}>Студия урока (ФГОС · ~30 мин)</h1>
        <p style={{ fontSize: 12, color: '#94a3b8', marginBottom: 14 }}>Живая речь на «вы», типовые задачи, 3D/графики и экспорт в Download/vs25.</p>

        {!plan && (
          <>
            <button onClick={() => setInfourokOpen((v) => !v)} style={{ ...ghost, width: '100%', marginBottom: 10, textAlign: 'left' }}>
              {infourokOpen ? '▾' : '▸'} Импорт опорного материала с Инфоурока (ссылка или текст)
            </button>
            {infourokOpen && (
              <div style={{ padding: 12, borderRadius: 10, background: 'rgba(15,23,42,.8)', border: '1px solid rgba(99,116,168,.3)', marginBottom: 12 }}>
                <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                  <input value={infourokUrl} onChange={(e) => setInfourokUrl(e.target.value)} style={{ ...inp, marginBottom: 0, flex: 1 }} placeholder="https://infourok.ru/..." />
                  <button onClick={() => void importUrl()} style={smallBtn}>Загрузить</button>
                </div>
                <textarea value={infourokRaw} onChange={(e) => setInfourokRaw(e.target.value)} style={{ ...inp, minHeight: 80 }} placeholder="Или вставьте текст конспекта со страницы Инфоурока…" />
                <button onClick={applyPastedText} style={smallBtn}>Прикрепить текст к уроку</button>
              </div>
            )}

            <label style={lbl}>Предмет</label>
            <select value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value as GenerateParams['subject'] })} style={inp}>
              <option value="physics">Физика</option><option value="informatics">Информатика</option>
              <option value="probability">Вероятность</option><option value="finance">Финграмотность</option><option value="extra">Доп. курс</option>
            </select>
            <label style={lbl}>Класс</label>
            <input type="number" min={7} max={11} value={form.grade} onChange={(e) => setForm({ ...form, grade: Number(e.target.value) })} style={inp} />
            <label style={lbl}>Тема урока</label>
            <input value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} style={inp} placeholder="Например: Импульс тела и закон сохранения импульса" />
            <label style={lbl}>Сложность</label>
            <select value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value as GenerateParams['difficulty'] })} style={inp}>
              <option value="easy">Базовая</option><option value="medium">Средняя</option><option value="hard">Продвинутая</option>
            </select>
            <label style={{ ...lbl, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <input type="checkbox" checked={Boolean(form.dialogueMode)} onChange={(e) => setForm({ ...form, dialogueMode: e.target.checked })} />
              Живой диалог [УЧИТЕЛЬ] ↔ [УЧЕНИК] (уважительная субординация)
            </label>
            <button onClick={() => void runPlan()} disabled={busy} style={{ ...primary, opacity: busy ? 0.6 : 1 }}>
              {busy ? 'Составляем план…' : '1. Составить план (слайды, 30 мин)'}
            </button>
            <button onClick={() => void runVideoLesson()} disabled={busy} style={{ ...ghost, width: '100%', marginTop: 8, borderColor: 'rgba(16,185,129,0.5)', color: '#6ee7b7', fontWeight: 700, opacity: busy ? 0.6 : 1 }}>
              {busy ? 'Создаю 3D-видеоурок…' : 'Создать 3D-видеоурок (vs25-video-v1 с базой моделей)'}
            </button>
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
              <button onClick={() => setPlan(null)} style={ghost}>← Изменить</button>
              <button onClick={() => void runGenerate()} disabled={busy} style={{ ...primary, opacity: busy ? 0.6 : 1 }}>
                {busy ? 'Генерируем…' : '2. Сгенерировать и сохранить в vs25'}
              </button>
            </div>
            {progress && <div style={{ marginTop: 12, fontSize: 12, color: '#a5f3fc' }}>{progress.message} ({progress.done}/{progress.total})</div>}
          </div>
        )}
        {error && <div style={{ marginTop: 12, fontSize: 12, color: '#f87171', whiteSpace: 'pre-wrap' }}>{error}</div>}
        {ok && <div style={{ marginTop: 12, fontSize: 12, color: '#34d399' }}>{ok}</div>}
      </div>
    </div>
  );
}

const inp: React.CSSProperties = { width: '100%', padding: 10, marginBottom: 10, borderRadius: 10, background: '#0f172a', border: '1px solid rgba(99,116,168,.35)', color: '#fff', fontSize: 13, boxSizing: 'border-box' };
const lbl: React.CSSProperties = { fontSize: 12, color: '#94a3b8', display: 'block', marginBottom: 4 };
const smallBtn: React.CSSProperties = { padding: '8px 12px', borderRadius: 8, background: 'rgba(34,211,238,.12)', border: '1px solid rgba(34,211,238,.35)', color: '#22d3ee', fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap' };
const primary: React.CSSProperties = { width: '100%', padding: 13, borderRadius: 10, background: 'linear-gradient(135deg,#22d3ee,#a78bfa)', border: 'none', color: '#04101e', fontWeight: 800, cursor: 'pointer' };
const ghost: React.CSSProperties = { padding: '8px 14px', borderRadius: 10, background: 'transparent', border: '1px solid rgba(99,116,168,.35)', color: '#e2e8f0', cursor: 'pointer', fontSize: 12 };
