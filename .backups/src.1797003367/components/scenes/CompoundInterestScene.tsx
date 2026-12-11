interface Props {
  params: Record<string, string | number | boolean>;
}

export function CompoundInterestScene({ params }: Props) {
  const principal = Number(params.principal ?? 100000);
  const annualRate = Number(params.annualRate ?? 12) / 100;
  const inflationRate = Number(params.inflationRate ?? 7) / 100;
  const years = Math.max(3, Math.min(20, Math.round(Number(params.years ?? 10))));

  const points = Array.from({ length: years + 1 }, (_, t) => {
    const nominal = principal * Math.pow(1 + annualRate, t);
    const real = principal * Math.pow((1 + annualRate) / (1 + inflationRate), t);
    return { t, nominal, real };
  });

  const maxVal = Math.max(
    principal * 1.2,
    ...points.map((pt) => Math.max(pt.nominal, pt.real))
  );

  const width = 560;
  const height = 230;
  const padX = 48;
  const padY = 24;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const toX = (t: number) => padX + (t / years) * plotW;
  const toY = (v: number) => padY + plotH - (v / maxVal) * plotH;

  const nominalPath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(p.t).toFixed(1)} ${toY(p.nominal).toFixed(1)}`)
    .join(' ');
  const realPath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(p.t).toFixed(1)} ${toY(p.real).toFixed(1)}`)
    .join(' ');

  const finalPoint = points[points.length - 1];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Номинал через {years} лет</div>
          <div className="font-mono text-lg font-bold tabular-nums text-sky-700 dark:text-sky-400">
            {Math.round(finalPoint.nominal).toLocaleString('ru-RU')} ₽
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Реальная стоимость (в ценах сегодня)</div>
          <div className="font-mono text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {Math.round(finalPoint.real).toLocaleString('ru-RU')} ₽
          </div>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80"
        role="img"
        aria-label="График сложного процента и инфляции"
      >
        <line x1={padX} y1={padY + plotH} x2={padX + plotW} y2={padY + plotH} stroke="#94A3B8" strokeWidth="1.2" />
        <line x1={padX} y1={padY} x2={padX} y2={padY + plotH} stroke="#94A3B8" strokeWidth="1.2" />

        <path d={nominalPath} fill="none" stroke="#0284C7" strokeWidth="3" />
        <path d={realPath} fill="none" stroke="#059669" strokeWidth="3" strokeDasharray="6 4" />

        <text x={padX + 8} y={padY + 14} className="fill-sky-700 dark:fill-sky-400 text-[11px] font-semibold">
          — Номинал ({Math.round(annualRate * 100)}%)
        </text>
        <text x={padX + 140} y={padY + 14} className="fill-emerald-700 dark:fill-emerald-400 text-[11px] font-semibold">
          -- Реальная стоимость (инфляция {Math.round(inflationRate * 100)}%)
        </text>
      </svg>
    </div>
  );
}
