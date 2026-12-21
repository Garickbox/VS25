import { X } from 'lucide-react';
import { MathFormula } from '../labs/MathFormula';

interface CollectedNoteItem {
  id: string;
  title: string;
  bullet?: string;
  formula?: string;
}

interface FilmNotebookDrawerProps {
  items: CollectedNoteItem[];
  personalNotes: string;
  onPersonalNotesChange: (v: string) => void;
  onClose: () => void;
}

export function FilmNotebookDrawer({
  items,
  personalNotes,
  onPersonalNotesChange,
  onClose,
}: FilmNotebookDrawerProps) {
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs">
      <div className="h-full w-full max-w-md overflow-y-auto border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Конспект урока</h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Закрыть конспект"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3">
          {items.length === 0 ? (
            <p className="text-xs text-slate-500">
              По мере просмотра сюда автоматически добавятся правила и формулы.
            </p>
          ) : (
            items.map((item) => (
              <div key={item.id} className="border-b border-slate-200 dark:border-slate-800 pb-3 space-y-1.5">
                <div className="text-xs font-semibold text-sky-600 dark:text-sky-400">{item.title}</div>
                {item.bullet && <p className="text-xs leading-relaxed">{item.bullet}</p>}
                {item.formula && (
                  <div className="overflow-x-auto text-sm py-1">
                    <MathFormula latex={item.formula} display />
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Личные заметки (отправятся с уроком в журнал)
          </label>
          <textarea
            rows={5}
            value={personalNotes}
            onChange={(e) => onPersonalNotesChange(e.target.value)}
            placeholder="Запишите пример из жизни или вопрос учителю..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent p-3 text-xs"
          />
        </div>
      </div>
    </div>
  );
}
