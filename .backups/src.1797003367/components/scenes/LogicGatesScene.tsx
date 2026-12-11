interface Props {
  params: Record<string, string | number | boolean>;
  highlightTarget: string | null;
}

type GateKind = 'AND' | 'OR' | 'XOR' | 'NAND';

function evalGate(gate: GateKind, a: boolean, b: boolean): boolean {
  switch (gate) {
    case 'AND':
      return a && b;
    case 'OR':
      return a || b;
    case 'XOR':
      return a !== b;
    case 'NAND':
      return !(a && b);
  }
}

export function LogicGatesScene({ params, highlightTarget }: Props) {
  const gate = (String(params.gate ?? 'XOR') as GateKind);
  const inputA = Boolean(params.inputA);
  const inputB = Boolean(params.inputB);
  const outputQ = evalGate(gate, inputA, inputB);

  const rows: Array<[boolean, boolean, boolean]> = [
    [false, false, evalGate(gate, false, false)],
    [false, true, evalGate(gate, false, true)],
    [true, false, evalGate(gate, true, false)],
    [true, true, evalGate(gate, true, true)],
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          Вентиль: <span className="font-mono text-sky-700 dark:text-sky-400">{gate}</span>
        </div>
        <div className="font-mono text-sm font-semibold tabular-nums">
          Выход Q ={' '}
          <span className={outputQ ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'}>
            {outputQ ? '1 (ИСТИНА)' : '0 (ЛОЖЬ)'}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
        <svg
          viewBox="0 0 420 200"
          className="md:col-span-7 w-full h-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80"
          role="img"
          aria-label={`Схема логического вентиля ${gate}`}
        >
          {/* Input Wire A */}
          <line
            x1="40"
            y1="68"
            x2="155"
            y2="68"
            stroke={inputA ? '#059669' : '#94A3B8'}
            strokeWidth="4"
          />
          <circle cx="40" cy="68" r="14" fill={inputA ? '#059669' : '#E2E8F0'} />
          <text x="35" y="73" className={`text-[13px] font-bold font-mono ${inputA ? 'fill-white' : 'fill-slate-700'}`}>
            {inputA ? '1' : '0'}
          </text>
          <text x="16" y="46" className="fill-slate-500 dark:fill-slate-400 text-[12px] font-mono">A</text>

          {/* Input Wire B */}
          <line
            x1="40"
            y1="132"
            x2="155"
            y2="132"
            stroke={inputB ? '#059669' : '#94A3B8'}
            strokeWidth="4"
          />
          <circle cx="40" cy="132" r="14" fill={inputB ? '#059669' : '#E2E8F0'} />
          <text x="35" y="137" className={`text-[13px] font-bold font-mono ${inputB ? 'fill-white' : 'fill-slate-700'}`}>
            {inputB ? '1' : '0'}
          </text>
          <text x="16" y="110" className="fill-slate-500 dark:fill-slate-400 text-[12px] font-mono">B</text>

          {/* Gate Body */}
          <rect
            x="155"
            y="42"
            width="110"
            height="116"
            rx="14"
            fill="#FFFFFF"
            className="dark:fill-slate-800"
            stroke={highlightTarget === 'gate-body' ? '#0284C7' : '#64748B'}
            strokeWidth={highlightTarget === 'gate-body' ? 3.5 : 2}
          />
          <text x="184" y="106" className="fill-slate-900 dark:fill-slate-100 text-[20px] font-bold font-mono">
            {gate}
          </text>

          {/* Output Wire Q */}
          <line
            x1="265"
            y1="100"
            x2="375"
            y2="100"
            stroke={outputQ ? '#0284C7' : '#94A3B8'}
            strokeWidth="4"
          />
          <circle cx="375" cy="100" r="16" fill={outputQ ? '#0284C7' : '#E2E8F0'} />
          <text x="370" y="105" className={`text-[14px] font-bold font-mono ${outputQ ? 'fill-white' : 'fill-slate-700'}`}>
            {outputQ ? '1' : '0'}
          </text>
          <text x="369" y="74" className="fill-slate-500 dark:fill-slate-400 text-[12px] font-mono">Q</text>
        </svg>

        <div className="md:col-span-5 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
          <table className="w-full text-xs font-mono tabular-nums">
            <thead className="bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-3 py-2 text-left">A</th>
                <th className="px-3 py-2 text-left">B</th>
                <th className="px-3 py-2 text-left">Q ({gate})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {rows.map(([a, b, q], idx) => {
                const isActive = a === inputA && b === inputB;
                return (
                  <tr
                    key={idx}
                    className={
                      isActive
                        ? 'bg-sky-50 dark:bg-sky-950/60 font-semibold text-sky-900 dark:text-sky-200'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                    }
                  >
                    <td className="px-3 py-2">{a ? '1' : '0'}</td>
                    <td className="px-3 py-2">{b ? '1' : '0'}</td>
                    <td className="px-3 py-2">{q ? '1' : '0'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
