import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { ToastNotice } from '../types/finance';

interface ToastStackProps {
  toasts: ToastNotice[];
  onDismiss: (id: string) => void;
}

export const ToastStack: React.FC<ToastStackProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-4 z-50 flex flex-col items-center gap-2 px-4 lg:inset-x-auto lg:right-6 lg:top-6 lg:items-end"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.tone === 'success'
            ? CheckCircle2
            : toast.tone === 'error'
              ? AlertCircle
              : Info;
        const toneClasses =
          toast.tone === 'success'
            ? 'border-emerald-200 bg-emerald-950 text-emerald-50 dark:border-emerald-700/60 dark:bg-emerald-900'
            : toast.tone === 'error'
              ? 'border-rose-200 bg-rose-700 text-white dark:border-rose-700/60 dark:bg-rose-900'
              : 'border-neutral-200 bg-neutral-900 text-white dark:border-neutral-700 dark:bg-neutral-800';

        return (
          <div
            key={toast.id}
            className={`animate-rf-in pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-xl border px-4 py-3 text-sm font-medium shadow-lg ${toneClasses}`}
          >
            <Icon className="h-4.5 w-4.5 shrink-0" />
            <span className="flex-1 leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg opacity-80 transition-opacity hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
