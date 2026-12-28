import { CircleAlert, CircleCheck } from 'lucide-react';
import { createContext, use, useCallback, useState, type ReactNode } from 'react';

type Tone = 'success' | 'error';
type ShowToast = (message: string, tone?: Tone) => void;

const ToastContext = createContext<ShowToast>(() => {});
export const useToast = () => use(ToastContext);

let nextId = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; message: string; tone: Tone }[]>([]);

  const show = useCallback<ShowToast>((message, tone = 'success') => {
    const id = nextId++;
    setToasts((current) => [...current.slice(-2), { id, message, tone }]);
    window.setTimeout(
      () => setToasts((current) => current.filter((toast) => toast.id !== id)),
      tone === 'error' ? 8000 : 4000,
    );
  }, []);

  return (
    <ToastContext value={show}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-center gap-2"
        role="status"
        aria-live="polite"
      >
        {toasts.map(({ id, message, tone }) => (
          <p
            key={id}
            className="bg-tertiary text-on-tertiary flex max-w-md items-center gap-2.5 rounded-md px-4 py-3 shadow-lg"
          >
            {tone === 'success' ? (
              <CircleCheck className="size-5 shrink-0 text-green-400" aria-hidden="true" />
            ) : (
              <CircleAlert className="size-5 shrink-0 text-red-300" aria-hidden="true" />
            )}
            {message}
          </p>
        ))}
      </div>
    </ToastContext>
  );
}
