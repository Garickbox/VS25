import { useEffect, useState } from 'react';
import {
  resolveVoiceForSpeaker,
  saveSystemVoicePref,
  saveTtsSettings,
  type SystemVoicePref,
  type TtsSettings,
} from '../services/settings';
import { ttsService } from '../services/ttsService';
import type { SystemTtsEngine, SystemTtsVoice } from '../services/nativeBridge';

interface Props {
  tts: TtsSettings;
  sysPref: SystemVoicePref;
  onTtsChange: (next: TtsSettings) => void;
  onPrefChange: (next: SystemVoicePref) => void;
  onStatus: (msg: string) => void;
}

export function SettingsSoundTab({ tts, sysPref, onTtsChange, onPrefChange, onStatus }: Props) {
  const [engines, setEngines] = useState<SystemTtsEngine[]>([]);
  const [teacherVoices, setTeacherVoices] = useState<SystemTtsVoice[]>([]);
  const [studentVoices, setStudentVoices] = useState<SystemTtsVoice[]>([]);

  useEffect(() => {
    let alive = true;
    void ttsService.listEngines().then((list) => { if (alive) setEngines(list); });
    void ttsService.listVoices(sysPref.enginePackage || undefined).then((list) => { if (alive) setTeacherVoices(list); });
    void ttsService.listVoices((sysPref.studentEnginePackage || sysPref.enginePackage) || undefined).then((list) => { if (alive) setStudentVoices(list); });
    return () => { alive = false; };
  }, []);

  async function onTeacherEngineChange(pkg: string) {
    const next = { ...sysPref, enginePackage: pkg, voiceName: '' };
    onPrefChange(next);
    const list = await ttsService.listVoices(pkg || undefined);
    setTeacherVoices(list);
    if (!next.studentEnginePackage) setStudentVoices(list);
  }

  async function onStudentEngineChange(pkg: string) {
    onPrefChange({ ...sysPref, studentEnginePackage: pkg, studentVoiceName: '' });
    setStudentVoices(await ttsService.listVoices((pkg || sysPref.enginePackage) || undefined));
  }

  async function testSpeaker(role: 'teacher' | 'student') {
    saveSystemVoicePref(sysPref);
    saveTtsSettings(tts);
    await ttsService.stop();
    const cfg = resolveVoiceForSpeaker(role, sysPref, tts);
    const phrase = role === 'teacher'
      ? 'Здравствуйте! Сейчас мы проверим голос учителя и разберём импульс ракеты.'
      : 'А можно приблизить и отдалить саму ракету, чтобы увидеть ступени?';
    onStatus(role === 'teacher' ? 'Тестирую голос учителя…' : 'Тестирую голос ученика…');
    await ttsService.speakAndAwait(phrase, cfg.voiceId, cfg.speed, Date.now(), 25000, undefined, undefined, {
      enginePackage: cfg.enginePackage,
      voiceName: cfg.voiceName,
      pitchSemitones: cfg.pitchSemitones,
    });
    onStatus('OK: проверка завершена');
  }

  async function testDialog() {
    saveSystemVoicePref(sysPref);
    saveTtsSettings(tts);
    await ttsService.stop();
    onStatus('Воспроизвожу живой диалог: Учитель → Ученик…');
    const tCfg = resolveVoiceForSpeaker('teacher', sysPref, tts);
    await ttsService.speakAndAwait(
      'Скажите, пожалуйста, от чего ракета отталкивается в безвоздушном пространстве?',
      tCfg.voiceId, tCfg.speed, Date.now(), 25000, undefined, undefined,
      { enginePackage: tCfg.enginePackage, voiceName: tCfg.voiceName, pitchSemitones: tCfg.pitchSemitones },
    );
    const sCfg = resolveVoiceForSpeaker('student', sysPref, tts);
    await ttsService.speakAndAwait(
      'От собственных газов! По закону сохранения импульса газы летят назад, а ракета ускоряется вперёд.',
      sCfg.voiceId, sCfg.speed, Date.now() + 1, 25000, undefined, undefined,
      { enginePackage: sCfg.enginePackage, voiceName: sCfg.voiceName, pitchSemitones: sCfg.pitchSemitones },
    );
    onStatus('OK: диалог завершён');
  }

  return (
    <div>
      <label style={{ ...toggleRow, marginBottom: 14 }}>
        <input
          type="checkbox"
          checked={sysPref.dialogDualVoice}
          onChange={(e) => onPrefChange({ ...sysPref, dialogDualVoice: e.target.checked })}
        />
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#f8fafc' }}>Два разных голоса в диалоге</div>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>Например: учитель — женский голос, ученик — мужской</div>
        </div>
      </label>

      <div style={card}>
        <div style={cardTitle('#22d3ee')}>Голос учителя (например, женский)</div>
        <label style={lbl}>Движок Android TTS (@Voice / RHVoice / Google)</label>
        <select value={sysPref.enginePackage} onChange={(e) => void onTeacherEngineChange(e.target.value)} style={inp}>
          <option value="">По умолчанию в системе</option>
          {engines.map((en) => <option key={en.packageName} value={en.packageName}>{en.label}{en.isDefault ? ' (основной)' : ''}</option>)}
        </select>

        <label style={lbl}>Голос учителя ({teacherVoices.length} найдено)</label>
        <select value={sysPref.voiceName} onChange={(e) => onPrefChange({ ...sysPref, voiceName: e.target.value })} style={inp}>
          <option value="">Автоподбор женского русского голоса</option>
          {teacherVoices.map((v) => <option key={`${v.enginePackage}-${v.name}`} value={v.name}>{v.name} · {v.locale}{v.isNetwork ? ' (сеть)' : ' (офлайн)'}</option>)}
        </select>

        <label style={lbl}>Высота учителя ({sysPref.teacherPitchSemitones > 0 ? '+' : ''}{sysPref.teacherPitchSemitones} пт)</label>
        <input type="range" min={-4} max={4} step={0.5} value={sysPref.teacherPitchSemitones} onChange={(e) => onPrefChange({ ...sysPref, teacherPitchSemitones: Number(e.target.value) })} style={{ width: '100%' }} />
        <button onClick={() => void testSpeaker('teacher')} style={{ ...ghostSmall, marginTop: 8 }}>Проверить учителя</button>
      </div>

      <div style={{ ...card, opacity: sysPref.dialogDualVoice ? 1 : 0.55 }}>
        <div style={cardTitle('#a78bfa')}>Голос ученика (например, мужской)</div>
        <label style={lbl}>Движок ученика</label>
        <select disabled={!sysPref.dialogDualVoice} value={sysPref.studentEnginePackage} onChange={(e) => void onStudentEngineChange(e.target.value)} style={inp}>
          <option value="">Тот же, что у учителя</option>
          {engines.map((en) => <option key={en.packageName} value={en.packageName}>{en.label}</option>)}
        </select>

        <label style={lbl}>Голос ученика ({studentVoices.length} найдено)</label>
        <select disabled={!sysPref.dialogDualVoice} value={sysPref.studentVoiceName} onChange={(e) => onPrefChange({ ...sysPref, studentVoiceName: e.target.value })} style={inp}>
          <option value="">Автоподбор мужского русского голоса</option>
          {studentVoices.map((v) => <option key={`st-${v.enginePackage}-${v.name}`} value={v.name}>{v.name} · {v.locale}{v.isNetwork ? ' (сеть)' : ' (офлайн)'}</option>)}
        </select>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div>
            <label style={lbl}>Высота ({sysPref.studentPitchSemitones > 0 ? '+' : ''}{sysPref.studentPitchSemitones} пт)</label>
            <input disabled={!sysPref.dialogDualVoice} type="range" min={-4} max={4} step={0.5} value={sysPref.studentPitchSemitones} onChange={(e) => onPrefChange({ ...sysPref, studentPitchSemitones: Number(e.target.value) })} style={{ width: '100%' }} />
          </div>
          <div>
            <label style={lbl}>Темп ({sysPref.studentSpeedMul.toFixed(2)}×)</label>
            <input disabled={!sysPref.dialogDualVoice} type="range" min={0.85} max={1.25} step={0.01} value={sysPref.studentSpeedMul} onChange={(e) => onPrefChange({ ...sysPref, studentSpeedMul: Number(e.target.value) })} style={{ width: '100%' }} />
          </div>
        </div>
        <button disabled={!sysPref.dialogDualVoice} onClick={() => void testSpeaker('student')} style={{ ...ghostSmall, marginTop: 8 }}>Проверить ученика</button>
      </div>

      <div style={card}>
        <label style={lbl}>Общая скорость речи ({tts.speed.toFixed(2)}×)</label>
        <input type="range" min={0.8} max={1.5} step={0.01} value={tts.speed} onChange={(e) => onTtsChange({ ...tts, speed: Number(e.target.value) })} style={{ width: '100%' }} />
        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <button onClick={() => void testDialog()} style={ghostSmall}>Тест живого диалога (2 голоса)</button>
          <button onClick={() => void ttsService.stop()} style={ghostSmall}>Стоп</button>
        </div>
      </div>
    </div>
  );
}

const card: React.CSSProperties = { padding: 14, borderRadius: 12, background: 'rgba(15,23,42,0.72)', border: '1px solid rgba(99,116,168,0.28)', marginBottom: 12 };
const cardTitle = (color: string): React.CSSProperties => ({ fontSize: 13, fontWeight: 800, color, marginBottom: 8 });
const toggleRow: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, background: 'rgba(34,211,238,0.08)', border: '1px solid rgba(34,211,238,0.28)', cursor: 'pointer' };
const inp: React.CSSProperties = { width: '100%', padding: 9, marginBottom: 8, borderRadius: 10, background: '#090f22', border: '1px solid rgba(99,116,168,.35)', color: '#fff', fontSize: 13, boxSizing: 'border-box' };
const lbl: React.CSSProperties = { fontSize: 11, color: '#94a3b8', display: 'block', marginBottom: 4 };
const ghostSmall: React.CSSProperties = { padding: '7px 12px', borderRadius: 9, background: 'rgba(34,211,238,.1)', border: '1px solid rgba(34,211,238,.35)', color: '#e0f2fe', cursor: 'pointer', fontSize: 12, fontWeight: 700 };
