import { useMemo, useState } from 'react';

interface InteractiveGraphLabProps {
  mode?: 'impulse_area' | 'rocket_speed';
}

export function InteractiveGraphLab({ mode = 'impulse_area' }: InteractiveGraphLabProps) {
  const [peakForce, setPeakForce] = useState(40);
  const [duration, setDuration] = useState(0.5);
  const [exhaustVel, setExhaustVel] = useState(3200);
  const [massRatio, setMassRatio] = useState(4);

  const impulse = useMemo(() => (peakForce * duration) / 2, [peakForce, duration]);
  const deltaV = useMemo(() => Math.round(exhaustVel * Math.log(massRatio)), [exhaustVel, massRatio]);

  const width = 620;
  const height = 250;
  const padL = 52;
  const padB = 38;
  const padT = 22;
  const padR = 24;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const curve = useMemo(() => {
    const pts: Array<[number, number]> = [];
    const steps = 40;
    if (mode === 'impulse_area') {
      for (let i = 0; i <= steps; i += 1) {
        const tFrac = i / steps;
        const x = padL + tFrac * innerW;
        const yVal = Math.sin(tFrac * Math.PI) * (peakForce / 60);
        const y = padT + innerH - yVal * innerH;
        pts.push([x, y]);
      }
    } else {
      for (let i = 0; i <= steps; i += 1) {
        const frac = i / steps;
        const ratio = 1 + frac * (massRatio - 1);
        const vNorm = Math.log(ratio) / Math.log(12);
        const x = padL + frac * innerW;
        const y = padT + innerH - Math.min(1, vNorm * (exhaustVel / 3200)) * innerH;
        pts.push([x, y]);
      }
    }
    const lineD = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
    const areaD = `${lineD} L ${(padL + innerW).toFixed(1)} ${(padT + innerH).toFixed(1)} L ${padL} ${(padT + innerH).toFixed(1)} Z`;
    return { lineD, areaD };
  }, [mode, peakForce, exhaustVel, massRatio, innerW, innerH]);

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 p-2">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full block">
          {/* Grid */}
          {[0.25, 0.5, 0.75, 1].map((g) => (
            <line
              key={g}
              x1={padL}
              x2={width - padR}
              y1={padT + innerH * (1 - g)}
              y2={padT + innerH * (1 - g)}
              stroke="rgba(148,163,184,0.16)"
              strokeDasharray="4 4"
            />
          ))}

          {/* Shaded area */}
          <path d={curve.areaD} fill={mode === 'impulse_area' ? 'rgba(14,165,233,0.22)' : 'rgba(16,185,129,0.20)'} />

          {/* Main curve */}
          <path
            d={curve.lineD}
            fill="none"
            stroke={mode === 'impulse_area' ? '#38bdf8' : '#34d399'}
            strokeWidth={3}
            strokeLinecap="round"
          />

          {/* Axes */}
          <line x1={padL} y1={padT} x2={padL} y2={padT + innerH} stroke="#94a3b8" strokeWidth={1.5} />
          <line x1={padL} y1={padT + innerH} x2={width - padR} y2={padT + innerH} stroke="#94a3b8" strokeWidth={1.5} />

          <text x={padL - 8} y={padT + 8} textAnchor="end" fill="#cbd5e1" fontSize="11">
            {mode === 'impulse_area' ? 'F, Н' : 'v, м/с'}
          </text>
          <text x={width - padR} y={height - 10} textAnchor="end" fill="#cbd5e1" fontSize="11">
            {mode === 'impulse_area' ? `t, с (0…${duration.toFixed(2)} с)` : `m₀ / m (до ${massRatio.toFixed(1)})`}
          </text>
          <text x={padL + innerW / 2} y={padT + innerH * 0.56} textAnchor="middle" fill="#e2e8f0" fontSize="13" fontWeight="600">
            {mode === 'impulse_area'
              ? `Площадь ≈ импульс силы Δp = ${impulse.toFixed(1)} Н·с`
              : `Прирост скорости Δv ≈ ${deltaV} м/с`}
          </text>
        </svg>
      </div>

      {mode === 'impulse_area' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
          <label className="space-y-1">
            <div className="flex justify-between font-medium">
              <span>Пиковая сила удара Fₘₐₓ</span>
              <span className="font-mono tabular-nums">{peakForce} Н</span>
            </div>
            <input type="range" min={10} max={60} step={2} value={peakForce} onChange={(e) => setPeakForce(Number(e.target.value))} className="w-full accent-sky-600" />
          </label>
          <label className="space-y-1">
            <div className="flex justify-between font-medium">
              <span>Длительность контакта Δt</span>
              <span className="font-mono tabular-nums">{duration.toFixed(2)} с</span>
            </div>
            <input type="range" min={0.1} max={1.5} step={0.05} value={duration} onChange={(e) => setDuration(Number(e.target.value))} className="w-full accent-sky-600" />
          </label>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
          <label className="space-y-1">
            <div className="flex justify-between font-medium">
              <span>Скорость истечения газов u</span>
              <span className="font-mono tabular-nums">{exhaustVel} м/с</span>
            </div>
            <input type="range" min={1500} max={4500} step={100} value={exhaustVel} onChange={(e) => setExhaustVel(Number(e.target.value))} className="w-full accent-emerald-600" />
          </label>
          <label className="space-y-1">
            <div className="flex justify-between font-medium">
              <span>Отношение масс (ракета+топливо / сухая)</span>
              <span className="font-mono tabular-nums">{massRatio.toFixed(1)}×</span>
            </div>
            <input type="range" min={1.5} max={10} step={0.5} value={massRatio} onChange={(e) => setMassRatio(Number(e.target.value))} className="w-full accent-emerald-600" />
          </label>
        </div>
      )}
    </div>
  );
}
