import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { jsPDF as JsPdfInstance } from 'jspdf';
import { getExportDateTimeStamp } from './finance';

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

/**
 * Produces a filesystem-safe filename fragment that preserves Bengali/Unicode
 * category names while stripping reserved characters, spaces, and punctuation.
 */
export function sanitizeFilenamePart(value: string): string {
  const cleaned = value
    .trim()
    .replace(/[^\p{L}\p{M}\p{N}_+-]+/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 72);
  return cleaned || 'statement';
}

function toAsciiFallbackName(filename: string): string {
  const dotIdx = filename.lastIndexOf('.');
  const ext = dotIdx >= 0 ? filename.slice(dotIdx) : '';
  const stem = dotIdx >= 0 ? filename.slice(0, dotIdx) : filename;
  const ascii = stem
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  return `${ascii || `ruhul-finance-${getExportDateTimeStamp()}`}${ext}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getBackgroundColor(isDark: boolean): string {
  return isDark ? '#0A110E' : '#F4F7F5';
}

function getCardBackgroundColor(isDark: boolean): string {
  return isDark ? '#121D18' : '#FFFFFF';
}

function getZebraRowColor(isDark: boolean): string {
  return isDark ? '#17251F' : '#F3F7F5';
}

function getTextColor(isDark: boolean): string {
  return isDark ? '#EDF4F0' : '#0F1F18';
}

function getMutedColor(isDark: boolean): string {
  return isDark ? '#94A3B8' : '#64748B';
}

function getBorderColor(isDark: boolean): string {
  return isDark ? '#253830' : '#CBD8D1';
}

function getAmountCellBg(isDark: boolean): string {
  return isDark ? 'rgba(16, 185, 129, 0.08)' : 'rgba(5, 150, 105, 0.05)';
}

function getFormatDateLabel(): string {
  return new Date().toLocaleString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function isNearSolidRow(
  ctx: CanvasRenderingContext2D,
  width: number,
  y: number,
  bgTargets: Array<[number, number, number]>
): boolean {
  const rowData = ctx.getImageData(0, y, width, 1).data;
  const step = Math.max(1, Math.floor(width / 64));
  let matched = 0;
  let sampled = 0;
  for (let x = 0; x < width; x += step) {
    const idx = x * 4;
    const r = rowData[idx];
    const g = rowData[idx + 1];
    const b = rowData[idx + 2];
    sampled += 1;
    const close = bgTargets.some(
      ([tr, tg, tb]) =>
        Math.abs(r - tr) <= 18 && Math.abs(g - tg) <= 18 && Math.abs(b - tb) <= 18
    );
    if (close) matched += 1;
  }
  return sampled > 0 && matched / sampled >= 0.96;
}

/**
 * Adds crisp cell borders, alternating zebra backgrounds, and a distinct
 * shaded amount cell on every exported row so name/note and amount stay
 * tightly paired and effortless to read on mobile.
 */
function enhanceExportRow(
  row: HTMLElement,
  index: number,
  isDark: boolean,
  cardBg: string,
  zebraBg: string,
  borderColor: string,
  amountBg: string
) {
  if (row.dataset.rfExportEnhanced === '1') return;
  row.dataset.rfExportEnhanced = '1';

  const children = Array.from(row.children).filter(
    (child): child is HTMLElement =>
      child instanceof HTMLElement && child.dataset.exportIgnore !== 'true'
  );
  if (children.length !== 2) return;

  const [leftEl, rightEl] = children;

  row.style.display = 'flex';
  row.style.alignItems = 'center';
  row.style.justifyContent = 'space-between';
  row.style.gap = '10px';
  row.style.width = '100%';
  row.style.boxSizing = 'border-box';
  row.style.backgroundColor = index % 2 === 0 ? cardBg : zebraBg;
  row.style.border = `1px solid ${borderColor}`;
  row.style.borderRadius = '8px';
  row.style.padding = '8px 10px';
  row.style.marginBottom = '5px';
  row.style.minHeight = '0';

  // Left cell (Name + Meta + Notes)
  leftEl.style.minWidth = '0';
  leftEl.style.flex = '1 1 auto';
  leftEl.style.paddingRight = '4px';

  // Right cell (Amount clearly boxed & aligned)
  rightEl.style.flex = '0 0 auto';
  rightEl.style.minWidth = '92px';
  rightEl.style.maxWidth = '170px';
  rightEl.style.textAlign = 'right';
  rightEl.style.paddingLeft = '10px';
  rightEl.style.paddingRight = '8px';
  rightEl.style.paddingTop = '4px';
  rightEl.style.paddingBottom = '4px';
  rightEl.style.borderLeft = `1.5px solid ${isDark ? '#2E4C3F' : '#B7CFC3'}`;
  rightEl.style.backgroundColor = amountBg;
  rightEl.style.borderRadius = '5px';
  rightEl.style.display = 'flex';
  rightEl.style.flexDirection = 'column';
  rightEl.style.alignItems = 'flex-end';
  rightEl.style.justifyContent = 'center';

  // Hide chevron arrows on static exported rows so amount sits cleanly inside cell
  rightEl.querySelectorAll('svg').forEach((svg) => {
    const rectW = Number(svg.getAttribute('width') || 0);
    if (rectW < 60) {
      (svg as SVGElement).style.display = 'none';
    }
  });
}

/**
 * Builds a clean, mobile-friendly offscreen clone (560px content width) with
 * crisp boxed rows, zebra shading, and a distinct shaded amount column.
 * Includes automatic canvas-size clamping and font-safe retry so PNG/PDF exports
 * succeed reliably on Android Chrome, iOS Safari, and Capacitor WebView.
 */
async function captureElementPng({
  element,
  isDark,
  title,
}: Omit<ExportOptions, 'filename'>): Promise<string> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise<void>((resolve) => window.setTimeout(resolve, 1200)),
      ]);
    } catch {
      // Proceed even if font readiness fails offline
    }
  }

  const bg = getBackgroundColor(isDark);
  const cardBg = getCardBackgroundColor(isDark);
  const zebraBg = getZebraRowColor(isDark);
  const textColor = getTextColor(isDark);
  const mutedColor = getMutedColor(isDark);
  const borderColor = getBorderColor(isDark);
  const amountBg = getAmountCellBg(isDark);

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

  // Mobile-first crisp width: 560px keeps text large on phones and keeps Name/Note close to Amount!
  const captureContentWidth = 560;
  const outerPad = 18;

  const wrapper = document.createElement('div');
  wrapper.setAttribute('aria-hidden', 'true');
  wrapper.style.position = 'fixed';
  wrapper.style.left = '-10000px';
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

  if (isDark) {
    wrapper.classList.add('dark');
  }

  // Clean compact statement header
  const header = document.createElement('div');
  header.style.display = 'flex';
  header.style.alignItems = 'flex-start';
  header.style.justifyContent = 'space-between';
  header.style.gap = '12px';
  header.style.paddingBottom = '12px';
  header.style.marginBottom = '14px';
  header.style.borderBottom = `2px solid ${isDark ? '#254236' : '#065F46'}`;
  header.style.width = '100%';
  header.style.boxSizing = 'border-box';

  const brandWrap = document.createElement('div');
  brandWrap.style.display = 'flex';
  brandWrap.style.flexDirection = 'column';
  brandWrap.style.gap = '2px';
  brandWrap.style.minWidth = '0';
  brandWrap.style.flex = '1';

  const brand = document.createElement('div');
  brand.style.fontSize = '18px';
  brand.style.fontWeight = '800';
  brand.style.lineHeight = '1.25';
  brand.style.color = isDark ? '#34D399' : '#065F46';
  brand.style.letterSpacing = '-0.02em';
  brand.textContent = 'Ruhul Finance';
  brandWrap.appendChild(brand);

  if (title && title.trim()) {
    const sub = document.createElement('div');
    sub.style.fontSize = '13px';
    sub.style.fontWeight = '600';
    sub.style.lineHeight = '1.35';
    sub.style.color = textColor;
    sub.style.overflowWrap = 'break-word';
    sub.textContent = title.trim();
    brandWrap.appendChild(sub);
  }

  const dateStamp = document.createElement('div');
  dateStamp.style.fontSize = '10.5px';
  dateStamp.style.fontWeight = '600';
  dateStamp.style.lineHeight = '1.35';
  dateStamp.style.whiteSpace = 'nowrap';
  dateStamp.style.flexShrink = '0';
  dateStamp.style.padding = '3px 8px';
  dateStamp.style.borderRadius = '6px';
  dateStamp.style.border = `1px solid ${borderColor}`;
  dateStamp.style.backgroundColor = cardBg;
  dateStamp.style.color = mutedColor;
  dateStamp.textContent = getFormatDateLabel();

  header.appendChild(brandWrap);
  header.appendChild(dateStamp);
  wrapper.appendChild(header);

  const clone = element.cloneNode(true) as HTMLElement;

  // Strip buttons/filters/action icons marked data-export-ignore="true"
  clone.querySelectorAll('[data-export-ignore="true"]').forEach((node) => {
    node.remove();
  });

  // Preserve chart SVG sizes cleanly within the 560px mobile-friendly canvas
  const clonedSvgs = Array.from(clone.querySelectorAll('svg'));
  clonedSvgs.forEach((svg, idx) => {
    const size = liveSvgSizes[idx];
    if (!size || size.width <= 0 || size.height <= 0) return;
    if (size.width >= 100 || size.height >= 100) {
      const maxChartW = captureContentWidth - 40;
      const scale = size.width > maxChartW ? maxChartW / size.width : 1;
      const drawW = Math.round(size.width * scale);
      const drawH = Math.round(size.height * scale);

      svg.setAttribute('width', String(drawW));
      svg.setAttribute('height', String(drawH));
      svg.style.width = `${drawW}px`;
      svg.style.height = `${drawH}px`;
      svg.style.maxWidth = '100%';
      svg.style.display = 'block';
      svg.style.margin = '0 auto';

      const rechartsWrapper = svg.closest('.recharts-wrapper');
      if (rechartsWrapper instanceof HTMLElement) {
        rechartsWrapper.style.width = `${drawW}px`;
        rechartsWrapper.style.height = `${drawH}px`;
        rechartsWrapper.style.margin = '0 auto';
      }
      const responsiveContainer = svg.closest('.recharts-responsive-container');
      if (responsiveContainer instanceof HTMLElement) {
        responsiveContainer.style.minHeight = `${drawH}px`;
        responsiveContainer.style.height = 'auto';
        responsiveContainer.style.overflow = 'visible';
        responsiveContainer.style.display = 'flex';
        responsiveContainer.style.alignItems = 'center';
        responsiveContainer.style.justifyContent = 'center';
      }
    }
  });

  // Reset root animation, overflow, max-height, and scrolling constraints (fixes modal clipping!)
  clone.classList.remove('animate-rf-in');
  clone.style.animation = 'none';
  clone.style.transform = 'none';
  clone.style.opacity = '1';
  clone.style.width = '100%';
  clone.style.maxWidth = '100%';
  clone.style.maxHeight = 'none';
  clone.style.height = 'auto';
  clone.style.margin = '0';
  clone.style.padding = '0';
  clone.style.paddingBottom = '6px';
  clone.style.boxSizing = 'border-box';
  clone.style.overflow = 'visible';

  const footer = document.createElement('div');
  footer.style.marginTop = '16px';
  footer.style.paddingTop = '10px';
  footer.style.borderTop = `1px solid ${borderColor}`;
  footer.style.display = 'flex';
  footer.style.justifyContent = 'space-between';
  footer.style.alignItems = 'center';
  footer.style.fontSize = '10px';
  footer.style.lineHeight = '1.4';
  footer.style.color = mutedColor;
  footer.textContent = 'Ruhul Finance';

  wrapper.appendChild(clone);
  wrapper.appendChild(footer);
  document.body.appendChild(wrapper);

  try {
    // 1. Clean up general layout, scrolling, truncation, and typography
    clone.querySelectorAll('*').forEach((node) => {
      if (!(node instanceof HTMLElement)) return;
      node.style.boxSizing = 'border-box';
      node.style.animation = 'none';
      node.style.transition = 'none';

      const cls = typeof node.className === 'string' ? node.className : '';

      // Prevent nested scroll containers or max-heights from clipping content
      if (
        cls.includes('overflow-y-auto') ||
        cls.includes('overflow-x-auto') ||
        cls.includes('overflow-hidden') ||
        cls.includes('max-h-')
      ) {
        if (!cls.includes('rounded-full')) {
          node.style.overflow = 'visible';
          node.style.maxHeight = 'none';
        }
      }

      // Avoid truncating names/descriptions in exported files so full reason/note stays readable
      if (cls.includes('truncate')) {
        node.style.whiteSpace = 'normal';
        node.style.overflow = 'visible';
        node.style.textOverflow = 'clip';
        node.style.overflowWrap = 'break-word';
      }

      // Collapse wide desktop multi-column xl/lg card grids into mobile-readable single column
      if (cls.includes('xl:grid-cols-12') || cls.includes('xl:grid-cols-2') || cls.includes('lg:grid-cols-2')) {
        node.style.display = 'grid';
        node.style.gridTemplateColumns = 'minmax(0, 1fr)';
        node.style.gap = '14px';
      }

      // Keep inline metadata chips intact
      if (cls.includes('flex-wrap') && !cls.includes('flex-col')) {
        node.style.rowGap = '4px';
      }

      // Keep numeric amounts intact on a single line inside their cell
      if (cls.includes('tabular-nums') && !cls.includes('break-words')) {
        node.style.whiteSpace = 'nowrap';
      }

      // Remove divider lines inside lists that will get full cell borders
      if (cls.includes('divide-y')) {
        node.style.display = 'flex';
        node.style.flexDirection = 'column';
        node.style.gap = '0px';
      }

      // Give Bengali/English headings and notes clean vertical line-height
      const tag = node.tagName.toLowerCase();
      if (tag === 'p' || tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
        const computed = getComputedStyle(node);
        const currentFs = parseFloat(computed.fontSize || '13');
        const currentLh = parseFloat(computed.lineHeight || '0');
        if (!Number.isNaN(currentFs) && currentFs > 0 && (Number.isNaN(currentLh) || currentLh < currentFs * 1.4)) {
          node.style.lineHeight = '1.42';
        }
      }
    });

    // 2. Enhance explicit [data-export-row="true"] rows first
    let explicitRowsEnhanced = 0;
    clone.querySelectorAll('[data-export-row="true"]').forEach((node, idx) => {
      if (!(node instanceof HTMLElement)) return;
      enhanceExportRow(node, idx, isDark, cardBg, zebraBg, borderColor, amountBg);
      explicitRowsEnhanced += 1;
    });

    // 3. Also auto-enhance generic ledger rows inside `.divide-y` lists (fallback safety net)
    clone.querySelectorAll('.divide-y').forEach((listNode) => {
      if (!(listNode instanceof HTMLElement)) return;
      const items = Array.from(listNode.children).filter(
        (el): el is HTMLElement => el instanceof HTMLElement
      );
      items.forEach((row, idx) => {
        if (row.dataset.rfExportEnhanced === '1') return;
        const rCls = typeof row.className === 'string' ? row.className : '';
        if (rCls.includes('flex') && rCls.includes('justify-between')) {
          enhanceExportRow(row, idx, isDark, cardBg, zebraBg, borderColor, amountBg);
        }
      });
    });

    // Remove raw Tailwind divide-y border-top rules where rows are already boxed
    if (explicitRowsEnhanced > 0 || clone.querySelector('[data-rf-export-enhanced="1"]')) {
      clone.querySelectorAll('.divide-y > *').forEach((node) => {
        if (node instanceof HTMLElement && node.dataset.rfExportEnhanced === '1') {
          node.style.borderTopWidth = '1px';
          node.style.borderTopColor = borderColor;
        }
      });
    }

    await nextFrame();
    const totalWidth = Math.ceil(wrapper.offsetWidth);
    const totalHeight = Math.ceil(wrapper.scrollHeight);

    // Clamp pixelRatio safely so mobile Chrome / Android WebView / iOS Safari never overflow canvas memory!
    const desiredRatio = 2.5;
    const maxByHeight = 13500 / Math.max(1, totalHeight);
    const maxByArea = Math.sqrt(15_000_000 / Math.max(1, totalWidth * totalHeight));
    const safeRatio = Math.max(1, Math.min(desiredRatio, maxByHeight, maxByArea));

    const { toPng } = await import('html-to-image');
    const baseOptions = {
      backgroundColor: bg,
      cacheBust: false,
      pixelRatio: safeRatio,
      width: totalWidth,
      height: totalHeight,
      style: {
        position: 'static',
        left: '0',
        top: '0',
        margin: '0',
        transform: 'none',
      },
      filter: (node: Node) => {
        if (node instanceof HTMLElement && node.dataset.exportIgnore === 'true') {
          return false;
        }
        return true;
      },
    };

    try {
      return await toPng(wrapper, baseOptions);
    } catch (firstErr) {
      console.warn('Export retry without embedded webfonts:', firstErr);
      try {
        // Retry skipping remote font fetches (fixes CORS / offline Google Fonts errors!)
        return await toPng(wrapper, {
          ...baseOptions,
          skipFonts: true,
          pixelRatio: Math.min(safeRatio, 1.5),
        });
      } catch (secondErr) {
        console.warn('Export final low-memory retry:', secondErr);
        return await toPng(wrapper, {
          ...baseOptions,
          skipFonts: true,
          pixelRatio: 1,
        });
      }
    }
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
  let finalName = safeName;
  let relativePath = `RuhulFinance/${finalName}`;
  let writeRes: { uri: string };

  try {
    writeRes = await Filesystem.writeFile({
      path: relativePath,
      data: base64Data,
      directory: Directory.Documents,
      recursive: true,
    });
  } catch (err) {
    // Fallback to ASCII-safe name only if an older Android filesystem rejects Unicode
    console.warn('Retrying native save with ASCII filename:', err);
    finalName = toAsciiFallbackName(safeName);
    relativePath = `RuhulFinance/${finalName}`;
    writeRes = await Filesystem.writeFile({
      path: relativePath,
      data: base64Data,
      directory: Directory.Documents,
      recursive: true,
    });
  }

  try {
    await Share.share({
      title: `Ruhul Finance ${mimeLabel}`,
      url: writeRes.uri,
      dialogTitle: mimeLabel === 'PDF' ? 'Save / Open PDF' : 'Save to Gallery / Share Image',
    });
  } catch {
    // Cancelling the share sheet is normal; the file is already saved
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

function safeFullFilename(filename: string, ext: 'png' | 'pdf'): string {
  const withoutExt = filename.toLowerCase().endsWith(`.${ext}`)
    ? filename.slice(0, -(ext.length + 1))
    : filename;
  const cleanStem = sanitizeFilenamePart(withoutExt);
  return `${cleanStem}.${ext}`;
}

export async function exportElementAsImage({
  element,
  filename,
  isDark,
  title,
}: ExportOptions): Promise<ExportResult> {
  const dataUrl = await captureElementPng({ element, isDark, title });
  const safeName = safeFullFilename(filename, 'png');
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

export async function shareElementAsImage({
  element,
  filename,
  isDark,
  title,
}: ExportOptions): Promise<boolean> {
  const dataUrl = await captureElementPng({ element, isDark, title });
  const safeName = safeFullFilename(filename, 'png');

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

/**
 * Builds a mobile-friendly Portrait A4 PDF with row-aware page slicing so text
 * stays large on phones and rows are never sliced through the middle of a line.
 */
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
  const cardBgHex = getCardBackgroundColor(isDark);
  const mutedHex = getMutedColor(isDark);

  // Always Portrait A4 for clear mobile viewing (only landscape if ultra-wide)
  const isUltraWide = imgWidthPx > imgHeightPx * 1.9;
  const pdf = new jsPDF({
    orientation: isUltraWide ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const marginX = 5;
  const marginTop = 5;
  const marginBottom = 10;
  const usableWidth = pageWidth - marginX * 2;
  const usableHeight = pageHeight - marginTop - marginBottom;

  const paintPageBg = () => {
    pdf.setFillColor(pageBgHex);
    pdf.rect(0, 0, pageWidth, pageHeight, 'F');
  };

  const scaledHeight = (imgHeightPx * usableWidth) / imgWidthPx;

  if (scaledHeight <= usableHeight + 4) {
    paintPageBg();
    const fitH = Math.min(scaledHeight, pageHeight - marginTop * 2);
    const fitW = (imgWidthPx * fitH) / imgHeightPx;
    const offsetX = marginX + (usableWidth - fitW) / 2;
    pdf.addImage(dataUrl, 'PNG', offsetX, marginTop, fitW, fitH, undefined, 'FAST');
    return pdf;
  }

  // Multi-page smart row-aware slicing
  const pxPerMm = imgWidthPx / usableWidth;
  const maxSlicePx = Math.floor(usableHeight * pxPerMm);
  const scanCanvas = document.createElement('canvas');
  scanCanvas.width = imgWidthPx;
  scanCanvas.height = imgHeightPx;
  const scanCtx = scanCanvas.getContext('2d', { willReadFrequently: true });

  const sliceRanges: Array<{ sy: number; sh: number }> = [];
  if (scanCtx) {
    scanCtx.fillStyle = pageBgHex;
    scanCtx.fillRect(0, 0, imgWidthPx, imgHeightPx);
    scanCtx.drawImage(img, 0, 0);

    const bgTargets: Array<[number, number, number]> = [
      hexToRgb(pageBgHex),
      hexToRgb(cardBgHex),
    ];

    let cursorY = 0;
    const maxPages = 40;
    while (cursorY < imgHeightPx && sliceRanges.length < maxPages) {
      const remaining = imgHeightPx - cursorY;
      if (remaining <= maxSlicePx) {
        sliceRanges.push({ sy: cursorY, sh: remaining });
        break;
      }

      let cutY = cursorY + maxSlicePx;
      const minCutY = cursorY + Math.floor(maxSlicePx * 0.72);
      // Scan upward for a clean horizontal gap between rows
      for (let y = cutY; y >= minCutY; y -= 2) {
        if (isNearSolidRow(scanCtx, imgWidthPx, y, bgTargets)) {
          cutY = y;
          break;
        }
      }
      sliceRanges.push({ sy: cursorY, sh: Math.max(100, cutY - cursorY) });
      cursorY = cutY;
    }
  } else {
    let cursorY = 0;
    while (cursorY < imgHeightPx && sliceRanges.length < 40) {
      const sh = Math.min(maxSlicePx, imgHeightPx - cursorY);
      sliceRanges.push({ sy: cursorY, sh });
      cursorY += sh;
    }
  }

  const sliceCanvas = document.createElement('canvas');
  const sliceCtx = sliceCanvas.getContext('2d');
  const totalPages = sliceRanges.length;

  for (let i = 0; i < totalPages; i++) {
    if (i > 0) pdf.addPage();
    paintPageBg();

    const { sy, sh } = sliceRanges[i];
    if (sliceCtx) {
      sliceCanvas.width = imgWidthPx;
      sliceCanvas.height = sh;
      sliceCtx.fillStyle = pageBgHex;
      sliceCtx.fillRect(0, 0, imgWidthPx, sh);
      sliceCtx.drawImage(img, 0, sy, imgWidthPx, sh, 0, 0, imgWidthPx, sh);
      const sliceUrl = sliceCanvas.toDataURL('image/png');
      const sliceHeightMm = sh / pxPerMm;
      pdf.addImage(sliceUrl, 'PNG', marginX, marginTop, usableWidth, sliceHeightMm, undefined, 'FAST');
    }

    // Subtle page counter footer for multi-page mobile reading
    pdf.setFontSize(8);
    pdf.setTextColor(mutedHex);
    pdf.text(
      `Ruhul Finance  ·  Page ${i + 1} / ${totalPages}`,
      pageWidth / 2,
      pageHeight - 4,
      { align: 'center' }
    );
  }

  // Release temporary canvas memory immediately on mobile browsers/WebView
  scanCanvas.width = 0;
  scanCanvas.height = 0;
  sliceCanvas.width = 0;
  sliceCanvas.height = 0;

  return pdf;
}

export async function exportElementAsPdf({
  element,
  filename,
  isDark,
  title,
}: ExportOptions): Promise<ExportResult> {
  const dataUrl = await captureElementPng({ element, isDark, title });
  const safeName = safeFullFilename(filename, 'pdf');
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
  if (Capacitor.isNativePlatform()) {
    return exportElementAsPdf({
      element,
      filename: safeFullFilename(
        filename || `ruhul-finance-${getExportDateTimeStamp()}.pdf`,
        'pdf'
      ),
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

  const safeTitle = escapeHtml(title ? `Ruhul Finance - ${title}` : 'Ruhul Finance');
  doc.open();
  doc.write(`<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${safeTitle}</title>
<style>
  @page { size: A4 portrait; margin: 6mm; }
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
