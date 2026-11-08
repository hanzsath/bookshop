import { createContext, useCallback, useContext, useState, ReactNode } from 'react';
import { IconCheck, IconX, IconWarning } from '../icons';

type Tone = 'success' | 'error' | 'info';
interface Toast { id: number; tone: Tone; message: string }

interface Ctx {
  toast: (tone: Tone, message: string) => void;
  success: (m: string) => void;
  error: (m: string) => void;
}

const ToastCtx = createContext<Ctx | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);

  const remove = useCallback((id: number) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback((tone: Tone, message: string) => {
    const id = Date.now() + Math.random();
    setItems((prev) => [...prev, { id, tone, message }]);
    setTimeout(() => remove(id), 4000);
  }, [remove]);

  return (
    <ToastCtx.Provider value={{ toast, success: (m) => toast('success', m), error: (m) => toast('error', m) }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 sm:items-end sm:pr-6">
        {items.map((t) => {
          const tone =
            t.tone === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
            : t.tone === 'error' ? 'border-red-200 bg-red-50 text-red-800'
            : 'border-slate-200 bg-white text-slate-800';
          const Icon = t.tone === 'success' ? IconCheck : t.tone === 'error' ? IconWarning : IconCheck;
          return (
            <div
              key={t.id}
              role={t.tone === 'error' ? 'alert' : 'status'}
              aria-atomic="true"
              className={`pointer-events-auto flex w-full max-w-sm items-start gap-2 rounded-lg border ${tone} px-3 py-2 shadow-pop`}
            >
              <Icon size={16} className="mt-0.5 shrink-0" />
              <div className="flex-1 text-sm">{t.message}</div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => remove(t.id)}
                className="text-current/60 hover:text-current"
              >
                <IconX size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  const v = useContext(ToastCtx);
  if (!v) throw new Error('useToast outside ToastProvider');
  return v;
}
