import { useEffect, useId, useState } from 'react';
import mermaid from 'mermaid';

interface MermaidDiagramStageProps {
  code: string;
}

mermaid.initialize({
  startOnLoad: false,
  theme: 'dark',
  securityLevel: 'strict',
  fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
});

export function MermaidDiagramStage({ code }: MermaidDiagramStageProps) {
  const uid = useId().replace(/[:]/g, '_');
  const [svgHtml, setSvgHtml] = useState<string>('');
  const [err, setErr] = useState<string>('');

  useEffect(() => {
    let active = true;
    setErr('');
    mermaid
      .render(`vs25_mmd_${uid}`, code)
      .then((res) => {
        if (active) setSvgHtml(res.svg);
      })
      .catch((e) => {
        if (active) setErr(e instanceof Error ? e.message : 'Ошибка схемы');
      });
    return () => {
      active = false;
    };
  }, [code, uid]);

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 p-4">
      {err ? (
        <pre className="text-xs text-slate-300 font-mono whitespace-pre-wrap">{code}</pre>
      ) : (
        <div
          className="flex justify-center [&_svg]:max-w-full [&_svg]:h-auto"
          dangerouslySetInnerHTML={{ __html: svgHtml }}
        />
      )}
    </div>
  );
}
