import { CheckCircle2, Info, AlertCircle, RotateCcw } from 'lucide-react';

export interface ToastMessage {
  id: number;
  text: string;
  tone?: 'info' | 'success' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastProps {
  toast: ToastMessage | null;
}

export function Toast({ toast }: ToastProps) {
  if (!toast) return null;

  const tone = toast.tone ?? 'info';
  const style =
    tone === 'error'
      ? 'bg-red-700 text-white'
      : tone === 'success'
        ? 'bg-teal-800 text-white'
        : 'bg-slate-800 text-white dark:bg-slate-700';

  const Icon =
    tone === 'error' ? AlertCircle : tone === 'success' ? CheckCircle2 : Info;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
      <div
        role="status"
        aria-live="polite"
        className={`pointer-events-auto flex max-w-md items-center gap-2.5 rounded-xl px-4 py-2.5 text-sm font-medium shadow-lg ${style}`}
      >
        <Icon className="h-4 w-4 shrink-0" />
        <span className="leading-snug">{toast.text}</span>
        {toast.actionLabel && toast.onAction && (
          <button
            type="button"
            onClick={toast.onAction}
            className="ml-1 inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-white/20 px-2.5 text-xs font-bold text-white hover:bg-white/30 active:bg-white/35"
          >
            <RotateCcw className="h-3 w-3" />
            <span>{toast.actionLabel}</span>
          </button>
        )}
      </div>
    </div>
  );
}
