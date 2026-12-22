import React, { useState } from 'react';
import { FileDown, ImageDown, Loader2, Printer, Share2 } from 'lucide-react';
import {
  exportElementAsImage,
  exportElementAsPdf,
  printElement,
  shareElementAsImage,
} from '../utils/exportMedia';
import { getTodayIso } from '../utils/finance';

interface ExportMediaButtonsProps {
  targetRef?: React.RefObject<HTMLElement | null>;
  getTargetElement?: () => HTMLElement | null;
  filenameBase: string;
  title?: string;
  isDark: boolean;
  isBengali?: boolean;
  compact?: boolean;
  onBeforeCapture?: () => Promise<void> | void;
  onNotify: (msg: string, tone: 'success' | 'error' | 'info') => void;
}

export const ExportMediaButtons: React.FC<ExportMediaButtonsProps> = ({
  targetRef,
  getTargetElement,
  filenameBase,
  title,
  isDark,
  isBengali = false,
  compact = false,
  onBeforeCapture,
  onNotify,
}) => {
  const [busy, setBusy] = useState<'image' | 'pdf' | 'print' | 'share' | null>(null);

  const canShareFiles =
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function';

  const resolveElement = async (): Promise<HTMLElement | null> => {
    if (onBeforeCapture) {
      await onBeforeCapture();
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );
    }
    return getTargetElement ? getTargetElement() : targetRef?.current ?? null;
  };

  const handleImage = async () => {
    if (busy) return;
    setBusy('image');
    try {
      const el = await resolveElement();
      if (!el) return;
      await exportElementAsImage({
        element: el,
        filename: `${filenameBase}-${getTodayIso()}.png`,
        isDark,
        title,
      });
      onNotify(
        isBengali
          ? 'ছবি (PNG) ডাউনলোড হয়েছে—গ্যালারি বা Downloads চেক করুন।'
          : 'Image (PNG) saved to Downloads / Gallery.',
        'success'
      );
    } catch (err) {
      console.error('Image export failed:', err);
      onNotify(
        isBengali ? 'ছবি সেভ করা যায়নি। আবার চেষ্টা করুন।' : 'Could not save image. Please try again.',
        'error'
      );
    } finally {
      setBusy(null);
    }
  };

  const handlePdf = async () => {
    if (busy) return;
    setBusy('pdf');
    try {
      const el = await resolveElement();
      if (!el) return;
      await exportElementAsPdf({
        element: el,
        filename: `${filenameBase}-${getTodayIso()}.pdf`,
        isDark,
        title,
      });
      onNotify(
        isBengali ? 'PDF ফাইল সেভ হয়েছে—Downloads ফোল্ডারে পাবেন।' : 'PDF report saved to Downloads.',
        'success'
      );
    } catch (err) {
      console.error('PDF export failed:', err);
      onNotify(
        isBengali ? 'PDF সেভ করা যায়নি। আবার চেষ্টা করুন।' : 'Could not save PDF. Please try again.',
        'error'
      );
    } finally {
      setBusy(null);
    }
  };

  const handlePrint = async () => {
    if (busy) return;
    setBusy('print');
    try {
      const el = await resolveElement();
      if (!el) return;
      await printElement({
        element: el,
        isDark,
        title,
      });
    } catch (err) {
      console.error('Print failed:', err);
      onNotify(
        isBengali ? 'প্রিন্ট করা যায়নি। PDF ডাউনলোড করে প্রিন্ট করুন।' : 'Could not print directly. Please save as PDF to print.',
        'error'
      );
    } finally {
      setBusy(null);
    }
  };

  const handleShare = async () => {
    if (busy) return;
    setBusy('share');
    try {
      const el = await resolveElement();
      if (!el) return;
      const shared = await shareElementAsImage({
        element: el,
        filename: `${filenameBase}-${getTodayIso()}.png`,
        isDark,
        title,
      });
      if (!shared) {
        onNotify(isBengali ? 'ছবি (PNG) ডাউনলোড হয়েছে।' : 'Image (PNG) saved.', 'success');
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      onNotify(isBengali ? 'শেয়ার করা যায়নি।' : 'Could not share image.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const btnClass = compact
    ? 'flex min-h-[32px] items-center gap-1 rounded-lg border border-neutral-200 bg-neutral-50/80 px-2 text-[11px] font-semibold text-neutral-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 disabled:opacity-60 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-200 dark:hover:border-emerald-800 dark:hover:bg-emerald-950/40 whitespace-nowrap'
    : 'flex min-h-[38px] items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 text-xs font-semibold text-neutral-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50/50 hover:text-emerald-800 disabled:opacity-60 dark:border-neutral-700 dark:bg-[#121D18] dark:text-neutral-200 dark:hover:border-emerald-800 dark:hover:bg-emerald-950/40 whitespace-nowrap';

  const iconBtnClass = compact
    ? 'flex h-[32px] w-[32px] items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50/80 text-neutral-600 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 disabled:opacity-60 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-300 dark:hover:border-emerald-800'
    : 'flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-neutral-200 bg-white text-neutral-600 transition-colors hover:border-emerald-300 hover:bg-emerald-50/50 hover:text-emerald-800 disabled:opacity-60 dark:border-neutral-700 dark:bg-[#121D18] dark:text-neutral-300 dark:hover:border-emerald-800';

  const iconSize = compact ? 'h-3 w-3' : 'h-3.5 w-3.5';

  return (
    <div data-export-ignore="true" className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={() => void handleImage()}
        disabled={busy !== null}
        title={isBengali ? 'ছবি (PNG) সেভ' : 'Save Image (PNG)'}
        className={btnClass}
      >
        {busy === 'image' ? (
          <Loader2 className={`${iconSize} animate-spin text-emerald-700`} />
        ) : (
          <ImageDown className={`${iconSize} text-emerald-700 dark:text-emerald-400`} />
        )}
        <span>{compact ? 'PNG' : isBengali ? 'ছবি সেভ' : 'Image'}</span>
      </button>

      <button
        type="button"
        onClick={() => void handlePdf()}
        disabled={busy !== null}
        title={isBengali ? 'PDF সেভ' : 'Save PDF'}
        className={btnClass}
      >
        {busy === 'pdf' ? (
          <Loader2 className={`${iconSize} animate-spin text-emerald-700`} />
        ) : (
          <FileDown className={`${iconSize} text-rose-600 dark:text-rose-400`} />
        )}
        <span>PDF</span>
      </button>

      <button
        type="button"
        onClick={() => void handlePrint()}
        disabled={busy !== null}
        title={isBengali ? 'প্রিন্ট করুন' : 'Print'}
        aria-label={isBengali ? 'প্রিন্ট করুন' : 'Print'}
        className={compact ? iconBtnClass : btnClass}
      >
        {busy === 'print' ? (
          <Loader2 className={`${iconSize} animate-spin text-sky-700`} />
        ) : (
          <Printer className={`${iconSize} text-sky-700 dark:text-sky-400`} />
        )}
        {!compact && <span>{isBengali ? 'প্রিন্ট' : 'Print'}</span>}
      </button>

      {canShareFiles && (
        <button
          type="button"
          onClick={() => void handleShare()}
          disabled={busy !== null}
          title={isBengali ? 'শেয়ার / গ্যালারি' : 'Share / Save'}
          aria-label={isBengali ? 'শেয়ার' : 'Share'}
          className={iconBtnClass}
        >
          {busy === 'share' ? (
            <Loader2 className={`${iconSize} animate-spin`} />
          ) : (
            <Share2 className={iconSize} />
          )}
        </button>
      )}
    </div>
  );
};
