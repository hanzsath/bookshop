import { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from 'react';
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
  const timers = useRef(new Map<number, ReturnType<typeof window.setTimeout>>());

  const remove = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) window.clearTimeout(timer);
    timers.current.delete(id);
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => () => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current.clear();
  }, []);

  const toast = useCallback((tone: Tone, message: string) => {
    const id = Date.now() + Math.random();
    setItems((prev) => [...prev, { id, tone, message }]);
    const timer = window.setTimeout(() => {
      timers.current.delete(id);
      remove(id);
    }, 4000);
    timers.current.set(id, timer);
  }, [remove]);

  return (
    <ToastCtx.Provider value={{ toast, success: (m) => toast('success', m), error: (m) => toast('error', m) }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 sm:items-end sm:pr-6">
        {items.map((t) => {
          const tone = `toast-${t.tone}`;
          const Icon = t.tone === 'success' ? IconCheck : t.tone === 'error' ? IconWarning : IconCheck;
          return (
            <div
              key={t.id}
              role={t.tone === 'error' ? 'alert' : 'status'}
              aria-atomic="true"
              className={`app-toast motion-slide-in pointer-events-auto flex w-full max-w-sm items-start gap-2 ${tone}`}
            >
              <Icon size={16} className="mt-0.5 shrink-0" />
              <div className="flex-1 text-sm">{t.message}</div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => remove(t.id)}
                className="toast-dismiss text-current/60 hover:text-current"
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
