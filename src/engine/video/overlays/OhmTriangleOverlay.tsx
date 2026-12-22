import { useEffect, useState } from 'react';
import katex from 'katex';

export type OhmTriangleMode = 'overview' | 'findI' | 'findU' | 'findR';

function texHtml(tex: string): string {
  try {
    return katex.renderToString(tex, { throwOnError: false, displayMode: false });
  } catch {
    return tex;
  }
}

const MODE_INFO: Record<OhmTriangleMode, { title: string; rule: string; tex: string; covered: 'U' | 'I' | 'R' | null }> = {
  overview: {
    title: 'Треугольник Ома (нажми любую букву!)',
    rule: 'Закрой пальцем ту величину, которую нужно найти: соседи по низу — умножаем, верхнюю на нижнюю — делим.',
    tex: 'U = I \\cdot R \\quad | \\quad I = \\frac{U}{R} \\quad | \\quad R = \\frac{U}{I}',
    covered: null,
  },
  findI: {
    title: 'Ищем силу тока I',
    rule: 'Закрываем I → сверху остаётся U, снизу R → делим напряжение на сопротивление.',
    tex: 'I = \\frac{U}{R}',
    covered: 'I',
  },
  findU: {
    title: 'Ищем напряжение U',
    rule: 'Закрываем U → внизу рядом стоят I и R → перемножаем силу тока и сопротивление.',
    tex: 'U = I \\cdot R',
    covered: 'U',
  },
  findR: {
    title: 'Ищем сопротивление R',
    rule: 'Закрываем R → сверху остаётся U, снизу I → делим напряжение на силу тока.',
    tex: 'R = \\frac{U}{I}',
    covered: 'R',
  },
};

export function OhmTriangleOverlay({
  mode,
  caption,
}: {
  mode: OhmTriangleMode;
  caption?: string;
}) {
  const [localMode, setLocalMode] = useState<OhmTriangleMode>(mode);
  useEffect(() => {
    setLocalMode(mode);
  }, [mode]);

  const info = MODE_INFO[localMode];
  const cov = info.covered;

  return (
    <div
      style={{
        position: 'absolute',
        left: 16,
        top: 112,
        width: 'min(340px, 90vw)',
        background: 'rgba(6, 13, 28, 0.94)',
        border: '1px solid rgba(56, 189, 248, 0.45)',
        borderRadius: 16,
        padding: 14,
        boxShadow: '0 14px 40px rgba(0,0,0,0.58)',
        zIndex: 20,
      }}
    >
      <div style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.09em', color: '#7dd3fc' }}>
        Наглядная схема · Закон Ома
      </div>
      <div style={{ fontSize: 14, fontWeight: 800, color: '#f8fafc', marginTop: 3 }}>
        {info.title}
      </div>

      <svg
        viewBox="0 0 260 225"
        style={{ width: '100%', height: 'auto', marginTop: 8, display: 'block', userSelect: 'none' }}
        aria-label="Треугольник Ома"
      >
        {/* Outer triangle */}
        <polygon
          points="130,14 14,210 246,210"
          fill="#0f1d36"
          stroke="#38bdf8"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        {/* Horizontal division line (fraction bar!) */}
        <line x1="68" y1="118" x2="192" y2="118" stroke="#fbbf24" strokeWidth="4" strokeLinecap="round" />
        {/* Vertical division line (multiply dot!) */}
        <line x1="130" y1="118" x2="130" y2="210" stroke="#34d399" strokeWidth="3.5" strokeLinecap="round" />
        {/* Operation hints */}
        <text x="130" y="110" textAnchor="middle" fill="#fbbf24" fontSize="13" fontWeight="800">
          ÷ (черта дроби)
        </text>
        <circle cx="130" cy="166" r="6" fill="#34d399" />

        {/* Clickable top region: U */}
        <g onClick={() => setLocalMode(localMode === 'findU' ? 'overview' : 'findU')} style={{ cursor: 'pointer' }}>
          <circle
            cx="130"
            cy="74"
            r="30"
            fill={cov === 'U' ? 'rgba(251, 191, 36, 0.22)' : 'rgba(56, 189, 248, 0.14)'}
            stroke={cov === 'U' ? '#fbbf24' : '#38bdf8'}
            strokeWidth={cov === 'U' ? 3.5 : 2}
            strokeDasharray={cov === 'U' ? '6 4' : undefined}
          />
          <text
            x="130"
            y="84"
            textAnchor="middle"
            fill={cov === 'U' ? '#fde68a' : '#f8fafc'}
            fontSize="36"
            fontWeight="900"
            opacity={cov === 'U' ? 0.38 : 1}
          >
            U
          </text>
          {cov === 'U' && (
            <text x="130" y="79" textAnchor="middle" fill="#fbbf24" fontSize="11" fontWeight="900">
              ЗАКРЫЛИ
            </text>
          )}
        </g>

        {/* Clickable bottom-left region: I */}
        <g onClick={() => setLocalMode(localMode === 'findI' ? 'overview' : 'findI')} style={{ cursor: 'pointer' }}>
          <circle
            cx="84"
            cy="168"
            r="30"
            fill={cov === 'I' ? 'rgba(251, 191, 36, 0.22)' : 'rgba(56, 189, 248, 0.14)'}
            stroke={cov === 'I' ? '#fbbf24' : '#38bdf8'}
            strokeWidth={cov === 'I' ? 3.5 : 2}
            strokeDasharray={cov === 'I' ? '6 4' : undefined}
          />
          <text
            x="84"
            y="178"
            textAnchor="middle"
            fill={cov === 'I' ? '#fde68a' : '#38bdf8'}
            fontSize="36"
            fontWeight="900"
            opacity={cov === 'I' ? 0.38 : 1}
          >
            I
          </text>
          {cov === 'I' && (
            <text x="84" y="173" textAnchor="middle" fill="#fbbf24" fontSize="11" fontWeight="900">
              ЗАКРЫЛИ
            </text>
          )}
        </g>

        {/* Clickable bottom-right region: R */}
        <g onClick={() => setLocalMode(localMode === 'findR' ? 'overview' : 'findR')} style={{ cursor: 'pointer' }}>
          <circle
            cx="176"
            cy="168"
            r="30"
            fill={cov === 'R' ? 'rgba(251, 191, 36, 0.22)' : 'rgba(52, 211, 153, 0.14)'}
            stroke={cov === 'R' ? '#fbbf24' : '#34d399'}
            strokeWidth={cov === 'R' ? 3.5 : 2}
            strokeDasharray={cov === 'R' ? '6 4' : undefined}
          />
          <text
            x="176"
            y="178"
            textAnchor="middle"
            fill={cov === 'R' ? '#fde68a' : '#34d399'}
            fontSize="36"
            fontWeight="900"
            opacity={cov === 'R' ? 0.38 : 1}
          >
            R
          </text>
          {cov === 'R' && (
            <text x="176" y="173" textAnchor="middle" fill="#fbbf24" fontSize="11" fontWeight="900">
              ЗАКРЫЛИ
            </text>
          )}
        </g>
      </svg>

      {/* Active formula result box */}
      <div
        style={{
          marginTop: 8,
          padding: '8px 10px',
          borderRadius: 10,
          background: 'rgba(15, 29, 54, 0.96)',
          border: '1px solid rgba(52, 211, 153, 0.45)',
          textAlign: 'center',
          color: '#e0f2fe',
          fontSize: localMode === 'overview' ? 14 : 20,
        }}
        dangerouslySetInnerHTML={{ __html: texHtml(info.tex) }}
      />
      <div style={{ fontSize: 11.5, color: '#cbd5e1', lineHeight: 1.42, marginTop: 7 }}>
        {caption && localMode === mode ? caption : info.rule}
      </div>
    </div>
  );
}
