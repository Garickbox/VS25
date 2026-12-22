import { useEffect, useState } from 'react';
import type { VideoTable } from '../videoSchema';

/** Таблица в кадре: строки кликабельны — можно «работать с таблицей» прямо во время фильма. */
export function TableOverlay({ table }: { table: VideoTable }) {
  const [active, setActive] = useState<number | null>(table.highlightRow ?? null);

  useEffect(() => {
    setActive(table.highlightRow ?? null);
  }, [table]);

  const cols = table.columns;
  return (
    <div
      style={{
        position: 'absolute',
        right: 14,
        top: 96,
        width: 'min(370px, calc(100vw - 24px))',
        maxHeight: '58%',
        overflowY: 'auto',
        background: 'rgba(6, 13, 28, 0.94)',
        border: '1px solid rgba(251, 191, 36, 0.45)',
        borderRadius: 16,
        padding: 12,
        boxShadow: '0 14px 40px rgba(0,0,0,0.6)',
        zIndex: 18,
      }}
    >
      <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.09em', color: '#fbbf24', fontWeight: 800 }}>
        Работа с таблицей
      </div>
      {table.title && <div style={{ fontSize: 13, fontWeight: 800, color: '#f8fafc', margin: '4px 0 8px' }}>{table.title}</div>}
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
        <thead>
          <tr>
            {cols.map((c, i) => (
              <th key={i} style={{ textAlign: i === 0 ? 'left' : 'right', padding: '5px 6px', color: '#7dd3fc', borderBottom: '1px solid rgba(56,189,248,0.35)', fontSize: 11 }}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, ri) => {
            const on = active === ri;
            return (
              <tr key={ri} onClick={() => setActive(ri)} style={{ cursor: 'pointer', background: on ? 'rgba(56,189,248,0.16)' : 'transparent' }}>
                {cols.map((_, ci) => (
                  <td key={ci} style={{ padding: '6px', textAlign: ci === 0 ? 'left' : 'right', color: on ? '#fff' : '#cbd5e1', fontWeight: on ? 800 : 500, borderBottom: '1px solid rgba(148,163,184,0.14)' }}>
                    {row[ci] ?? ''}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      <div style={{ fontSize: 10.5, color: '#94a3b8', marginTop: 7, lineHeight: 1.4 }}>
        {table.note || 'Нажмите на строку, чтобы выделить нужное значение.'}
      </div>
    </div>
  );
}
