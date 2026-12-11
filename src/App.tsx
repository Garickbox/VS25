import { useEffect, useState } from 'react';
import { OpenMAICPlayer, validateLesson } from './engine';
import { LESSON_REGISTRY, type LessonEntry } from './lessons';
import { ttsService } from './services/ttsService';

export default function App() {
  const [running, setRunning] = useState<LessonEntry | null>(null);
  const [selected, setSelected] = useState<string>(LESSON_REGISTRY[0]?.id ?? '');

  useEffect(() => { void ttsService.warmup('irina'); }, []);

  if (running) {
    return <OpenMAICPlayer lessonJson={running.json} onExit={() => setRunning(null)} />;
  }

  return (
    <div style={{ minHeight: '100vh', background: '#050818', color: '#e2e8f0', padding: 24 }}>
      <div style={{ maxWidth: 720, margin: '0 auto' }}>
        <h1 style={{ fontSize: 28, fontWeight: 800, marginBottom: 8, background: 'linear-gradient(90deg, #22d3ee, #a78bfa)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
          VS25 · Библиотека уроков
        </h1>
        <p style={{ color: '#94a3b8', fontSize: 14, marginBottom: 20 }}>
          {LESSON_REGISTRY.length} урок(ов) в реестре. Ядро: 20 действий OpenMAIC.
        </p>

        {LESSON_REGISTRY.map((l) => {
          let ok = true; let err = '';
          try { validateLesson(l.json); } catch (e) { ok = false; err = String(e); }
          const active = l.id === selected;
          return (
            <div key={l.id} onClick={() => setSelected(l.id)} style={{ padding: 16, background: active ? 'rgba(34,211,238,.12)' : 'rgba(30,39,73,.5)', border: `1px solid ${active ? '#22d3ee' : 'rgba(99,116,168,.3)'}`, borderRadius: 12, marginBottom: 10, cursor: 'pointer' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{l.title}</div>
                  <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>
                    {l.subject} · {l.grade} кл. · {l.slidesCount} слайдов · source: {l.source}
                  </div>
                </div>
                <div style={{ fontSize: 11, color: ok ? '#34d399' : '#f87171', fontWeight: 700 }}>
                  {ok ? '✓ валид' : '✗ ошибка'}
                </div>
              </div>
              {!ok && <div style={{ marginTop: 8, fontSize: 11, color: '#fecaca', fontFamily: 'monospace' }}>{err.slice(0, 200)}</div>}
            </div>
          );
        })}

        <button disabled={!selected} onClick={() => { const l = LESSON_REGISTRY.find((x) => x.id === selected); if (l) setRunning(l); }} style={{ width: '100%', marginTop: 16, padding: 16, background: selected ? 'linear-gradient(135deg, #22d3ee, #a78bfa)' : '#333', border: 'none', borderRadius: 12, color: '#04101e', fontSize: 16, fontWeight: 800, cursor: selected ? 'pointer' : 'not-allowed' }}>
          ▶ Запустить урок
        </button>

        <div style={{ marginTop: 24, padding: 16, background: 'rgba(30,39,73,.4)', borderRadius: 12, fontSize: 12, color: '#94a3b8', lineHeight: 1.7 }}>
          <div style={{ fontWeight: 700, color: '#22d3ee', marginBottom: 8 }}>Что дальше:</div>
          · Подключить LLM-генератор (GigaChat/DeepSeek) — заполнит LESSON_REGISTRY<br />
          · Синхронизация с GitHub — тянет уроки из репозитория<br />
          · Профили + прогресс + оценки поверх этого каталога
        </div>
      </div>
    </div>
  );
}
