import { FileUp } from 'lucide-react';
import { parseSourceMaterialText, tryImportFromInfourokUrl } from '../../services/infourokImporter';

interface InfourokImportBoxProps {
  infourokUrl: string;
  sourceText: string;
  sourceStatus: string;
  onUrlChange: (v: string) => void;
  onTextChange: (v: string) => void;
  onStatusChange: (v: string) => void;
  onTitleDetected: (title: string) => void;
}

export function InfourokImportBox({
  infourokUrl,
  sourceText,
  sourceStatus,
  onUrlChange,
  onTextChange,
  onStatusChange,
  onTitleDetected,
}: InfourokImportBoxProps) {
  const handleImportUrl = async () => {
    onStatusChange('');
    try {
      const mat = await tryImportFromInfourokUrl(infourokUrl);
      onTitleDetected(mat.title);
      onTextChange(mat.cleanText);
      onStatusChange(`Импортировано · определений: ${mat.detectedKeyTerms.length} · задач: ${mat.detectedProblemsCount}`);
    } catch (err) {
      onStatusChange(err instanceof Error ? err.message : 'Ошибка импорта');
    }
  };

  const handleParsePaste = () => {
    if (!sourceText.trim()) return;
    const mat = parseSourceMaterialText(sourceText);
    if (mat.title) onTitleDetected(mat.title);
    onStatusChange(`Разобрано · определений: ${mat.detectedKeyTerms.length} · задач: ${mat.detectedProblemsCount}`);
  };

  return (
    <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
      <div className="font-semibold">Импорт материала с Инфоурока</div>
      <div className="flex gap-2">
        <input
          type="url"
          value={infourokUrl}
          onChange={(e) => onUrlChange(e.target.value)}
          placeholder="https://infourok.ru/..."
          className="flex-1 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2.5"
        />
        <button
          type="button"
          onClick={() => void handleImportUrl()}
          className="min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 px-3 font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          Загрузить
        </button>
      </div>
      <textarea
        rows={3}
        value={sourceText}
        onChange={(e) => onTextChange(e.target.value)}
        placeholder="Или вставьте скопированный текст / HTML урока..."
        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent p-2.5"
      />
      {sourceText.trim() && (
        <button
          type="button"
          onClick={handleParsePaste}
          className="inline-flex items-center gap-1.5 text-sky-600 dark:text-sky-400 hover:underline"
        >
          <FileUp className="h-3.5 w-3.5" />
          <span>Выделить определения и задачи</span>
        </button>
      )}
      {sourceStatus && <p className="text-slate-500 dark:text-slate-400">{sourceStatus}</p>}
    </div>
  );
}
