import { useMemo } from 'react';
import katex from 'katex';
import type { VideoCue } from '../videoSchema';

function renderTex(tex: string): string {
  try { return katex.renderToString(tex, { throwOnError: false, displayMode: true }); }
  catch { return tex; }
}

interface Props {
  cue: VideoCue;
  activeWordIndex: number;
  chapterTitle: string;
  showSubtitles: boolean;
}

export function SubtitleAndHud({ cue, activeWordIndex, chapterTitle, showSubtitles }: Props) {
  const words = useMemo(() => cue.text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean), [cue.text]);
  const formulaHtml = useMemo(() => (cue.formula ? renderTex(cue.formula.tex) : ''), [cue.formula]);
  const isStudent = cue.speaker === 'student';

  return (
    <>
      {/* Верхняя строка главы + живая телеметрия */}
      <div style={{ position: 'absolute', top: 62, left: 16, right: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, pointerEvents: 'none', flexWrap: 'wrap' }}>
        <div style={{ background: 'rgba(4, 7, 20, 0.72)', border: '1px solid rgba(56, 189, 248, 0.25)', backdropFilter: 'blur(8px)', borderRadius: 10, padding: '6px 12px' }}>
          <div style={{ fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#7dd3fc' }}>Глава</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#f8fafc' }}>{chapterTitle}</div>
        </div>
        {cue.telemetry && cue.telemetry.length > 0 && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {cue.telemetry.map((t) => (
              <div key={t.label} style={{ background: 'rgba(4, 7, 20, 0.76)', border: '1px solid rgba(148, 163, 184, 0.22)', backdropFilter: 'blur(8px)', borderRadius: 10, padding: '6px 10px', minWidth: 78 }}>
                <div style={{ fontSize: 10, color: '#94a3b8' }}>{t.label}</div>
                <div style={{ fontSize: 14, fontWeight: 800, color: '#e2e8f0', fontVariantNumeric: 'tabular-nums' }}>
                  {t.value} <span style={{ fontSize: 10, fontWeight: 500, color: '#7dd3fc' }}>{t.unit ?? ''}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Плавающая формула KaTeX (если нет разбора задачи на доске) */}
      {cue.formula && !cue.boardProblem && (
        <div style={{
          position: 'absolute', right: 18, bottom: showSubtitles ? 172 : 98, maxWidth: 'min(420px, 88vw)',
          background: 'rgba(5, 10, 28, 0.84)', border: '1px solid rgba(56, 189, 248, 0.35)',
          backdropFilter: 'blur(12px)', borderRadius: 14, padding: '10px 16px', pointerEvents: 'none',
          boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
        }}>
          <div style={{ color: '#e0f2fe', fontSize: 18 }} dangerouslySetInnerHTML={{ __html: formulaHtml }} />
          {cue.formula.caption && <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4, textAlign: 'center' }}>{cue.formula.caption}</div>}
        </div>
      )}

      {/* Живые субтитры с подсветкой произносимого слова */}
      {showSubtitles && (
        <div style={{
          position: 'absolute', left: 16, right: 16, bottom: 92, display: 'flex', justifyContent: 'center', pointerEvents: 'none',
        }}>
          <div style={{
            maxWidth: 860, width: '100%', background: 'rgba(4, 7, 20, 0.82)',
            border: `1px solid ${isStudent ? 'rgba(251, 191, 36, 0.4)' : 'rgba(148, 163, 184, 0.22)'}`,
            backdropFilter: 'blur(10px)', borderRadius: 12, padding: '10px 16px',
          }}>
            <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: isStudent ? '#fbbf24' : '#38bdf8', marginBottom: 4 }}>
              {isStudent ? 'Ученик (вопрос из класса)' : 'Учитель'}
            </div>
            <div style={{ fontSize: 14, lineHeight: 1.48, color: '#cbd5e1', maxHeight: 72, overflow: 'hidden' }}>
              {words.slice(Math.max(0, activeWordIndex - 14), Math.max(28, activeWordIndex + 16)).map((w, idx) => {
                const realIdx = Math.max(0, activeWordIndex - 14) + idx;
                const active = realIdx === activeWordIndex;
                const past = realIdx < activeWordIndex;
                return (
                  <span key={`${cue.id}-${realIdx}`} style={{ color: active ? '#ffffff' : past ? '#94a3b8' : '#e2e8f0', fontWeight: active ? 700 : 400, background: active ? 'rgba(56,189,248,0.28)' : 'transparent', borderRadius: 4, padding: active ? '0 3px' : 0 }}>
                    {w}{' '}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
