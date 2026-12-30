import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Capacitor } from '@capacitor/core';
import { CheckCircle2, Download, FileDown, ImageDown, Loader2, Printer, Share2, X } from 'lucide-react';
import {
  exportElementAsImage,
  exportElementAsPdf,
  ExportResult,
  printElement,
  shareElementAsImage,
  shareSavedResult,
  triggerBlobDownload,
} from '../utils/exportMedia';
import { getExportDateTimeStamp } from '../utils/finance';

interface ExportMediaButtonsProps {
  targetRef?: React.RefObject<HTMLElement | null>;
  getTargetElement?: () => HTMLElement | null;
  filenameBase: string;
  title?: string;
  isDark: boolean;
  isBengali?: boolean;
  compact?: boolean;
  onBeforeCapture?: () => Promise<void> | void;
  onAfterCapture?: () => void;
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
  onAfterCapture,
  onNotify,
}) => {
  const [busy, setBusy] = useState<'image' | 'pdf' | 'print' | 'share' | null>(null);
  const [previewResult, setPreviewResult] = useState<ExportResult | null>(null);

  const isNative = Capacitor.isNativePlatform();
  const canShareFiles =
    isNative ||
    (typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function');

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
    const startedAt = getExportDateTimeStamp();
    try {
      const el = await resolveElement();
      if (!el) {
        onNotify(
          isBengali
            ? 'এই অংশটি এখন পাওয়া যায়নি। পেজটি খুলে আবার চেষ্টা করুন।'
            : 'Could not find this section to export. Please try again.',
          'error'
        );
        return;
      }
      const result = await exportElementAsImage({
        element: el,
        filename: `${filenameBase}-${startedAt}.png`,
        isDark,
        title,
      });
      setPreviewResult(result);
      onNotify(
        isBengali
          ? `ছবি সেভ হয়েছে: ${result.location}`
          : `Image saved: ${result.location}`,
        'success'
      );
    } catch (err) {
      console.error('Image export failed:', err);
      onNotify(
        isBengali
          ? 'ছবি সেভ করা যায়নি। আবার চেষ্টা করুন।'
          : 'Could not save image. Please try again.',
        'error'
      );
    } finally {
      onAfterCapture?.();
      setBusy(null);
    }
  };

  const handlePdf = async () => {
    if (busy) return;
    setBusy('pdf');
    const startedAt = getExportDateTimeStamp();
    try {
      const el = await resolveElement();
      if (!el) {
        onNotify(
          isBengali
            ? 'এই অংশটি এখন পাওয়া যায়নি। পেজটি খুলে আবার চেষ্টা করুন।'
            : 'Could not find this section to export. Please try again.',
          'error'
        );
        return;
      }
      const result = await exportElementAsPdf({
        element: el,
        filename: `${filenameBase}-${startedAt}.pdf`,
        isDark,
        title,
      });
      setPreviewResult(result);
      onNotify(
        isBengali
          ? `PDF সেভ হয়েছে: ${result.location}`
          : `PDF saved: ${result.location}`,
        'success'
      );
    } catch (err) {
      console.error('PDF export failed:', err);
      onNotify(
        isBengali
          ? 'PDF সেভ করা যায়নি। আবার চেষ্টা করুন।'
          : 'Could not save PDF. Please try again.',
        'error'
      );
    } finally {
      onAfterCapture?.();
      setBusy(null);
    }
  };

  const handlePrint = async () => {
    if (busy) return;
    setBusy('print');
    const startedAt = getExportDateTimeStamp();
    try {
      const el = await resolveElement();
      if (!el) {
        onNotify(
          isBengali
            ? 'এই অংশটি এখন পাওয়া যায়নি। পেজটি খুলে আবার চেষ্টা করুন।'
            : 'Could not find this section to export. Please try again.',
          'error'
        );
        return;
      }
      const result = await printElement({
        element: el,
        filename: `${filenameBase}-${startedAt}.pdf`,
        isDark,
        title,
      });
      if (result) {
        setPreviewResult(result);
        onNotify(
          isBengali
            ? `PDF সেভ হয়েছে (${result.location})—শেয়ার মেনু থেকে Print বা Open করুন।`
            : `PDF saved (${result.location}). Use Share to print or open.`,
          'success'
        );
      }
    } catch (err) {
      console.error('Print failed:', err);
      onNotify(
        isBengali
          ? 'প্রিন্ট করা যায়নি। PDF ডাউনলোড করে প্রিন্ট করুন।'
          : 'Could not print directly. Please save as PDF to print.',
        'error'
      );
    } finally {
      onAfterCapture?.();
      setBusy(null);
    }
  };

  const handleShare = async () => {
    if (busy) return;
    setBusy('share');
    const startedAt = getExportDateTimeStamp();
    try {
      const el = await resolveElement();
      if (!el) {
        onNotify(
          isBengali
            ? 'এই অংশটি এখন পাওয়া যায়নি। পেজটি খুলে আবার চেষ্টা করুন।'
            : 'Could not find this section to export. Please try again.',
          'error'
        );
        return;
      }
      const shared = await shareElementAsImage({
        element: el,
        filename: `${filenameBase}-${startedAt}.png`,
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
      onAfterCapture?.();
      setBusy(null);
    }
  };

  const handleModalShare = async () => {
    if (!previewResult) return;
    try {
      await shareSavedResult(previewResult, title);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      onNotify(isBengali ? 'শেয়ার করা যায়নি।' : 'Could not share file.', 'error');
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
    <>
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

      {previewResult &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-end justify-center bg-black/65 p-0 sm:items-center sm:p-4"
            onClick={() => setPreviewResult(null)}
            role="dialog"
            aria-modal="true"
          >
            <div
              className="animate-rf-in flex max-h-[88vh] w-full max-w-lg flex-col rounded-t-3xl border border-neutral-200 bg-white shadow-2xl dark:border-neutral-800 dark:bg-[#121D18] sm:rounded-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-neutral-100 p-4 dark:border-neutral-800">
                <div className="flex min-w-0 items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-50">
                      {previewResult.kind === 'pdf'
                        ? isBengali
                          ? 'PDF ফাইল তৈরি ও সেভ হয়েছে!'
                          : 'PDF Saved Successfully!'
                        : isBengali
                          ? 'ছবি (PNG) তৈরি ও সেভ হয়েছে!'
                          : 'Image Saved Successfully!'}
                    </h3>
                    <p className="mt-0.5 break-all font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                      {previewResult.location}
                    </p>
                    <p className="mt-1 text-[11px] leading-snug text-emerald-700 dark:text-emerald-400">
                      {previewResult.isNative
                        ? isBengali
                          ? 'ফোনের Files → Documents → RuhulFinance ফোল্ডারে পাবেন। গ্যালারি বা WhatsApp-এ পাঠাতে নিচের শেয়ার বাটন চাপুন।'
                          : 'Saved in Files → Documents → RuhulFinance. Tap Share below to save to Gallery or send.'
                        : isBengali
                          ? 'ফাইলটি আপনার Downloads ফোল্ডারে সেভ হয়েছে।'
                          : 'Saved to your browser Downloads folder.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewResult(null)}
                  aria-label="Close"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto bg-neutral-100 p-3 dark:bg-[#0A110E]">
                <img
                  src={previewResult.previewDataUrl}
                  alt={previewResult.filename}
                  className="mx-auto w-full rounded-xl border border-neutral-200 shadow-xs dark:border-neutral-800"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-neutral-100 p-3.5 dark:border-neutral-800">
                {!previewResult.isNative && previewResult.blob && (
                  <button
                    type="button"
                    onClick={() => triggerBlobDownload(previewResult.blob!, previewResult.filename)}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-200"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{isBengali ? 'আবার ডাউনলোড' : 'Download Again'}</span>
                  </button>
                )}

                {canShareFiles && (
                  <button
                    type="button"
                    onClick={() => void handleModalShare()}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span>
                      {isBengali
                        ? previewResult.kind === 'pdf'
                          ? 'PDF ওপেন / শেয়ার'
                          : 'গ্যালারি / শেয়ার'
                        : previewResult.kind === 'pdf'
                          ? 'Open / Share PDF'
                          : 'Save to Gallery / Share'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setPreviewResult(null)}
                  className="min-h-[40px] rounded-xl border border-neutral-200 px-3.5 text-xs font-semibold text-neutral-600 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  {isBengali ? 'বন্ধ করুন' : 'Done'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
