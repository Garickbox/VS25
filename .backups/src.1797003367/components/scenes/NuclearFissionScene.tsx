import { useEffect, useRef } from 'react';
import gsap from 'gsap';

interface Props {
  params: Record<string, string | number | boolean>;
  highlightTarget: string | null;
}

export function NuclearFissionScene({ params, highlightTarget }: Props) {
  const neutronRef = useRef<SVGGElement>(null);
  const fragmentsRef = useRef<SVGGElement>(null);

  const moderator = String(params.moderator ?? 'graphite');
  const controlRods = Number(params.controlRods ?? 50);
  const phase = String(params.phase ?? 'chain');

  // Single-source physical estimation for reactor multiplication factor k_eff
  const modFactor = moderator === 'graphite' ? 1.4 : 0.72;
  const rodAbsorption = 1 - (controlRods / 100) * 0.57;
  const kEff = Math.max(0.35, Math.min(1.65, Number((modFactor * rodAbsorption * 1.0).toFixed(2))));

  const regime =
    Math.abs(kEff - 1.0) <= 0.06
      ? { label: 'КРИТИЧЕСКИЙ РЕЖИМ (УПРАВЛЯЕМАЯ)', tone: 'text-emerald-700 dark:text-emerald-400', symbol: '●' }
      : kEff > 1.06
        ? { label: 'РАЗГОН РЕАКЦИИ (k > 1)', tone: 'text-amber-700 dark:text-amber-400', symbol: '▲' }
        : { label: 'ЗАТУХАНИЕ РЕАКЦИИ (k < 1)', tone: 'text-sky-700 dark:text-sky-400', symbol: '○' };

  useEffect(() => {
    const ctx = gsap.context(() => {
      if (neutronRef.current) {
        gsap.fromTo(
          neutronRef.current,
          { x: -120, opacity: 0.5 },
          {
            x: 0,
            opacity: 1,
            duration: 1.5,
            repeat: -1,
            ease: 'power1.inOut',
          }
        );
      }
      if (fragmentsRef.current) {
        gsap.to(fragmentsRef.current, {
          scale: phase === 'split' || kEff >= 0.95 ? 1.04 : 0.98,
          duration: 0.9,
          yoyo: true,
          repeat: -1,
          transformOrigin: 'center center',
          ease: 'sine.inOut',
        });
      }
    });
    return () => ctx.revert();
  }, [phase, kEff]);

  const rodHeight = 20 + (controlRods / 100) * 145;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className={`text-xs font-semibold tracking-tight ${regime.tone}`}>
          <span aria-hidden="true" className="mr-1.5">{regime.symbol}</span>
          {regime.label}
        </div>
        <div className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
          k_eff = {kEff.toFixed(2)}
        </div>
      </div>

      <svg
        viewBox="0 0 640 300"
        className="w-full h-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80"
        role="img"
        aria-label="Схема деления ядра урана-235 и управления цепной реакцией"
      >
        {/* Moderator zone */}
        <rect
          x="165"
          y="36"
          width="310"
          height="228"
          rx="16"
          fill={moderator === 'graphite' ? 'rgba(14, 165, 233, 0.08)' : 'transparent'}
          stroke={highlightTarget === 'moderator-zone' ? '#0284C7' : '#CBD5E1'}
          strokeWidth={highlightTarget === 'moderator-zone' ? 3 : 1.2}
          strokeDasharray={moderator === 'graphite' ? 'none' : '6 4'}
        />
        <text x="180" y="58" className="fill-slate-500 dark:fill-slate-400 text-[12px] font-medium">
          Замедлитель: {moderator === 'graphite' ? 'Графит / Вода (тепловые n)' : 'Отсутствует (быстрые n)'}
        </text>

        {/* Boron Control Rods */}
        <g>
          {[245, 385].map((rx, idx) => (
            <rect
              key={rx}
              x={rx}
              y="36"
              width="14"
              height={rodHeight}
              rx="4"
              fill={highlightTarget === 'control-rods' ? '#D97706' : '#475569'}
              opacity={0.9}
              data-rod={idx}
            />
          ))}
          <text x="270" y="250" className="fill-slate-500 dark:fill-slate-400 text-[11px]">
            Стержни бора: {controlRods}%
          </text>
        </g>

        {/* Incident neutron */}
        <g ref={neutronRef}>
          <circle cx="150" cy="150" r="10" fill="#0284C7" />
          <text x="146" y="154" className="fill-white text-[11px] font-bold font-mono">n</text>
          <line x1="65" y1="150" x2="132" y2="150" stroke="#0284C7" strokeWidth="2.5" strokeDasharray="4 4" />
        </g>

        {/* Nucleus U-235 */}
        <g
          opacity={highlightTarget && highlightTarget !== 'nucleus-u235' ? 0.85 : 1}
        >
          <circle
            cx="295"
            cy="150"
            r="34"
            fill="#FEF3C7"
            stroke={highlightTarget === 'nucleus-u235' ? '#D97706' : '#F59E0B'}
            strokeWidth={highlightTarget === 'nucleus-u235' ? 4 : 2}
          />
          <text x="271" y="154" className="fill-amber-950 text-[13px] font-bold font-mono">
            ²³⁵U
          </text>
        </g>

        {/* Fission Fragments + Secondary Neutrons */}
        <g ref={fragmentsRef}>
          <line x1="334" y1="142" x2="418" y2="96" stroke="#94A3B8" strokeWidth="2" />
          <line x1="334" y1="158" x2="418" y2="204" stroke="#94A3B8" strokeWidth="2" />

          <circle cx="445" cy="88" r="24" fill="#DBEAFE" stroke="#0284C7" strokeWidth="2" />
          <text x="427" y="93" className="fill-sky-950 text-[12px] font-bold font-mono">¹⁴¹Ba</text>

          <circle cx="445" cy="212" r="21" fill="#DCFCE7" stroke="#059669" strokeWidth="2" />
          <text x="428" y="217" className="fill-emerald-950 text-[12px] font-bold font-mono">⁹²Kr</text>

          {/* Secondary neutrons depending on kEff */}
          <circle cx="542" cy="112" r="8" fill="#0284C7" />
          <text x="556" y="116" className="fill-slate-700 dark:fill-slate-300 text-[11px] font-mono">n₁</text>

          {kEff >= 0.95 && (
            <>
              <circle cx="556" cy="152" r="8" fill="#0284C7" />
              <text x="570" y="156" className="fill-slate-700 dark:fill-slate-300 text-[11px] font-mono">n₂</text>
            </>
          )}

          {kEff >= 1.15 && (
            <>
              <circle cx="542" cy="194" r="8" fill="#DC2626" />
              <text x="556" y="198" className="fill-red-600 dark:fill-red-400 text-[11px] font-mono">n₃ (изб.)</text>
            </>
          )}
        </g>
      </svg>
    </div>
  );
}
