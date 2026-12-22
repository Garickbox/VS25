import { useEffect, useState } from 'react';
import { Power, SlidersHorizontal, Play } from 'lucide-react';
import type { OhmLabOverride } from '../fx3d/ohmCircuitScene';

const RHO_MAP: Record<'copper' | 'aluminum' | 'nichrome', { rho: number; label: string }> = {
  copper: { rho: 0.017, label: 'Медь' },
  aluminum: { rho: 0.028, label: 'Алюминий' },
  nichrome: { rho: 1.1, label: 'Нихром' },
};

export function OhmLabOverlay({
  initialMode,
  overrideRef,
  onContinue,
}: {
  initialMode: 'circuit' | 'wire';
  overrideRef: React.MutableRefObject<OhmLabOverride | null>;
  onContinue: () => void;
}) {
  const [mode, setMode] = useState<'circuit' | 'wire'>(initialMode);
  const [U, setU] = useState(12);
  const [R, setR] = useState(6);
  const [closed, setClosed] = useState(true);
  const [wireMat, setWireMat] = useState<'copper' | 'aluminum' | 'nichrome'>('copper');
  const [wireLen, setWireLen] = useState(10);
  const [wireArea, setWireArea] = useState(1.0);

  // Drive the real 3D laboratory bench / wire cutaway live!
  useEffect(() => {
    overrideRef.current = {
      active: true,
      mode,
      U,
      R,
      closed,
      wireMat,
      wireLen,
      wireArea,
    };
  }, [mode, U, R, closed, wireMat, wireLen, wireArea, overrideRef]);

  useEffect(() => {
    return () => {
      overrideRef.current = null;
    };
  }, [overrideRef]);

  const I = closed ? U / Math.max(0.5, R) : 0;
  const P = closed ? U * I : 0;
  const rho = RHO_MAP[wireMat].rho;
  const wireR = (rho * wireLen) / Math.max(0.15, wireArea);

  // Docked on the bottom-right so the LIVE 3D bulb, rheostat, needles and wire stay clearly visible!
  return (
    <div
      style={{
        position: 'absolute',
        right: 16,
        bottom: 108,
        width: 'min(370px, 92vw)',
        maxHeight: '72vh',
        overflowY: 'auto',
        background: 'rgba(6, 13, 28, 0.94)',
        border: '1.5px solid rgba(52, 211, 153, 0.58)',
        borderRadius: 16,
        padding: 15,
        boxShadow: '0 18px 50px rgba(0,0,0,0.65)',
        zIndex: 32,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.09em', color: '#34d399' }}>
          <SlidersHorizontal size={14} /> Интерактив · живая 3D-сцена
        </div>
      </div>

      <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
        <button type="button" onClick={() => setMode('circuit')} style={tabBtn(mode === 'circuit')}>
          Реостат и лампа
        </button>
        <button type="button" onClick={() => setMode('wire')} style={tabBtn(mode === 'wire')}>
          Сечение кабеля
        </button>
      </div>

      {mode === 'circuit' ? (
        <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 12, color: '#cbd5e1', fontWeight: 700 }}>Ключ K в цепи</span>
            <button
              type="button"
              onClick={() => setClosed((c) => !c)}
              style={{
                padding: '6px 12px',
                borderRadius: 9,
                border: `1px solid ${closed ? '#34d399' : '#f87171'}`,
                background: closed ? 'rgba(52,211,153,0.18)' : 'rgba(248,113,113,0.18)',
                color: closed ? '#d1fae5' : '#fecaca',
                fontSize: 12,
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                cursor: 'pointer',
              }}
            >
              <Power size={13} /> {closed ? 'Замкнут' : 'Разомкнут'}
            </button>
          </div>

          <label style={labelStyle}>
            <div style={rowStyle}>
              <span>Напряжение источника U</span>
              <strong style={{ color: '#fbbf24' }}>{U.toFixed(0)} В</strong>
            </div>
            <input type="range" min={2} max={24} step={1} value={U} onChange={(e) => setU(Number(e.target.value))} style={{ width: '100%', accentColor: '#fbbf24' }} />
          </label>

          <label style={labelStyle}>
            <div style={rowStyle}>
              <span>Ползунок реостата R</span>
              <strong style={{ color: '#38bdf8' }}>{R.toFixed(1)} Ом</strong>
            </div>
            <input type="range" min={2} max={24} step={0.5} value={R} onChange={(e) => setR(Number(e.target.value))} style={{ width: '100%', accentColor: '#38bdf8' }} />
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <Stat label="Сила тока I = U/R" value={`${I.toFixed(2)} А`} color="#38bdf8" />
            <Stat label="Мощность лампы P" value={`${P.toFixed(1)} Вт`} color="#fbbf24" />
          </div>

          <div style={{ fontSize: 11, color: '#94a3b8', lineHeight: 1.4 }}>
            Попробуй: 1) Сдвинь R до 24 Ом — лампа почти погаснет. 2) Поставь U = 18 В и R = 3 Ом — лампа вспыхнет! 3) Разомкни ключ — ток сразу станет 0.
          </div>
        </div>
      ) : (
        <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
            {(['copper', 'aluminum', 'nichrome'] as const).map((m) => (
              <button key={m} type="button" onClick={() => setWireMat(m)} style={tabBtn(wireMat === m)}>
                {RHO_MAP[m].label}
              </button>
            ))}
          </div>

          <label style={labelStyle}>
            <div style={rowStyle}>
              <span>Сечение кабеля S</span>
              <strong style={{ color: '#38bdf8' }}>{wireArea.toFixed(2)} мм²</strong>
            </div>
            <input type="range" min={0.2} max={4.0} step={0.1} value={wireArea} onChange={(e) => setWireArea(Number(e.target.value))} style={{ width: '100%', accentColor: '#38bdf8' }} />
          </label>

          <label style={labelStyle}>
            <div style={rowStyle}>
              <span>Длина кабеля l</span>
              <strong style={{ color: '#fbbf24' }}>{wireLen.toFixed(1)} м</strong>
            </div>
            <input type="range" min={1} max={20} step={0.5} value={wireLen} onChange={(e) => setWireLen(Number(e.target.value))} style={{ width: '100%', accentColor: '#fbbf24' }} />
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <Stat label="Удельн. сопр. ρ" value={`${rho.toFixed(3)}`} color="#94a3b8" />
            <Stat label="R = ρ·l / S" value={`${wireR.toFixed(3)} Ом`} color="#34d399" />
          </div>

          <div style={{ fontSize: 11, color: '#94a3b8', lineHeight: 1.4 }}>
            Переключи с Меди на Нихром — увидишь, как плотнее становится кристаллическая решётка и медленнее текут электроны!
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={onContinue}
        style={{
          width: '100%',
          marginTop: 12,
          height: 40,
          borderRadius: 10,
          border: 'none',
          background: 'linear-gradient(135deg, #22d3ee, #34d399)',
          color: '#04101e',
          fontWeight: 900,
          fontSize: 13,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          cursor: 'pointer',
        }}
      >
        <Play size={14} fill="#04101e" /> Готово — продолжить урок
      </button>
    </div>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div style={{ padding: '7px 9px', borderRadius: 10, background: 'rgba(15,23,42,0.85)', border: '1px solid rgba(148,163,184,0.22)' }}>
      <div style={{ fontSize: 10, color: '#94a3b8' }}>{label}</div>
      <div style={{ fontSize: 15, fontWeight: 800, color, marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
    </div>
  );
}

const labelStyle: React.CSSProperties = { fontSize: 12, color: '#cbd5e1', display: 'block' };
const rowStyle: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', marginBottom: 4 };
const tabBtn = (active: boolean): React.CSSProperties => ({
  flex: 1,
  padding: '6px 8px',
  borderRadius: 8,
  cursor: 'pointer',
  fontSize: 11,
  fontWeight: 800,
  border: `1px solid ${active ? '#34d399' : 'rgba(148,163,184,0.3)'}`,
  background: active ? 'rgba(52,211,153,0.18)' : 'rgba(15,23,42,0.65)',
  color: active ? '#d1fae5' : '#94a3b8',
});
