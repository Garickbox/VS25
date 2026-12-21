import { useEffect, useRef, useState } from 'react';
import Matter from 'matter-js';
import { Play, RotateCcw } from 'lucide-react';

interface MatterPhysicsLabProps {
  onLabComplete?: () => void;
}

export function MatterPhysicsLab({ onLabComplete }: MatterPhysicsLabProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<Matter.Engine | null>(null);
  const bodiesRef = useRef<{ a: Matter.Body; b: Matter.Body } | null>(null);
  const rafRef = useRef<number | null>(null);

  const [massA, setMassA] = useState(4);
  const [massB, setMassB] = useState(2);
  const [velA, setVelA] = useState(6);
  const [restitution, setRestitution] = useState(0.95);
  const [running, setRunning] = useState(false);
  const [readout, setReadout] = useState({ va: 6, vb: 0, pTotal: 24, pInitial: 24 });
  const [experimentDone, setExperimentDone] = useState(false);

  const drawFrame = (ctx: CanvasRenderingContext2D, width: number, height: number) => {
    const pair = bodiesRef.current;
    ctx.clearRect(0, 0, width, height);

    // Subtle scientific grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let x = 0; x < width; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Track rail
    const floorY = height - 48;
    ctx.fillStyle = '#334155';
    ctx.fillRect(20, floorY, width - 40, 4);

    if (!pair) return;

    const drawCart = (body: Matter.Body, color: string, label: string, mass: number) => {
      const w = 52 + mass * 4.5;
      const h = 38 + mass * 2.2;
      ctx.save();
      ctx.translate(body.position.x, body.position.y);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 8);
      ctx.fill();

      // Wheels
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(-w / 3, h / 2, 7, 0, Math.PI * 2);
      ctx.arc(w / 3, h / 2, 7, 0, Math.PI * 2);
      ctx.fill();

      // Label
      ctx.fillStyle = '#f8fafc';
      ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${label} · ${mass} кг`, 0, -2);

      // Velocity arrow
      const vx = body.velocity.x;
      if (Math.abs(vx) > 0.15) {
        const len = Math.max(-90, Math.min(90, vx * 12));
        const ay = -h / 2 - 18;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0, ay);
        ctx.lineTo(len, ay);
        ctx.stroke();
        const dir = len >= 0 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(len, ay);
        ctx.lineTo(len - dir * 7, ay - 5);
        ctx.lineTo(len - dir * 7, ay + 5);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
      }
      ctx.restore();
    };

    drawCart(pair.a, '#0284c7', 'A', massA);
    drawCart(pair.b, '#059669', 'B', massB);
  };

  const resetWorld = (autoRun = false) => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const width = canvas.width;
    const height = canvas.height;
    const floorY = height - 48;

    const engine = Matter.Engine.create({ gravity: { x: 0, y: 0 } });
    const hA = 38 + massA * 2.2;
    const hB = 38 + massB * 2.2;
    const wA = 52 + massA * 4.5;
    const wB = 52 + massB * 4.5;

    const a = Matter.Bodies.rectangle(135, floorY - hA / 2 - 6, wA, hA, {
      mass: massA,
      restitution,
      friction: 0,
      frictionAir: 0,
      frictionStatic: 0,
      inertia: Infinity,
    });
    const b = Matter.Bodies.rectangle(width * 0.56, floorY - hB / 2 - 6, wB, hB, {
      mass: massB,
      restitution,
      friction: 0,
      frictionAir: 0,
      frictionStatic: 0,
      inertia: Infinity,
    });

    const leftWall = Matter.Bodies.rectangle(8, height / 2, 16, height, {
      isStatic: true,
      restitution: 1,
    });
    const rightWall = Matter.Bodies.rectangle(width - 8, height / 2, 16, height, {
      isStatic: true,
      restitution: 1,
    });

    Matter.World.add(engine.world, [a, b, leftWall, rightWall]);
    engineRef.current = engine;
    bodiesRef.current = { a, b };

    const pInit = massA * velA;
    setReadout({ va: velA, vb: 0, pTotal: pInit, pInitial: pInit });
    setRunning(autoRun);

    const ctx = canvas.getContext('2d');
    if (ctx) drawFrame(ctx, width, height);

    if (autoRun) {
      Matter.Body.setVelocity(a, { x: velA * 0.72, y: 0 });
      Matter.Body.setVelocity(b, { x: 0, y: 0 });
      const started = performance.now();
      const loop = () => {
        if (!engineRef.current || !bodiesRef.current) return;
        Matter.Engine.update(engineRef.current, 16.666);
        const curA = bodiesRef.current.a;
        const curB = bodiesRef.current.b;
        const vaReal = curA.velocity.x / 0.72;
        const vbReal = curB.velocity.x / 0.72;
        const pNow = massA * vaReal + massB * vbReal;
        setReadout({
          va: Number(vaReal.toFixed(2)),
          vb: Number(vbReal.toFixed(2)),
          pTotal: Number(pNow.toFixed(1)),
          pInitial: pInit,
        });
        const c = canvasRef.current?.getContext('2d');
        if (c && canvasRef.current) drawFrame(c, canvasRef.current.width, canvasRef.current.height);
        if (performance.now() - started > 1600 && !experimentDone) {
          setExperimentDone(true);
          onLabComplete?.();
        }
        if (performance.now() - started < 7500) {
          rafRef.current = requestAnimationFrame(loop);
        } else {
          setRunning(false);
        }
      };
      rafRef.current = requestAnimationFrame(loop);
    }
  };

  useEffect(() => {
    resetWorld(false);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [massA, massB, velA, restitution]);

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950">
        <canvas
          ref={canvasRef}
          width={680}
          height={250}
          className="h-auto w-full block"
        />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2">
          <div className="text-slate-500 dark:text-slate-400">Импульс до удара</div>
          <div className="font-mono font-semibold text-sm tabular-nums text-slate-900 dark:text-slate-100">
            {readout.pInitial.toFixed(1)} кг·м/с
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2">
          <div className="text-slate-500 dark:text-slate-400">Импульс сейчас</div>
          <div className="font-mono font-semibold text-sm tabular-nums text-emerald-600 dark:text-emerald-400">
            {readout.pTotal.toFixed(1)} кг·м/с
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2">
          <div className="text-slate-500 dark:text-slate-400">Скорость A</div>
          <div className="font-mono font-semibold text-sm tabular-nums text-sky-600 dark:text-sky-400">
            {readout.va.toFixed(2)} м/с
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2">
          <div className="text-slate-500 dark:text-slate-400">Скорость B</div>
          <div className="font-mono font-semibold text-sm tabular-nums text-emerald-600 dark:text-emerald-400">
            {readout.vb.toFixed(2)} м/с
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
        <label className="space-y-1">
          <div className="flex justify-between font-medium">
            <span>Масса тележки A</span>
            <span className="font-mono tabular-nums">{massA} кг</span>
          </div>
          <input type="range" min={1} max={10} step={1} value={massA} onChange={(e) => setMassA(Number(e.target.value))} className="w-full accent-sky-600" />
        </label>
        <label className="space-y-1">
          <div className="flex justify-between font-medium">
            <span>Масса тележки B</span>
            <span className="font-mono tabular-nums">{massB} кг</span>
          </div>
          <input type="range" min={1} max={10} step={1} value={massB} onChange={(e) => setMassB(Number(e.target.value))} className="w-full accent-emerald-600" />
        </label>
        <label className="space-y-1">
          <div className="flex justify-between font-medium">
            <span>Начальная скорость A</span>
            <span className="font-mono tabular-nums">{velA} м/с</span>
          </div>
          <input type="range" min={2} max={10} step={1} value={velA} onChange={(e) => setVelA(Number(e.target.value))} className="w-full accent-sky-600" />
        </label>
        <label className="space-y-1">
          <div className="flex justify-between font-medium">
            <span>Упругость удара</span>
            <span className="font-mono tabular-nums">{restitution.toFixed(2)}</span>
          </div>
          <input type="range" min={0} max={1} step={0.05} value={restitution} onChange={(e) => setRestitution(Number(e.target.value))} className="w-full accent-amber-600" />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => resetWorld(true)}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 transition-colors whitespace-nowrap shrink-0"
        >
          <Play className="h-3.5 w-3.5" />
          <span>{running ? 'Перезапустить опыт' : 'Запустить столкновение'}</span>
        </button>
        <button
          type="button"
          onClick={() => resetWorld(false)}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Сброс</span>
        </button>
        {experimentDone && (
          <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
            Опыт выполнен · наблюдение засчитано
          </span>
        )}
      </div>
    </div>
  );
}
