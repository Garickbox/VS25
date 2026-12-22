import { useEffect, useRef, useState } from 'react';
import { getAllLessons, type LessonEntry } from '../lessons';
import { isVideoLesson } from '../engine/video/videoSchema';
import { formatTimeMs } from '../engine/video/videoClock';
import { logout, type Profile } from '../services/profiles';
import { unlockAudio } from '../engine/core/executor';
import {
  exportLessonToVs25,
  importLessonFile,
  pickAndImportVs25Folder,
  removeExternalLesson,
  type AnyLessonJson,
} from '../services/folderPackService';

interface Props {
  profile: Profile;
  onRun: (l: LessonEntry) => void;
  onGenerate: () => void;
  onProgress: () => void;
  onSettings: (tab?: 'sound' | 'ai') => void;
  onLogout: () => void;
}

export function CatalogScreen({ profile, onRun, onGenerate, onProgress, onSettings, onLogout }: Props) {
  const [lessons, setLessons] = useState<LessonEntry[]>(() => getAllLessons());
  const [status, setStatus] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);
  const isTeacher = profile.role === 'teacher';

  useEffect(() => { setLessons(getAllLessons()); }, []);

  async function onPickFolder() {
    setStatus('Сканирую Download/vs25…');
    try {
      const { scan, imported, modelsCount, indexLoaded, errors } = await pickAndImportVs25Folder();
      setLessons(getAllLessons());
      setStatus(`Папка «${scan.displayName || 'vs25'}»: уроков ${imported} · моделей .glb ${modelsCount}${indexLoaded ? ' · индекс ОК' : ''}${errors.length ? `, ошибок ${errors.length}` : ''}.`);
    } catch (e) { setStatus(e instanceof Error ? e.message : String(e)); }
  }

  async function onImportFile(file: File | undefined) {
    if (!file) return;
    try {
      const entry = await importLessonFile(file);
      setLessons(getAllLessons());
      setStatus(`Загружен урок «${entry.title}».`);
    } catch (e) { setStatus(`Ошибка импорта: ${e instanceof Error ? e.message : String(e)}`); }
  }

  async function onExport(entry: LessonEntry) {
    try { setStatus(await exportLessonToVs25(entry.json as AnyLessonJson)); }
    catch (e) { setStatus(`Ошибка экспорта: ${e instanceof Error ? e.message : String(e)}`); }
  }

  function onDelete(entry: LessonEntry) {
    removeExternalLesson(entry.id);
    setLessons(getAllLessons());
    setStatus(`Урок «${entry.title}» убран из списка.`);
  }

  return (
    <div style={{ minHeight: '100vh', background: '#050818', color: '#e2e8f0', padding: 20, overflowY: 'auto' }}>
      <div style={{ maxWidth: 740, margin: '0 auto', paddingBottom: 40 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: 12, color: '#94a3b8' }}>Здравствуйте, {profile.name}</div>
            <h1 style={{ fontSize: 26, fontWeight: 800, background: 'linear-gradient(90deg,#22d3ee,#a78bfa)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
              {isTeacher ? 'Видеоуроки · учитель' : 'Мои видеоуроки'}
            </h1>
          </div>
          <button onClick={() => { logout(); onLogout(); }} style={ghost}>Выйти</button>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
          {isTeacher && <button onClick={onGenerate} style={chip}>+ Создать урок</button>}
          <button onClick={onProgress} style={chip}>{isTeacher ? 'Журнал' : 'Мои оценки'}</button>
          <button onClick={() => onSettings('sound')} style={chip}>Звук и речь</button>
          <button onClick={() => onSettings('ai')} style={chip}>ИИ и доступ</button>
          <button onClick={() => void onPickFolder()} style={chipAlt}>Папка Download/vs25</button>
          <button onClick={() => fileRef.current?.click()} style={chipAlt}>Импорт .json/.zip</button>
          <input ref={fileRef} type="file" accept=".json,.zip" style={{ display: 'none' }} onChange={(e) => { void onImportFile(e.target.files?.[0]); e.target.value = ''; }} />
        </div>

        {status && <div style={{ marginBottom: 12, padding: '8px 12px', borderRadius: 10, background: 'rgba(34,211,238,.08)', border: '1px solid rgba(34,211,238,.25)', fontSize: 12, color: '#a5f3fc' }}>{status}</div>}

        {lessons.map((l) => {
          const vid = isVideoLesson(l.json) ? l.json : null;
          return (
            <div key={`${l.source}-${l.id}`} style={{ padding: 16, background: 'rgba(30,39,73,.6)', border: `1px solid ${vid ? 'rgba(56,189,248,.45)' : 'rgba(99,116,168,.3)'}`, borderRadius: 14, marginBottom: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div onClick={() => { unlockAudio(); onRun(l); }} style={{ flex: 1, cursor: 'pointer', minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{l.title}</div>
                <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>
                  {vid ? `Видеоурок 3D · ${formatTimeMs(vid.durationMs)} · ` : ''}
                  {l.subject} · {l.grade} кл. · {vid ? `${l.slidesCount} реплик` : `${l.slidesCount} сл.`} · единый JSON
                </div>
              </div>
              {isTeacher && (
                <div style={{ display: 'flex', gap: 6 }}>
                  <button onClick={() => void onExport(l)} style={ghostSmall}>В vs25</button>
                  {l.source === 'github' && <button onClick={() => onDelete(l)} style={ghostSmall}>✕</button>}
                </div>
              )}
            </div>
          );
        })}

        {lessons.length === 0 && (
          <div style={{ padding: 20, borderRadius: 14, border: '1px dashed rgba(99,116,168,.4)', background: 'rgba(15,23,42,.55)', fontSize: 13, color: '#cbd5e1', lineHeight: 1.55 }}>
            <div style={{ fontWeight: 700, color: '#f8fafc', marginBottom: 4 }}>Уроки по умолчанию удалены — чистый старт</div>
            Добавьте любой урок одним файлом <code>.json</code> через кнопку «Импорт .json/.zip», подключите папку <code>Download/vs25</code> или запустите скрипт <code>add_momentum_lesson.sh</code> в Termux.
          </div>
        )}
      </div>
    </div>
  );
}

const ghost: React.CSSProperties = { padding: '8px 14px', borderRadius: 10, background: 'transparent', border: '1px solid rgba(99,116,168,.3)', color: '#e2e8f0', cursor: 'pointer', fontSize: 12 };
const ghostSmall: React.CSSProperties = { padding: '6px 10px', borderRadius: 8, background: 'transparent', border: '1px solid rgba(99,116,168,.35)', color: '#cbd5e1', cursor: 'pointer', fontSize: 11, whiteSpace: 'nowrap' };
const chip: React.CSSProperties = { padding: '8px 12px', borderRadius: 999, background: 'rgba(34,211,238,.1)', border: '1px solid rgba(34,211,238,.4)', color: '#22d3ee', fontSize: 12, fontWeight: 700, cursor: 'pointer' };
const chipAlt: React.CSSProperties = { padding: '8px 12px', borderRadius: 999, background: 'rgba(167,139,250,.1)', border: '1px solid rgba(167,139,250,.35)', color: '#c4b5fd', fontSize: 12, fontWeight: 600, cursor: 'pointer' };
