import { useEffect, useRef } from 'react';
import rough from 'roughjs';

interface RoughBoardStageProps {
  sceneId?: 'impulse_vs_force' | 'rocket_principle' | 'closed_system';
}

export function RoughBoardStage({ sceneId = 'rocket_principle' }: RoughBoardStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Chalkboard backdrop
    ctx.fillStyle = '#13202c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const rc = rough.canvas(canvas);

    if (sceneId === 'impulse_vs_force') {
      rc.rectangle(45, 75, 190, 95, { stroke: '#38bdf8', strokeWidth: 2, roughness: 1.5, fill: 'rgba(56,189,248,0.08)' });
      rc.rectangle(400, 75, 220, 95, { stroke: '#34d399', strokeWidth: 2, roughness: 1.5, fill: 'rgba(52,211,153,0.08)' });
      rc.line(250, 122, 382, 122, { stroke: '#f59e0b', strokeWidth: 2.5, roughness: 1.4 });
      rc.polygon([[382, 122], [364, 112], [364, 132]], { fill: '#f59e0b', stroke: '#f59e0b', fillStyle: 'solid' });

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 18px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Удар о бетон', 140, 114);
      ctx.fillText('Подушка безопасности', 510, 114);
      ctx.font = '400 14px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('Δt маленькое → сила огромная', 140, 144);
      ctx.fillText('Δt большое → сила в разы меньше', 510, 144);
      ctx.fillStyle = '#fbbf24';
      ctx.fillText('Δp одинаков!', 316, 102);
    } else if (sceneId === 'closed_system') {
      rc.circle(340, 125, 190, { stroke: '#64748b', strokeWidth: 2, strokeLineDash: [8, 6], roughness: 1.6 });
      rc.circle(285, 125, 48, { stroke: '#38bdf8', fill: 'rgba(56,189,248,0.2)', strokeWidth: 2.2 });
      rc.circle(395, 125, 48, { stroke: '#34d399', fill: 'rgba(52,211,153,0.2)', strokeWidth: 2.2 });
      rc.line(225, 125, 150, 125, { stroke: '#38bdf8', strokeWidth: 2.5 });
      rc.line(455, 125, 530, 125, { stroke: '#34d399', strokeWidth: 2.5 });
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 16px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('m₁', 285, 130);
      ctx.fillText('m₂', 395, 130);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 14px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Замкнутая система: внешние силы скомпенсированы', 340, 232);
    } else {
      // rocket_principle
      rc.rectangle(240, 92, 160, 62, { stroke: '#38bdf8', fill: 'rgba(56,189,248,0.14)', strokeWidth: 2.2, roughness: 1.4 });
      rc.polygon([[400, 92], [452, 123], [400, 154]], { stroke: '#38bdf8', fill: 'rgba(56,189,248,0.25)', strokeWidth: 2 });
      rc.polygon([[240, 102], [130, 123], [240, 144]], { stroke: '#f97316', fill: 'rgba(249,115,22,0.28)', strokeWidth: 1.8 });
      rc.line(468, 123, 575, 123, { stroke: '#34d399', strokeWidth: 3 });
      rc.polygon([[575, 123], [556, 113], [556, 133]], { stroke: '#34d399', fill: '#34d399', fillStyle: 'solid' });
      rc.line(120, 123, 48, 123, { stroke: '#fb923c', strokeWidth: 3 });
      rc.polygon([[48, 123], [67, 113], [67, 133]], { stroke: '#fb923c', fill: '#fb923c', fillStyle: 'solid' });

      ctx.fillStyle = '#f8fafc';
      ctx.font = '600 16px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Ракета', 320, 129);
      ctx.fillStyle = '#fdba74';
      ctx.font = '500 14px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('p газов = −m·u', 150, 74);
      ctx.fillStyle = '#6ee7b7';
      ctx.fillText('p ракеты = +M·v', 485, 74);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText('Не нужно «отталкиваться от воздуха» — работает и в космосе!', 340, 224);
    }
  }, [sceneId]);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-[#13202c]">
      <canvas ref={canvasRef} width={680} height={250} className="h-auto w-full block" />
    </div>
  );
}
