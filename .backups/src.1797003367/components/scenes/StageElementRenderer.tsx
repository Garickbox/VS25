import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import type { StageElement } from '../../engine/elements';

const ACCENT_FILL = {
  sky: { bg: '#E0F2FE', stroke: '#0284C7', text: '#0C4A6E' },
  emerald: { bg: '#DCFCE7', stroke: '#059669', text: '#064E3B' },
  amber: { bg: '#FEF3C7', stroke: '#D97706', text: '#78350F' },
  rose: { bg: '#FFE4E6', stroke: '#E11D48', text: '#881337' },
  slate: { bg: '#F1F5F9', stroke: '#475569', text: '#0F172A' },
} as const;

interface ElementProps {
  el: StageElement;
  animation: 'fade' | 'pop' | 'draw';
  highlighted: boolean;
  dimmed: boolean;
}

export function StageElementRenderer({ el, animation, highlighted, dimmed }: ElementProps) {
  const groupRef = useRef<SVGGElement>(null);

  useEffect(() => {
    const node = groupRef.current;
    if (!node) return;
    const ctx = gsap.context(() => {
      if (animation === 'pop') {
        gsap.fromTo(
          node,
          { scale: 0.72, opacity: 0, transformOrigin: 'center center' },
          { scale: 1, opacity: dimmed ? 0.35 : 1, duration: 0.45, ease: 'back.out(1.6)' }
        );
      } else if (animation === 'draw') {
        const line = node.querySelector('line');
        if (line) {
          const len = Math.hypot(
            Number(line.getAttribute('x2')) - Number(line.getAttribute('x1')),
            Number(line.getAttribute('y2')) - Number(line.getAttribute('y1'))
          );
          gsap.fromTo(
            line,
            { strokeDasharray: len, strokeDashoffset: len },
            { strokeDashoffset: 0, duration: 0.55, ease: 'power2.out' }
          );
        }
        gsap.fromTo(node, { opacity: 0 }, { opacity: dimmed ? 0.35 : 1, duration: 0.35 });
      } else {
        gsap.fromTo(
          node,
          { y: 10, opacity: 0 },
          { y: 0, opacity: dimmed ? 0.35 : 1, duration: 0.4, ease: 'power2.out' }
        );
      }
    }, node);

    return () => ctx.revert();
    // Run entrance animation once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const opacity = dimmed ? 0.35 : 1;

  if (el.kind === 'card') {
    const pal = ACCENT_FILL[el.accent];
    return (
      <g ref={groupRef} opacity={opacity}>
        <rect
          x={el.x}
          y={el.y}
          width={el.w}
          height={el.h}
          rx={14}
          fill={pal.bg}
          stroke={highlighted ? '#0284C7' : pal.stroke}
          strokeWidth={highlighted ? 3.5 : 1.8}
        />
        <text
          x={el.x + 18}
          y={el.y + 32}
          fill={pal.text}
          className="text-[18px] font-bold"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {el.title}
        </text>
        {el.body && (
          <foreignObject x={el.x + 18} y={el.y + 44} width={el.w - 36} height={el.h - 56}>
            <div
              style={{ color: pal.text, fontFamily: 'var(--font-sans)' }}
              className="text-[14px] leading-snug"
            >
              {el.body}
            </div>
          </foreignObject>
        )}
      </g>
    );
  }

  if (el.kind === 'formula') {
    return (
      <g ref={groupRef} opacity={opacity}>
        <rect
          x={el.x}
          y={el.y}
          width={el.w}
          height={el.h}
          rx={12}
          fill="#0F172A"
          stroke={highlighted ? '#38BDF8' : '#334155'}
          strokeWidth={highlighted ? 3 : 1.5}
        />
        <text x={el.x + 18} y={el.y + 28} fill="#94A3B8" className="text-[13px] font-medium">
          {el.label}
        </text>
        <text x={el.x + 18} y={el.y + 62} fill="#F8FAFC" className="text-[22px] font-bold font-mono">
          {el.expression}
        </text>
        {el.note && (
          <text x={el.x + 18} y={el.y + el.h - 14} fill="#38BDF8" className="text-[12px]">
            {el.note}
          </text>
        )}
      </g>
    );
  }

  if (el.kind === 'circleNode') {
    const pal = ACCENT_FILL[el.accent];
    return (
      <g ref={groupRef} opacity={opacity}>
        <circle
          cx={el.x}
          cy={el.y}
          r={el.r}
          fill={pal.bg}
          stroke={highlighted ? '#0284C7' : pal.stroke}
          strokeWidth={highlighted ? 4 : 2.2}
        />
        <text
          x={el.x}
          y={el.y + (el.sublabel ? -2 : 5)}
          textAnchor="middle"
          fill={pal.text}
          className="text-[16px] font-bold font-mono"
        >
          {el.label}
        </text>
        {el.sublabel && (
          <text x={el.x} y={el.y + 18} textAnchor="middle" fill={pal.text} className="text-[11px] font-medium">
            {el.sublabel}
          </text>
        )}
      </g>
    );
  }

  if (el.kind === 'arrow') {
    const pal = ACCENT_FILL[el.accent];
    const midX = (el.x1 + el.x2) / 2;
    const midY = (el.y1 + el.y2) / 2 - 8;
    return (
      <g ref={groupRef} opacity={opacity}>
        <line
          x1={el.x1}
          y1={el.y1}
          x2={el.x2}
          y2={el.y2}
          stroke={pal.stroke}
          strokeWidth={highlighted ? 4 : 2.5}
          strokeDasharray={el.dashed ? '8 5' : undefined}
          markerEnd="url(#vs25-arrow)"
        />
        {el.label && (
          <text x={midX} y={midY} textAnchor="middle" fill={pal.text} className="text-[12px] font-semibold">
            {el.label}
          </text>
        )}
      </g>
    );
  }

  const maxVal = Math.max(1, ...el.bars.map((b) => b.value));
  const chartW = el.w - 40;
  const chartH = el.h - 72;
  const colW = chartW / el.bars.length;

  return (
    <g ref={groupRef} opacity={opacity}>
      <rect x={el.x} y={el.y} width={el.w} height={el.h} rx={12} fill="#FFFFFF" stroke="#CBD5E1" strokeWidth={1.5} />
      <text x={el.x + 18} y={el.y + 28} fill="#0F172A" className="text-[15px] font-bold">
        {el.title}
      </text>
      {el.bars.map((bar, idx) => {
        const pal = ACCENT_FILL[bar.accent];
        const barH = Math.max(6, (bar.value / maxVal) * chartH);
        const bx = el.x + 20 + idx * colW + colW * 0.2;
        const bw = colW * 0.6;
        const by = el.y + el.h - 28 - barH;
        return (
          <g key={bar.label}>
            <rect x={bx} y={by} width={bw} height={barH} rx={4} fill={pal.stroke} />
            <text x={bx + bw / 2} y={el.y + el.h - 10} textAnchor="middle" fill="#334155" className="text-[11px] font-mono">
              {bar.label}
            </text>
          </g>
        );
      })}
    </g>
  );
}
