import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Clear any stale dev-mode Service Worker registered by older builds (fixes blank preview screens)
if (import.meta.env.DEV && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((regs) => {
    for (const reg of regs) {
      void reg.unregister();
    }
  }).catch(() => {});
  if ('caches' in window) {
    caches.keys().then((keys) => {
      for (const key of keys) {
        void caches.delete(key);
      }
    }).catch(() => {});
  }
}

interface ErrorBoundaryState {
  error: Error | null;
}

class RootErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[#F6F8F7] px-6 text-center text-[#0F1F18] dark:bg-[#0A110E] dark:text-[#EDF4F0]">
          <h1 className="text-lg font-bold text-emerald-800 dark:text-emerald-400">
            Ruhul Finance
          </h1>
          <p className="mt-2 max-w-sm text-sm text-neutral-600 dark:text-neutral-300">
            লোড করতে সমস্যা হয়েছে। নিচের বাটনে চাপ দিয়ে আবার চেষ্টা করুন।
          </p>
          <p className="mt-2 max-w-sm break-words font-mono text-[11px] text-rose-600 dark:text-rose-400">
            {this.state.error.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            আবার লোড করুন
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <RootErrorBoundary>
    <App />
  </RootErrorBoundary>
);
