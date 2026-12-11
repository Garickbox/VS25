interface Props {
  params: Record<string, string | number | boolean>;
  highlightTarget: string | null;
}

function comb(n: number, k: number): number {
  let res = 1;
  for (let i = 1; i <= k; i += 1) {
    res = (res * (n - i + 1)) / i;
  }
  return res;
}

export function ProbabilityTreeScene({ params, highlightTarget }: Props) {
  const p = Math.max(0.1, Math.min(0.9, Number(params.pSuccess ?? 0.5)));
  const n = Math.max(2, Math.min(4, Math.round(Number(params.trials ?? 3))));
  const q = 1 - p;

  const distribution = Array.from({ length: n + 1 }, (_, k) => {
    const prob = comb(n, k) * Math.pow(p, k) * Math.pow(q, n - k);
    return { k, prob };
  });

  const expected = (n * p).toFixed(2);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="text-xs font-medium text-slate-600 dark:text-slate-300 font-mono tabular-nums">
          n = {n} · p = {p.toFixed(1)} · (1−p) = {q.toFixed(1)}
        </div>
        <div className="text-xs font-semibold font-mono tabular-nums text-sky-700 dark:text-sky-400">
          Мат. ожидание E[X] = {expected}
        </div>
      </div>

      <div
        className={`rounded-lg border p-4 bg-slate-50 dark:bg-slate-900/80 transition-colors ${
          highlightTarget === 'prob-bars'
            ? 'border-sky-500'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">
          Распределение вероятностей числа успехов k из {n} испытаний
        </div>
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${n + 1}, minmax(0, 1fr))` }}>
          {distribution.map((item) => {
            const pct = Math.round(item.prob * 1000) / 10;
            const barHeight = Math.max(8, Math.round(item.prob * 150));
            return (
              <div key={item.k} className="flex flex-col items-center justify-end h-48">
                <span className="text-[11px] font-mono tabular-nums text-slate-700 dark:text-slate-300 mb-1">
                  {pct.toFixed(1)}%
                </span>
                <div
                  className="w-full max-w-[44px] rounded-t-md bg-sky-600 dark:bg-sky-500 transition-all duration-300"
                  style={{ height: `${barHeight}px` }}
                />
                <span className="mt-2 text-xs font-mono font-semibold text-slate-800 dark:text-slate-200">
                  k={item.k}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
