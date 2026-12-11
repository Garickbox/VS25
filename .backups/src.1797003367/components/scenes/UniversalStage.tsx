import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import type { StageElement } from '../../engine/elements';
import { StageElementRenderer } from './StageElementRenderer';

interface UniversalStageProps {
  elements: StageElement[];
  drawnElementIds: string[];
  erasedElementIds: string[];
  elementAnimations: Record<string, 'fade' | 'pop' | 'draw'>;
  highlightTarget: string | null;
  spotlightTarget: string | null;
  laserPos: { x: number; y: number; label?: string } | null;
  annotations?: Array<{ id: string; text: string; x: number; y: number }>;
}

export function UniversalStage({
  elements,
  drawnElementIds,
  erasedElementIds,
  elementAnimations,
  highlightTarget,
  spotlightTarget,
  laserPos,
  annotations = [],
}: UniversalStageProps) {
  const laserRef = useRef<SVGGElement>(null);

  useEffect(() => {
    if (!laserPos || !laserRef.current) return;
    gsap.to(laserRef.current, {
      x: laserPos.x,
      y: laserPos.y,
      duration: 0.45,
      ease: 'power2.out',
    });
  }, [laserPos]);

  const visibleElements = elements.filter(
    (el) =>
      !erasedElementIds.includes(el.id) &&
      (el.initiallyVisible || drawnElementIds.includes(el.id))
  );

  return (
    <svg
      viewBox="0 0 960 540"
      className="w-full h-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs"
      role="img"
      aria-label="Интерактивная видео-сцена урока"
    >
      <defs>
        <pattern id="vs25-grid" width="32" height="32" patternUnits="userSpaceOnUse">
          <path d="M 32 0 L 0 0 0 32" fill="none" stroke="rgba(148, 163, 184, 0.14)" strokeWidth="1" />
        </pattern>
        <marker
          id="vs25-arrow"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#0284C7" />
        </marker>
      </defs>

      <rect width="960" height="540" fill="url(#vs25-grid)" />

      {visibleElements.map((el) => {
        const isHighlighted = highlightTarget === el.id || spotlightTarget === el.id;
        const isDimmed = Boolean(spotlightTarget && spotlightTarget !== el.id);
        return (
          <StageElementRenderer
            key={el.id}
            el={el}
            animation={elementAnimations[el.id] ?? 'fade'}
            highlighted={isHighlighted}
            dimmed={isDimmed}
          />
        );
      })}

      {annotations.map((ann) => (
        <g key={ann.id} transform={`translate(${ann.x}, ${ann.y})`}>
          <rect
            x={-8}
            y={-20}
            width={Math.max(120, ann.text.length * 7.5 + 22)}
            height={28}
            rx={8}
            fill="#FEF3C7"
            stroke="#D97706"
            strokeWidth={1.5}
          />
          <text x={4} y={-2} fill="#78350F" className="text-[12px] font-semibold">
            {ann.text}
          </text>
        </g>
      ))}

      {laserPos && (
        <g ref={laserRef} style={{ pointerEvents: 'none' }}>
          <circle cx={0} cy={0} r={16} fill="rgba(225, 29, 72, 0.22)" />
          <circle cx={0} cy={0} r={5} fill="#E11D48" />
          {laserPos.label && (
            <g transform="translate(14, -18)">
              <rect width={Math.max(88, laserPos.label.length * 8 + 18)} height={26} rx={6} fill="#0F172A" />
              <text x={9} y={17} fill="#FFFFFF" className="text-[11px] font-semibold">
                {laserPos.label}
              </text>
            </g>
          )}
        </g>
      )}
    </svg>
  );
}
