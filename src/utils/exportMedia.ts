import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { jsPDF as JsPdfInstance } from 'jspdf';
import { getDownloadTimestamp } from './finance';

interface ExportOptions {
  element: HTMLElement;
  filename: string;
  isDark: boolean;
  title?: string;
}

export interface ExportResult {
  kind: 'image' | 'pdf';
  filename: string;
  location: string;
  previewDataUrl: string;
  nativeUri?: string;
  blob?: Blob;
  isNative: boolean;
}

export function sanitizeFilenamePart(value: string): string {
  return value
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .slice(0, 60) || 'item';
}

function getBackgroundColor(isDark: boolean): string {
  return isDark ? '#0A110E' : '#F6F8F7';
}

function getTextColor(isDark: boolean): string {
  return isDark ? '#EDF4F0' : '#0F1F18';
}

function getMutedColor(isDark: boolean): string {
  return isDark ? '#94A3B8' : '#64748B';
}

function getBorderColor(isDark: boolean): string {
  return isDark ? '#1F2F28' : '#DCE5E0';
}

function getFormatDateLabel(): string {
  return new Date().toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

/**
 * Builds a clean, roomy offscreen clone so mobile 360px layouts, Bengali
 * glyphs, flex/grid rows, and Recharts SVGs never collide or overlap in PNG/PDF.
 */
async function captureElementPng({ element, isDark, title }: Omit<ExportOptions, 'filename'>): Promise<string> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const bg = getBackgroundColor(isDark);
  const textColor = getTextColor(isDark);
  const mutedColor = getMutedColor(isDark);
  const borderColor = getBorderColor(isDark);

  // Measure only non-ignored live SVGs so indices match after stripping [data-export-ignore="true"]
  const liveSvgs = Array.from(element.querySelectorAll('svg')).filter(
    (svg) => !svg.closest('[data-export-ignore="true"]')
  );
  const liveSvgSizes = liveSvgs.map((svg) => {
    const rect = svg.getBoundingClientRect();
    return {
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    };
  });

  // Always capture at a spacious minimum width (860px) so metadata and columns sit cleanly on single lines
  const captureContentWidth = Math.max(Math.round(element.getBoundingClientRect().width), 860);
  const outerPad = 28;

  const wrapper = document.createElement('div');
  wrapper.setAttribute('aria-hidden', 'true');
  wrapper.style.position = 'fixed';
  wrapper.style.left = '-12000px';
  wrapper.style.top = '0';
  wrapper.style.width = `${captureContentWidth + outerPad * 2}px`;
  wrapper.style.padding = `${outerPad}px`;
  wrapper.style.boxSizing = 'border-box';
  wrapper.style.backgroundColor = bg;
  wrapper.style.color = textColor;
  wrapper.style.zIndex = '-1';
  wrapper.style.pointerEvents = 'none';
  wrapper.style.overflow = 'visible';
  wrapper.style.fontFamily = getComputedStyle(element).fontFamily || 'sans-serif';

  // Ensure Tailwind dark variant resolves inside the clone if dark mode is active
  if (isDark) {
    wrapper.classList.add('dark');
  }

  // Clean single-row statement header bar (never wraps onto divider line)
  const header = document.createElement('div');
  header.style.display = 'flex';
  header.style.alignItems = 'baseline';
  header.style.justifyContent = 'space-between';
  header.style.gap = '24px';
  header.style.paddingBottom = '16px';
  header.style.marginBottom = '22px';
  header.style.borderBottom = `1px solid ${borderColor}`;
  header.style.width = '100%';
  header.style.boxSizing = 'border-box';

  const brandWrap = document.createElement('div');
  brandWrap.style.display = 'flex';
  brandWrap.style.flexDirection = 'column';
  brandWrap.style.gap = '2px';
  brandWrap.style.minWidth = '0';
  brandWrap.style.flex = '1';

  const brand = document.createElement('div');
  brand.style.fontSize = '19px';
  brand.style.fontWeight = '700';
  brand.style.lineHeight = '1.3';
  brand.style.whiteSpace = 'nowrap';
  brand.style.color = isDark ? '#34D399' : '#065F46';
  brand.style.letterSpacing = '-0.02em';
  brand.textContent = 'Ruhul Finance';
  brandWrap.appendChild(brand);

  if (title && title.trim()) {
    const sub = document.createElement('div');
    sub.style.fontSize = '13px';
    sub.style.fontWeight = '600';
    sub.style.lineHeight = '1.4';
    sub.style.color = textColor;
    sub.style.overflowWrap = 'break-word';
    sub.textContent = title.trim();
    brandWrap.appendChild(sub);
  }

  const dateStamp = document.createElement('div');
  dateStamp.style.fontSize = '12px';
  dateStamp.style.fontWeight = '500';
  dateStamp.style.lineHeight = '1.3';
  dateStamp.style.whiteSpace = 'nowrap';
  dateStamp.style.flexShrink = '0';
  dateStamp.style.color = mutedColor;
  dateStamp.textContent = `Saved ${getFormatDateLabel()}`;

  header.appendChild(brandWrap);
  header.appendChild(dateStamp);
  wrapper.appendChild(header);

  const clone = element.cloneNode(true) as HTMLElement;

  // Strip buttons/filters marked data-export-ignore="true" cleanly from the clone
  clone.querySelectorAll('[data-export-ignore="true"]').forEach((node) => {
    node.remove();
  });

  // Preserve exact Recharts SVG aspect ratios when moving to spacious clone
  const clonedSvgs = Array.from(clone.querySelectorAll('svg'));
  clonedSvgs.forEach((svg, idx) => {
    const size = liveSvgSizes[idx];
    if (!size || size.width <= 0 || size.height <= 0) return;
    // Only lock chart-sized SVGs (skip tiny Lucide icons)
    if (size.width >= 100 || size.height >= 100) {
      svg.setAttribute('width', String(size.width));
      svg.setAttribute('height', String(size.height));
      svg.style.width = `${size.width}px`;
      svg.style.height = `${size.height}px`;
      svg.style.maxWidth = '100%';
      svg.style.display = 'block';
      svg.style.margin = '0 auto';

      const rechartsWrapper = svg.closest('.recharts-wrapper');
      if (rechartsWrapper instanceof HTMLElement) {
        rechartsWrapper.style.width = `${size.width}px`;
        rechartsWrapper.style.height = `${size.height}px`;
        rechartsWrapper.style.margin = '0 auto';
      }
      const responsiveContainer = svg.closest('.recharts-responsive-container');
      if (responsiveContainer instanceof HTMLElement) {
        responsiveContainer.style.minHeight = `${size.height}px`;
        responsiveContainer.style.height = 'auto';
        responsiveContainer.style.overflow = 'visible';
        responsiveContainer.style.display = 'flex';
        responsiveContainer.style.alignItems = 'center';
        responsiveContainer.style.justifyContent = 'center';
      }
    }
  });

  // Reset root animations, transforms, widths, and paddings that cause overlap in foreignObject
  clone.classList.remove('animate-rf-in');
  clone.style.animation = 'none';
  clone.style.transform = 'none';
  clone.style.opacity = '1';
  clone.style.width = '100%';
  clone.style.maxWidth = '100%';
  clone.style.margin = '0';
  clone.style.padding = '0';
  clone.style.paddingBottom = '6px';
  clone.style.boxSizing = 'border-box';
  clone.style.overflow = 'visible';

  // Add subtle safe bottom spacing to prevent clipping last line
  const footer = document.createElement('div');
  footer.style.marginTop = '22px';
  footer.style.paddingTop = '12px';
  footer.style.borderTop = `1px solid ${borderColor}`;
  footer.style.display = 'flex';
  footer.style.justifyContent = 'space-between';
  footer.style.fontSize = '11px';
  footer.style.lineHeight = '1.4';
  footer.style.whiteSpace = 'nowrap';
  footer.style.color = mutedColor;
  footer.textContent = 'Independent SAR & BDT Ledger · Ruhul Finance';

  wrapper.appendChild(clone);
  wrapper.appendChild(footer);
  // Mount BEFORE calling getComputedStyle so real CSS rules apply
  document.body.appendChild(wrapper);

  try {
    clone.querySelectorAll('*').forEach((node) => {
      if (!(node instanceof HTMLElement)) return;
      node.style.boxSizing = 'border-box';
      node.style.animation = 'none';
      node.style.transition = 'none';

      const cls = typeof node.className === 'string' ? node.className : '';

      // Avoid truncating text on wide export canvas so long descriptions stay readable
      if (cls.includes('truncate')) {
        node.style.whiteSpace = 'normal';
        node.style.overflow = 'visible';
        node.style.textOverflow = 'clip';
        node.style.overflowWrap = 'break-word';
      }

      // Ensure inline flex-wrap metadata chips (like currency, date, arrow, "Paid:") do NOT shrink/break mid-word
      if (cls.includes('flex-wrap') && !cls.includes('flex-col')) {
        node.style.rowGap = '6px';
        Array.from(node.children).forEach((child) => {
          if (
            child instanceof HTMLElement &&
            child.tagName.toLowerCase() === 'span' &&
            (child.textContent?.trim().length ?? 0) <= 42
          ) {
            child.style.whiteSpace = 'nowrap';
            child.style.flexShrink = '0';
          }
        });
      }

      // Ensure numeric amounts and badges stay intact on a single line without overlapping siblings
      if (cls.includes('whitespace-nowrap') || cls.includes('tabular-nums')) {
        if (!cls.includes('break-words')) {
          node.style.whiteSpace = 'nowrap';
        }
      }

      // Give Bengali/English headings and paragraphs comfortable vertical breathing room
      const tag = node.tagName.toLowerCase();
      if (tag === 'p' || tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
        const computed = getComputedStyle(node);
        const currentFs = parseFloat(computed.fontSize || '14');
        const currentLh = parseFloat(computed.lineHeight || '0');
        if (!Number.isNaN(currentFs) && currentFs > 0 && (Number.isNaN(currentLh) || currentLh < currentFs * 1.4)) {
          node.style.lineHeight = '1.45';
        }
      }
    });

    // Allow browser layout engine to settle the spacious clone cleanly before rasterizing
    await nextFrame();
    const totalWidth = Math.ceil(wrapper.offsetWidth);
    const totalHeight = Math.ceil(wrapper.scrollHeight);

    const { toPng } = await import('html-to-image');
    return await toPng(wrapper, {
      backgroundColor: bg,
      cacheBust: true,
      pixelRatio: 2,
      width: totalWidth,
      height: totalHeight,
      style: {
        position: 'static',
        left: '0',
        top: '0',
        margin: '0',
        transform: 'none',
      },
    });
  } finally {
    wrapper.remove();
  }
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

function stripDataUrlPrefix(dataUrl: string): string {
  const idx = dataUrl.indexOf(',');
  return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(stripDataUrlPrefix(result));
    };
    reader.onerror = () => reject(new Error('Failed to encode file.'));
    reader.readAsDataURL(blob);
  });
}

async function saveToNativeDevice(
  safeName: string,
  base64Data: string,
  mimeLabel: string
): Promise<{ uri: string; location: string }> {
  const relativePath = `RuhulFinance/${safeName}`;
  const writeRes = await Filesystem.writeFile({
    path: relativePath,
    data: base64Data,
    directory: Directory.Documents,
    recursive: true,
  });

  // Also attempt opening native Share sheet so the user can save to Gallery / open PDF / send immediately
  try {
    await Share.share({
      title: `Ruhul Finance ${mimeLabel}`,
      url: writeRes.uri,
      dialogTitle: mimeLabel === 'PDF' ? 'Save / Open PDF' : 'Save to Gallery / Share Image',
    });
  } catch {
    // Cancelling the share sheet is normal; the file is already saved in Documents/RuhulFinance
  }

  return {
    uri: writeRes.uri,
    location: `Documents/${relativePath}`,
  };
}

export async function shareSavedResult(result: ExportResult, title?: string): Promise<boolean> {
  if (result.isNative && result.nativeUri) {
    await Share.share({
      title: title ? `Ruhul Finance · ${title}` : 'Ruhul Finance',
      url: result.nativeUri,
      dialogTitle: result.kind === 'pdf' ? 'Open / Share PDF' : 'Save to Gallery / Share Image',
    });
    return true;
  }

  const blob = result.blob ?? (await dataUrlToBlob(result.previewDataUrl));
  const mime = result.kind === 'pdf' ? 'application/pdf' : 'image/png';
  const file = new File([blob], result.filename, { type: mime });
  if (typeof navigator !== 'undefined' && navigator.canShare && navigator.canShare({ files: [file] })) {
    await navigator.share({
      title: title ? `Ruhul Finance · ${title}` : 'Ruhul Finance',
      files: [file],
    });
    return true;
  }
  triggerBlobDownload(blob, result.filename);
  return false;
}

export async function exportElementAsImage({ element, filename, isDark, title }: ExportOptions): Promise<ExportResult> {
  const dataUrl = await captureElementPng({ element, isDark, title });
  const safeName = filename.endsWith('.png') ? filename : `${filename}.png`;
  const isNative = Capacitor.isNativePlatform();

  if (isNative) {
    const base64 = stripDataUrlPrefix(dataUrl);
    const saved = await saveToNativeDevice(safeName, base64, 'Image');
    return {
      kind: 'image',
      filename: safeName,
      location: saved.location,
      previewDataUrl: dataUrl,
      nativeUri: saved.uri,
      isNative: true,
    };
  }

  const blob = await dataUrlToBlob(dataUrl);
  triggerBlobDownload(blob, safeName);
  return {
    kind: 'image',
    filename: safeName,
    location: 'Downloads',
    previewDataUrl: dataUrl,
    blob,
    isNative: false,
  };
}

export async function shareElementAsImage({ element, filename, isDark, title }: ExportOptions): Promise<boolean> {
  const dataUrl = await captureElementPng({ element, isDark, title });
  const safeName = filename.endsWith('.png') ? filename : `${filename}.png`;

  if (Capacitor.isNativePlatform()) {
    const relativePath = `RuhulFinance/${safeName}`;
    const writeRes = await Filesystem.writeFile({
      path: relativePath,
      data: stripDataUrlPrefix(dataUrl),
      directory: Directory.Documents,
      recursive: true,
    });
    await Share.share({
      title: title ? `Ruhul Finance · ${title}` : 'Ruhul Finance',
      url: writeRes.uri,
      dialogTitle: 'Save to Gallery / Share Image',
    });
    return true;
  }

  const blob = await dataUrlToBlob(dataUrl);
  const file = new File([blob], safeName, { type: 'image/png' });

  if (typeof navigator !== 'undefined' && navigator.canShare && navigator.canShare({ files: [file] })) {
    await navigator.share({
      title: title ? `Ruhul Finance · ${title}` : 'Ruhul Finance',
      files: [file],
    });
    return true;
  }
  triggerBlobDownload(blob, safeName);
  return false;
}

async function buildPdfFromDataUrl(dataUrl: string, isDark: boolean): Promise<JsPdfInstance> {
  const { jsPDF } = await import('jspdf');
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Could not render image for PDF export.'));
    img.src = dataUrl;
  });

  const imgWidthPx = img.naturalWidth || 1000;
  const imgHeightPx = img.naturalHeight || 1400;
  const pageBgHex = getBackgroundColor(isDark);

  const pdf = new jsPDF({
    orientation: imgWidthPx > imgHeightPx ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 6;
  const usableWidth = pageWidth - margin * 2;
  const usableHeight = pageHeight - margin * 2;

  const paintPageBg = () => {
    pdf.setFillColor(pageBgHex);
    pdf.rect(0, 0, pageWidth, pageHeight, 'F');
  };

  const scaledHeight = (imgHeightPx * usableWidth) / imgWidthPx;

  if (scaledHeight <= usableHeight) {
    paintPageBg();
    pdf.addImage(dataUrl, 'PNG', margin, margin, usableWidth, scaledHeight, undefined, 'FAST');
  } else {
    const pxPerMm = imgWidthPx / usableWidth;
    const stripHeightPx = Math.floor(usableHeight * pxPerMm);
    const totalPages = Math.min(Math.ceil(imgHeightPx / stripHeightPx), 15);

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (ctx) {
      for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
        if (pageIdx > 0) pdf.addPage();
        paintPageBg();

        const sy = pageIdx * stripHeightPx;
        const sh = Math.min(stripHeightPx, imgHeightPx - sy);
        canvas.width = imgWidthPx;
        canvas.height = sh;
        ctx.fillStyle = pageBgHex;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, sy, imgWidthPx, sh, 0, 0, imgWidthPx, sh);

        const sliceUrl = canvas.toDataURL('image/png');
        const sliceHeightMm = sh / pxPerMm;
        pdf.addImage(sliceUrl, 'PNG', margin, margin, usableWidth, sliceHeightMm, undefined, 'FAST');
      }
    } else {
      paintPageBg();
      pdf.addImage(dataUrl, 'PNG', margin, margin, usableWidth, scaledHeight, undefined, 'FAST');
    }
  }

  return pdf;
}

export async function exportElementAsPdf({ element, filename, isDark, title }: ExportOptions): Promise<ExportResult> {
  const dataUrl = await captureElementPng({ element, isDark, title });
  const safeName = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  const pdf = await buildPdfFromDataUrl(dataUrl, isDark);
  const blob = pdf.output('blob');
  const isNative = Capacitor.isNativePlatform();

  if (isNative) {
    const base64 = await blobToBase64(blob);
    const saved = await saveToNativeDevice(safeName, base64, 'PDF');
    return {
      kind: 'pdf',
      filename: safeName,
      location: saved.location,
      previewDataUrl: dataUrl,
      nativeUri: saved.uri,
      isNative: true,
    };
  }

  triggerBlobDownload(blob, safeName);
  return {
    kind: 'pdf',
    filename: safeName,
    location: 'Downloads',
    previewDataUrl: dataUrl,
    blob,
    isNative: false,
  };
}

export async function printElement({
  element,
  filename,
  isDark,
  title,
}: Omit<ExportOptions, 'filename'> & { filename?: string }): Promise<ExportResult | null> {
  // Android WebView (Capacitor) does not support iframe.print(); export PDF & open native Share/Print sheet instead!
  if (Capacitor.isNativePlatform()) {
    return exportElementAsPdf({
      element,
      filename: filename || `ruhul-finance-print-${getDownloadTimestamp()}.pdf`,
      isDark,
      title,
    });
  }

  const dataUrl = await captureElementPng({ element, isDark, title });
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const pageBg = getBackgroundColor(isDark);
  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    iframe.remove();
    throw new Error('Could not open print preview.');
  }

  doc.open();
  doc.write(`<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${(title ? `Ruhul Finance - ${title}` : 'Ruhul Finance').replace(/</g, '&lt;')}</title>
<style>
  @page { size: A4; margin: 8mm; }
  html, body {
    margin: 0;
    padding: 0;
    background: ${pageBg};
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  img {
    display: block;
    width: 100%;
    height: auto;
    max-width: 100%;
  }
</style>
</head>
<body>
  <img id="rf-print-img" alt="Ruhul Finance Statement" src="${dataUrl}" />
</body>
</html>`);
  doc.close();

  const img = doc.getElementById('rf-print-img') as HTMLImageElement | null;
  await new Promise<void>((resolve) => {
    if (!img || img.complete) {
      resolve();
      return;
    }
    img.onload = () => resolve();
    img.onerror = () => resolve();
  });

  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => iframe.remove(), 2000);
    }
  }, 150);

  return null;
}
