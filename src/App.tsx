import { useState, useEffect } from 'react';
import { ttsService } from './services/ttsService';
import { OpenMAICPlayer, validateLesson } from './engine';
import exampleJson from './engine/lessons/example.json';

const LESSONS = [
  { id: 'demo', title: 'Демо: 20 действий OpenMAIC', json: exampleJson },
];

export default function App() {
  const [lessonIdx, setLessonIdx] = useState(0);
  useEffect(() => { void ttsService.warmup('irina'); }, []);
  const [running, setRunning] = useState(false);

  const lesson = LESSONS[lessonIdx];

  let valid = true;
  let errorText = '';
  try { validateLesson(lesson.json); } catch (e) { valid = false; errorText = String(e); }

  if (running) {
    return <OpenMAICPlayer lessonJson={lesson.json} onExit={() => setRunning(false)} />;
  }

  return (
    <div style={{ minHeight: '100vh', background: '#050818', color: '#e2e8f0', padding: 24 }}>
      <div style={{ maxWidth: 720, margin: '0 auto' }}>
        <h1 style={{ fontSize: 28, fontWeight: 800, marginBottom: 8, background: 'linear-gradient(90deg, #22d3ee, #a78bfa)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
          VS25 · Ядро OpenMAIC
        </h1>
        <p style={{ color: '#94a3b8', fontSize: 14, marginBottom: 24 }}>
          Загружаешь JSON — плеер играет 20 действий. Выбери урок:
        </p>

        {LESSONS.map((l, i) => (
          <div key={l.id} onClick={() => setLessonIdx(i)} style={{ padding: 16, background: i === lessonIdx ? 'rgba(34,211,238,.12)' : 'rgba(30,39,73,.5)', border: `1px solid ${i === lessonIdx ? '#22d3ee' : 'rgba(99,116,168,.3)'}`, borderRadius: 12, marginBottom: 10, cursor: 'pointer' }}>
            <div style={{ fontWeight: 700, fontSize: 15 }}>{l.title}</div>
            <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>id: {l.id}</div>
          </div>
        ))}

        {!valid && (
          <div style={{ padding: 12, background: 'rgba(239,68,68,.15)', border: '1px solid #ef4444', borderRadius: 8, marginTop: 12, fontSize: 12, color: '#fecaca', fontFamily: 'monospace', whiteSpace: 'pre-wrap' }}>
            JSON невалиден: {errorText}
          </div>
        )}

        <button disabled={!valid} onClick={() => setRunning(true)} style={{ width: '100%', marginTop: 20, padding: 16, background: valid ? 'linear-gradient(135deg, #22d3ee, #a78bfa)' : '#333', border: 'none', borderRadius: 12, color: '#04101e', fontSize: 16, fontWeight: 800, cursor: valid ? 'pointer' : 'not-allowed' }}>
          ▶ Запустить урок
        </button>

        <div style={{ marginTop: 24, padding: 16, background: 'rgba(30,39,73,.4)', borderRadius: 12, fontSize: 12, color: '#94a3b8', lineHeight: 1.7 }}>
          <div style={{ fontWeight: 700, color: '#22d3ee', marginBottom: 8 }}>Поддерживается 20 действий:</div>
          speech, spotlight, laser, highlight, wb_draw, wb_text, wb_shape, wb_clear, motion_projectile, motion_trail, motion_vector, ambient_twinkle, ambient_pulse, ambient_orbit, widget_setState, widget_highlight, play_sound, play_video, wait_user
        </div>
      </div>
    </div>
  );
}
