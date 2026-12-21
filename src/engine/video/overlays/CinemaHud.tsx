import { Camera, Film, Minus, Plus, RotateCcw } from 'lucide-react';
import type { CameraHudState, CameraMode } from '../fx3d/cameraRig';

interface CinemaHudProps {
  hud: CameraHudState;
  letterbox: boolean;
  showSubtitles: boolean;
  onToggleLetterbox: () => void;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onResetCamera: () => void;
  onToggleMode: (next: CameraMode) => void;
}

export function CinemaHud({
  hud,
  letterbox,
  showSubtitles,
  onToggleLetterbox,
  onZoomOut,
  onZoomIn,
  onResetCamera,
  onToggleMode,
}: CinemaHudProps) {
  const flashOpacity = Math.min(0.65, Math.max(0, hud.fxFlash));
  const stripBottom = showSubtitles ? 196 : 108;

  return (
    <>
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 6, background: 'radial-gradient(ellipse at center, transparent 54%, rgba(2,5,14,0.6) 100%)' }} />
      {flashOpacity > 0.02 && (
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 7, opacity: flashOpacity, background: `radial-gradient(circle at 50% 52%, ${hud.fxFlashColor}, transparent 58%)` }} />
      )}
      {flashOpacity > 0.08 && (
        <div style={{
          position: 'absolute', left: '5%', right: '5%', top: '50%', height: 3, pointerEvents: 'none', zIndex: 8,
          opacity: flashOpacity * 0.95,
          background: `linear-gradient(90deg, transparent, ${hud.fxFlashColor}, #ffffff, ${hud.fxFlashColor}, transparent)`,
          boxShadow: `0 0 28px 9px ${hud.fxFlashColor}`,
        }} />
      )}

      {letterbox && (
        <>
          <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 14, background: '#02040a', zIndex: 14, pointerEvents: 'none' }} />
          <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 12, background: '#02040a', zIndex: 14, pointerEvents: 'none' }} />
        </>
      )}

      <div style={{ position: 'absolute', left: 14, right: 14, bottom: stripBottom, zIndex: 21, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, pointerEvents: 'none', flexWrap: 'wrap' }}>
        <div style={{ padding: '4px 9px', borderRadius: 8, background: 'rgba(4,7,20,0.82)', border: '1px solid rgba(56,189,248,0.32)', fontSize: 10, fontWeight: 800, color: '#bae6fd', letterSpacing: 0.35 }}>
          {hud.shotLabel}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: 3, borderRadius: 11, background: 'rgba(4,7,20,0.86)', border: '1px solid rgba(148,163,184,0.28)', pointerEvents: 'auto' }}>
          <button onClick={onZoomOut} style={camBtn} title="Отдалить (посмотреть всю ракету)"><Minus size={14} /></button>
          <button onClick={onResetCamera} style={{ ...camBtn, width: 'auto', padding: '0 6px', fontSize: 11, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }} title="Сбросить масштаб">
            {hud.zoomPct}%
          </button>
          <button onClick={onZoomIn} style={camBtn} title="Приблизить"><Plus size={14} /></button>
          <button
            onClick={() => onToggleMode(hud.cameraMode === 'auto' ? 'free' : 'auto')}
            style={{ ...camBtn, width: 'auto', padding: '0 8px', gap: 4, fontSize: 11, fontWeight: 700, borderColor: hud.cameraMode === 'auto' ? '#38bdf8' : 'rgba(148,163,184,0.3)', color: hud.cameraMode === 'auto' ? '#e0f2fe' : '#cbd5e1' }}
            title="Переключить авто-камеру и свободную орбиту"
          >
            <Camera size={12} /> {hud.cameraMode === 'auto' ? 'Авто' : 'Своб.'}
          </button>
          <button onClick={onResetCamera} style={camBtn} title="Сбросить ракурс"><RotateCcw size={12} /></button>
          <button
            onClick={onToggleLetterbox}
            style={{ ...camBtn, borderColor: letterbox ? '#a78bfa' : 'rgba(148,163,184,0.3)', color: letterbox ? '#ddd6fe' : '#94a3b8' }}
            title="Кинорамки"
          >
            <Film size={12} />
          </button>
        </div>
      </div>
    </>
  );
}

const camBtn: React.CSSProperties = {
  height: 27,
  width: 27,
  borderRadius: 7,
  background: 'rgba(15,23,42,0.9)',
  border: '1px solid rgba(148,163,184,0.28)',
  color: '#e2e8f0',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
};
