import { useState, type PointerEvent as ReactPointerEvent } from 'react';
import { GripHorizontal, X } from 'lucide-react';

interface DraggableCalculatorProps {
  onClose: () => void;
  onUseResult?: (value: string) => void;
}

export function DraggableCalculator({ onClose, onUseResult }: DraggableCalculatorProps) {
  const [expr, setExpr] = useState('');
  const [result, setResult] = useState<string>('');
  const [pos, setPos] = useState({ x: 24, y: 88 });
  const [dragStart, setDragStart] = useState<{ mx: number; my: number; bx: number; by: number } | null>(null);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragStart({ mx: e.clientX, my: e.clientY, bx: pos.x, by: pos.y });
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragStart) return;
    const dx = e.clientX - dragStart.mx;
    const dy = e.clientY - dragStart.my;
    setPos({
      x: Math.max(8, Math.min(window.innerWidth - 280, dragStart.bx + dx)),
      y: Math.max(56, Math.min(window.innerHeight - 320, dragStart.by + dy)),
    });
  };

  const handlePointerUp = () => setDragStart(null);

  const append = (token: string) => {
    setExpr((prev) => prev + token);
  };

  const calculate = () => {
    const clean = expr.replace(/,/g, '.').replace(/×/g, '*').replace(/÷/g, '/').trim();
    if (!clean) return;
    if (!/^[0-9+\-*/().\s]+$/.test(clean)) {
      setResult('Ошибка');
      return;
    }
    try {
      const fn = new Function(`"use strict"; return (${clean});`) as () => unknown;
      const val = fn();
      if (typeof val === 'number' && Number.isFinite(val)) {
        const rounded = Math.round(val * 100000) / 100000;
        setResult(String(rounded));
      } else {
        setResult('Ошибка');
      }
    } catch {
      setResult('Ошибка');
    }
  };

  const keys = [
    '7', '8', '9', '÷',
    '4', '5', '6', '×',
    '1', '2', '3', '-',
    '0', '.', '(', ')',
  ];

  return (
    <div
      style={{ transform: `translate3d(${pos.x}px, ${pos.y}px, 0)` }}
      className="fixed top-0 left-0 z-50 w-68 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl"
    >
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-3 py-2 cursor-grab active:cursor-grabbing select-none touch-none"
      >
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <GripHorizontal className="h-4 w-4 text-slate-400" />
          <span>Калькулятор</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть калькулятор"
          className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-3 space-y-2.5">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-right font-mono tabular-nums">
          <div className="text-xs text-slate-500 truncate min-h-[16px]">{expr || '0'}</div>
          <div className="text-lg font-bold text-slate-900 dark:text-slate-100 min-h-[28px]">
            {result || '—'}
          </div>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {keys.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => append(k)}
              className="min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 text-sm font-mono font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              {k}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setExpr('');
              setResult('');
            }}
            className="min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            C
          </button>
          <button
            type="button"
            onClick={() => append('+')}
            className="min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 text-sm font-mono font-semibold text-slate-800 dark:text-slate-100"
          >
            +
          </button>
          <button
            type="button"
            onClick={calculate}
            className="col-span-2 min-h-[40px] rounded-lg bg-sky-600 text-sm font-semibold text-white hover:bg-sky-500"
          >
            =
          </button>
        </div>

        {onUseResult && result && result !== 'Ошибка' && (
          <button
            type="button"
            onClick={() => onUseResult(result)}
            className="w-full min-h-[38px] rounded-lg border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-xs font-semibold text-sky-800 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-900/60"
          >
            Подставить {result} в ответ
          </button>
        )}
      </div>
    </div>
  );
}
