import { useState } from 'react';
import { Lock } from 'lucide-react';
import { setTeacherPin, verifyTeacherPin } from '../../services/security';

interface TeacherPinGateProps {
  pinConfigured: boolean;
  onPinConfigured: () => void;
  onUnlocked: () => void;
}

export function TeacherPinGate({
  pinConfigured,
  onPinConfigured,
  onUnlocked,
}: TeacherPinGateProps) {
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const handlePinSubmit = async () => {
    setPinError('');
    try {
      if (!pinConfigured) {
        await setTeacherPin(pinInput);
        onPinConfigured();
        onUnlocked();
        setPinInput('');
        return;
      }
      const res = await verifyTeacherPin(pinInput);
      if (res.ok) {
        onUnlocked();
        setPinInput('');
      } else {
        setPinError(res.error ?? 'Ошибка проверки PIN.');
      }
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Ошибка PIN');
    }
  };

  return (
    <div className="mx-auto max-w-md py-8">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-400">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold">
              {pinConfigured ? 'Вход в режим учителя' : 'Настройка PIN учителя'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {pinConfigured
                ? 'Введите 4-значный PIN (до 5 попыток до блокировки)'
                : 'Задайте 4-значный PIN для защиты публикаций и бэкапов'}
            </p>
          </div>
        </div>

        <input
          type="password"
          inputMode="numeric"
          maxLength={4}
          value={pinInput}
          onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
          placeholder="••••"
          className="w-full min-h-[48px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 text-center font-mono text-2xl tracking-[0.5em] focus:border-sky-600 focus:outline-none"
        />

        {pinError && <p className="text-xs font-medium text-red-600 dark:text-red-400">{pinError}</p>}

        <button
          type="button"
          onClick={handlePinSubmit}
          className="w-full min-h-[44px] rounded-lg bg-sky-600 text-sm font-semibold text-white hover:bg-sky-500"
        >
          {pinConfigured ? 'Разблокировать' : 'Сохранить PIN и войти'}
        </button>
      </div>
    </div>
  );
}
