import { useState } from 'react';
import { listProfiles, createProfile, verifyPin, setCurrentProfile, type Profile, type Role } from '../services/profiles';

export function ProfilesScreen({ onEnter }: { onEnter: (p: Profile) => void }) {
  const [profiles, setProfiles] = useState<Profile[]>(() => listProfiles());
  const [mode, setMode] = useState<'list' | 'create'>('list');
  const [pinTarget, setPinTarget] = useState<Profile | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [form, setForm] = useState({ name: '', role: 'student' as Role, grade: 10, pin: '' });

  async function submitCreate() {
    try {
      setError('');
      await createProfile(form);
      setProfiles(listProfiles());
      setMode('list');
      setForm({ name: '', role: 'student', grade: 10, pin: '' });
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }

  async function submitPin() {
    if (!pinTarget) return;
    const ok = await verifyPin(pinTarget, pin);
    if (!ok) { setError('Неверный PIN'); setPin(''); return; }
    setCurrentProfile(pinTarget.id);
    onEnter(pinTarget);
  }

  return (
    <div style={{ minHeight: '100vh', background: '#050818', color: '#e2e8f0', padding: 24 }}>
      <div style={{ maxWidth: 520, margin: '0 auto' }}>
        <h1 style={{ fontSize: 26, fontWeight: 800, marginBottom: 6, background: 'linear-gradient(90deg,#22d3ee,#a78bfa)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
          VS25 · Профили
        </h1>
        <p style={{ color: '#94a3b8', fontSize: 13, marginBottom: 18 }}>Выбери профиль или создай новый.</p>

        {mode === 'list' && (
          <>
            {profiles.map((p) => (
              <div key={p.id} onClick={() => { setPinTarget(p); setPin(''); setError(''); }} style={{ padding: 14, background: 'rgba(30,39,73,.6)', border: '1px solid rgba(99,116,168,.3)', borderRadius: 12, marginBottom: 8, cursor: 'pointer' }}>
                <div style={{ fontWeight: 700 }}>{p.name}</div>
                <div style={{ fontSize: 12, color: '#94a3b8' }}>{p.role === 'teacher' ? 'Учитель' : `Ученик · ${p.grade ?? '—'} кл.`}</div>
              </div>
            ))}
            <button onClick={() => setMode('create')} style={{ width: '100%', marginTop: 12, padding: 14, borderRadius: 12, background: 'rgba(34,211,238,.12)', border: '1px dashed #22d3ee', color: '#22d3ee', fontWeight: 700, cursor: 'pointer' }}>
              + Создать профиль
            </button>
          </>
        )}

        {mode === 'create' && (
          <div style={{ background: 'rgba(30,39,73,.6)', padding: 16, borderRadius: 12 }}>
            <input placeholder="Имя" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} style={inp} />
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })} style={inp}>
              <option value="student">Ученик</option>
              <option value="teacher">Учитель</option>
            </select>
            {form.role === 'student' && (
              <input type="number" placeholder="Класс (7–11)" value={form.grade} onChange={(e) => setForm({ ...form, grade: Number(e.target.value) })} style={inp} />
            )}
            <input placeholder="PIN (4 цифры)" value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, '').slice(0, 4) })} style={inp} inputMode="numeric" />
            {error && <div style={{ color: '#f87171', fontSize: 12, marginBottom: 8 }}>{error}</div>}
            <button onClick={() => void submitCreate()} style={btnPrimary}>Создать</button>
            <button onClick={() => setMode('list')} style={btnGhost}>Отмена</button>
          </div>
        )}

        {pinTarget && (
          <div onClick={() => setPinTarget(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(5,8,24,.92)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 20 }}>
            <div onClick={(e) => e.stopPropagation()} style={{ background: '#161b40', padding: 22, borderRadius: 16, width: '100%', maxWidth: 340 }}>
              <div style={{ fontWeight: 700, marginBottom: 8 }}>{pinTarget.name}</div>
              <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 12 }}>Введи PIN</div>
              <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} style={inp} inputMode="numeric" autoFocus />
              {error && <div style={{ color: '#f87171', fontSize: 12 }}>{error}</div>}
              <button onClick={() => void submitPin()} style={btnPrimary}>Войти</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const inp: React.CSSProperties = { width: '100%', padding: 12, marginBottom: 10, borderRadius: 10, background: 'rgba(255,255,255,.05)', border: '1px solid rgba(99,116,168,.3)', color: '#fff', fontSize: 14, boxSizing: 'border-box' };
const btnPrimary: React.CSSProperties = { width: '100%', padding: 13, borderRadius: 10, background: 'linear-gradient(135deg,#22d3ee,#a78bfa)', border: 'none', color: '#04101e', fontWeight: 800, cursor: 'pointer', marginTop: 4 };
const btnGhost: React.CSSProperties = { width: '100%', padding: 11, borderRadius: 10, background: 'transparent', border: '1px solid rgba(99,116,168,.3)', color: '#e2e8f0', cursor: 'pointer', marginTop: 8 };
