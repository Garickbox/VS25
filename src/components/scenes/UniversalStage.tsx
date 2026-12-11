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
}

export function UniversalStage({
  elements,
  drawnElementIds,
  erasedElementIds,
  elementAnimations,
  highlightTarget,
  spotlightTarget,
  laserPos,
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

      {laserPos && (
        <g ref={laserRef} style={{ pointerEvents: 'none' }}>
          <circle cx={0} cy={0} r={14} fill="rgba(225, 29, 72, 0.22)" />
          <circle cx={0} cy={0} r={5} fill="#E11D48" />
          {laserPos.label && (
            <g transform="translate(14, -18)">
              <rect width={Math.max(80, laserPos.label.length * 8 + 16)} height={24} rx={6} fill="#0F172A" />
              <text x={8} y={16} fill="#FFFFFF" className="text-[11px] font-semibold">
                {laserPos.label}
              </text>
            </g>
          )}
        </g>
      )}
    </svg>
  );
}
