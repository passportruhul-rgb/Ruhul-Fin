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

interface BreakRect {
  top: number;
  bottom: number;
  kind: 'block' | 'row' | 'heading';
}

interface CapturedExport {
  dataUrl: string;
  headerStripUrl: string;
  headerStripHeightCss: number;
  wrapperCssWidth: number;
  totalCssHeight: number;
  breakRects: BreakRect[];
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
}: Omit<ExportOptions, 'filename'>): Promise<CapturedExport> {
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

  // Measure only non-ignored live SVGs (excluding replaced category bar charts)
  const liveSvgs = Array.from(element.querySelectorAll('svg')).filter(
    (svg) =>
      !svg.closest('[data-export-ignore="true"]') &&
      !svg.closest('[data-export-chart="category-bars"]')
  );
  const liveSvgSizes = liveSvgs.map((svg) => {
    const rect = svg.getBoundingClientRect();
    return {
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    };
  });

  // Mobile-first crisp width: 560px keeps text large on phones and keeps Name/Note close to Amount
  const captureContentWidth = 560;
  const outerPad = 18;
  const dateLabel = getFormatDateLabel();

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

  // Clean compact statement header (Page 1)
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
  brandWrap.style.gap = '3px';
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
    sub.style.lineHeight = '1.4';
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
  dateStamp.textContent = dateLabel;

  header.appendChild(brandWrap);
  header.appendChild(dateStamp);
  wrapper.appendChild(header);

  const clone = element.cloneNode(true) as HTMLElement;

  // Strip buttons/filters/action icons marked data-export-ignore="true"
  clone.querySelectorAll('[data-export-ignore="true"]').forEach((node) => {
    node.remove();
  });

  // Replace Recharts horizontal category bar charts with razor-sharp, zero-overflow HTML bars
  clone.querySelectorAll('[data-export-chart="category-bars"]').forEach((chartHost) => {
    if (!(chartHost instanceof HTMLElement)) return;
    const section = chartHost.closest('section') ?? chartHost.parentElement;
    if (!section) return;
    const barButtons = Array.from(section.querySelectorAll('[data-bar-name]')).filter(
      (el): el is HTMLElement => el instanceof HTMLElement
    );
    if (barButtons.length === 0) {
      chartHost.remove();
      return;
    }

    const items = barButtons.map((btn) => ({
      name: btn.dataset.barName || '',
      pct: Math.max(0, Number(btn.dataset.barPct || 0)),
      color: btn.dataset.barColor || '#059669',
      count: btn.dataset.barCount || '',
    }));
    const maxPct = Math.max(1, ...items.map((i) => i.pct));

    const cleanBars = document.createElement('div');
    cleanBars.style.display = 'flex';
    cleanBars.style.flexDirection = 'column';
    cleanBars.style.gap = '6px';
    cleanBars.style.width = '100%';
    cleanBars.style.padding = '10px 12px';
    cleanBars.style.marginBottom = '10px';
    cleanBars.style.borderRadius = '10px';
    cleanBars.style.border = `1px solid ${borderColor}`;
    cleanBars.style.backgroundColor = isDark ? '#0D1612' : '#F8FAF9';
    cleanBars.style.boxSizing = 'border-box';

    items.forEach((item) => {
      const barRow = document.createElement('div');
      barRow.dataset.rfBarRow = '1';
      barRow.style.display = 'flex';
      barRow.style.alignItems = 'center';
      barRow.style.gap = '8px';
      barRow.style.width = '100%';
      barRow.style.boxSizing = 'border-box';

      const labelEl = document.createElement('div');
      labelEl.textContent = item.name;
      labelEl.style.width = '155px';
      labelEl.style.flexShrink = '0';
      labelEl.style.fontSize = '11px';
      labelEl.style.fontWeight = '600';
      labelEl.style.lineHeight = '1.35';
      labelEl.style.color = textColor;
      labelEl.style.overflowWrap = 'break-word';

      const trackEl = document.createElement('div');
      trackEl.style.flex = '1 1 auto';
      trackEl.style.minWidth = '0';
      trackEl.style.height = '14px';
      trackEl.style.borderRadius = '4px';
      trackEl.style.backgroundColor = isDark ? '#1A2B23' : '#E2ECE6';
      trackEl.style.overflow = 'hidden';

      const fillEl = document.createElement('div');
      const pctWidth = Math.max(2, Math.min(100, (item.pct / maxPct) * 100));
      fillEl.style.width = `${pctWidth}%`;
      fillEl.style.height = '100%';
      fillEl.style.borderRadius = '4px';
      fillEl.style.backgroundColor = item.color;
      trackEl.appendChild(fillEl);

      const pctText =
        item.pct > 0 && item.pct < 0.1
          ? '<0.1%'
          : item.pct > 0 && item.pct < 1
            ? `${item.pct.toFixed(1)}%`
            : `${Math.round(item.pct)}%`;

      const valueEl = document.createElement('div');
      valueEl.textContent = pctText;
      valueEl.style.width = '42px';
      valueEl.style.flexShrink = '0';
      valueEl.style.textAlign = 'right';
      valueEl.style.fontSize = '10.5px';
      valueEl.style.fontWeight = '700';
      valueEl.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, monospace';
      valueEl.style.color = mutedColor;

      barRow.appendChild(labelEl);
      barRow.appendChild(trackEl);
      barRow.appendChild(valueEl);
      cleanBars.appendChild(barRow);
    });

    chartHost.replaceWith(cleanBars);
  });

  // Preserve remaining chart/illustration SVG sizes cleanly with viewBox containment
  const clonedSvgs = Array.from(clone.querySelectorAll('svg'));
  clonedSvgs.forEach((svg, idx) => {
    const size = liveSvgSizes[idx];
    if (!size || size.width <= 0 || size.height <= 0) return;
    if (size.width >= 100 || size.height >= 100) {
      if (!svg.getAttribute('viewBox')) {
        svg.setAttribute('viewBox', `0 0 ${size.width} ${size.height}`);
      }
      svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
      const maxChartW = captureContentWidth - 48;
      const scale = size.width > maxChartW ? maxChartW / size.width : 1;
      const drawW = Math.round(size.width * scale);
      const drawH = Math.round(size.height * scale);

      svg.setAttribute('width', String(drawW));
      svg.setAttribute('height', String(drawH));
      svg.style.width = `${drawW}px`;
      svg.style.height = 'auto';
      svg.style.maxWidth = '100%';
      svg.style.maxHeight = `${drawH}px`;
      svg.style.display = 'block';
      svg.style.margin = '0 auto';
      svg.style.overflow = 'hidden';

      const rechartsWrapper = svg.closest('.recharts-wrapper');
      if (rechartsWrapper instanceof HTMLElement) {
        rechartsWrapper.style.width = `${drawW}px`;
        rechartsWrapper.style.height = `${drawH}px`;
        rechartsWrapper.style.maxWidth = '100%';
        rechartsWrapper.style.margin = '0 auto';
        rechartsWrapper.style.overflow = 'hidden';
      }
      const responsiveContainer = svg.closest('.recharts-responsive-container');
      if (responsiveContainer instanceof HTMLElement) {
        responsiveContainer.style.height = `${drawH}px`;
        responsiveContainer.style.minHeight = `${drawH}px`;
        responsiveContainer.style.overflow = 'hidden';
        responsiveContainer.style.display = 'flex';
        responsiveContainer.style.alignItems = 'center';
        responsiveContainer.style.justifyContent = 'center';
      }
    }
  });

  // Reset root animation, overflow, max-height, and scrolling constraints (fixes modal clipping)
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
    // 1. Clean up layout, stacking, headers, scrolling, truncation, and typography
    clone.querySelectorAll('*').forEach((node) => {
      if (!(node instanceof HTMLElement)) return;
      if (node.closest('svg')) return;

      node.style.boxSizing = 'border-box';
      node.style.animation = 'none';
      node.style.transition = 'none';

      const cls = typeof node.className === 'string' ? node.className : '';

      // Stack side-by-side desktop widgets (like Pie Chart + Legend) cleanly at full width
      if (node.dataset.exportStack === 'true') {
        node.style.display = 'flex';
        node.style.flexDirection = 'column';
        node.style.alignItems = 'center';
        node.style.justifyContent = 'flex-start';
        node.style.gap = '14px';
        node.style.width = '100%';
        Array.from(node.children).forEach((child) => {
          if (child instanceof HTMLElement) {
            child.style.width = '100%';
            if (!child.querySelector('svg[viewBox="0 0 320 205"]')) {
              child.style.maxWidth = '100%';
            } else {
              child.style.maxWidth = '290px';
              child.style.margin = '0 auto';
            }
          }
        });
      }

      // Expand single-child flex header rows (after action buttons were stripped) so titles stay wide
      if (
        cls.includes('flex') &&
        cls.includes('justify-between') &&
        !node.dataset.exportRow &&
        node.dataset.rfBarRow !== '1' &&
        node.children.length === 1 &&
        node.firstElementChild instanceof HTMLElement
      ) {
        const onlyChild = node.firstElementChild;
        onlyChild.style.width = '100%';
        onlyChild.style.flex = '1 1 100%';
        onlyChild.style.maxWidth = '100%';
      }

      // Prevent nested scroll containers or max-heights from clipping content
      if (
        cls.includes('overflow-y-auto') ||
        cls.includes('overflow-x-auto') ||
        cls.includes('overflow-hidden') ||
        cls.includes('max-h-')
      ) {
        if (!cls.includes('rounded-full') && !node.dataset.rfBarRow && !node.closest('.recharts-wrapper')) {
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

      // Collapse wide desktop multi-column grids into mobile-readable single column
      if (
        cls.includes('xl:grid-cols-12') ||
        cls.includes('xl:grid-cols-2') ||
        cls.includes('lg:grid-cols-2') ||
        cls.includes('md:grid-cols-2') ||
        cls.includes('xl:grid-cols-3')
      ) {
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

      // Give Bengali/English headings and notes crisp vertical line-height without squeezing flex siblings
      const tag = node.tagName.toLowerCase();
      if (tag === 'p' || tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
        const computed = getComputedStyle(node);
        const currentFs = parseFloat(computed.fontSize || '13');
        const currentLh = parseFloat(computed.lineHeight || '0');
        if (!Number.isNaN(currentFs) && currentFs > 0 && (Number.isNaN(currentLh) || currentLh < currentFs * 1.46)) {
          node.style.lineHeight = '1.46';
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

    // Measure exact DOM coordinates of keep-together blocks, rows, and headings for smart PDF breaks
    const wrapperRect = wrapper.getBoundingClientRect();
    const breakRects: BreakRect[] = [];
    const seenEls = new Set<HTMLElement>();

    const recordRect = (el: HTMLElement, kind: BreakRect['kind']) => {
      if (seenEls.has(el)) return;
      seenEls.add(el);
      const rect = el.getBoundingClientRect();
      if (rect.height < 6) return;
      const top = Math.max(0, Math.floor(rect.top - wrapperRect.top));
      const bottom = Math.min(totalHeight, Math.ceil(rect.bottom - wrapperRect.top));
      if (bottom > top) {
        breakRects.push({ top, bottom, kind });
      }
    };

    clone.querySelectorAll('[data-export-keep-together="true"]').forEach((el) => {
      if (el instanceof HTMLElement) recordRect(el, 'block');
    });
    clone.querySelectorAll('[data-export-row="true"], [data-rf-bar-row="1"]').forEach((el) => {
      if (el instanceof HTMLElement) recordRect(el, 'row');
    });
    clone.querySelectorAll('h2, h3').forEach((el) => {
      if (el instanceof HTMLElement) recordRect(el, 'heading');
    });
    // Also treat compact cards as keep-together blocks automatically
    clone.querySelectorAll('section').forEach((el) => {
      if (el instanceof HTMLElement) {
        const h = el.getBoundingClientRect().height;
        if (h > 40 && h <= 460) {
          recordRect(el, 'block');
        }
      }
    });

    // Build a crisp Bengali-capable continuation header strip for PDF Pages 2..N
    const headerStripHeightCss = 38;
    const stripScale = 2;
    const stripCanvas = document.createElement('canvas');
    stripCanvas.width = totalWidth * stripScale;
    stripCanvas.height = headerStripHeightCss * stripScale;
    const sCtx = stripCanvas.getContext('2d');
    if (sCtx) {
      sCtx.scale(stripScale, stripScale);
      sCtx.fillStyle = bg;
      sCtx.fillRect(0, 0, totalWidth, headerStripHeightCss);

      const fontFamily = getComputedStyle(wrapper).fontFamily || 'sans-serif';
      sCtx.fillStyle = isDark ? '#34D399' : '#065F46';
      sCtx.font = `700 12.5px ${fontFamily}`;
      sCtx.textBaseline = 'middle';
      const brandLabel = 'Ruhul Finance';
      sCtx.fillText(brandLabel, outerPad, 17);

      const brandW = sCtx.measureText(brandLabel).width;
      const dateFont = `600 10px ${fontFamily}`;
      sCtx.font = dateFont;
      const dateW = sCtx.measureText(dateLabel).width;
      sCtx.fillStyle = mutedColor;
      sCtx.textAlign = 'right';
      sCtx.fillText(dateLabel, totalWidth - outerPad, 17);

      if (title && title.trim()) {
        sCtx.textAlign = 'left';
        sCtx.fillStyle = textColor;
        sCtx.font = `600 11.5px ${fontFamily}`;
        const maxSubW = Math.max(40, totalWidth - outerPad * 2 - brandW - dateW - 26);
        let subText = `·  ${title.trim()}`;
        while (subText.length > 5 && sCtx.measureText(subText).width > maxSubW) {
          subText = `${subText.slice(0, -2)}…`;
        }
        sCtx.fillText(subText, outerPad + brandW + 8, 17);
      }

      sCtx.strokeStyle = isDark ? '#254236' : '#CBD8D1';
      sCtx.lineWidth = 1;
      sCtx.beginPath();
      sCtx.moveTo(outerPad, headerStripHeightCss - 5);
      sCtx.lineTo(totalWidth - outerPad, headerStripHeightCss - 5);
      sCtx.stroke();
    }
    const headerStripUrl = stripCanvas.toDataURL('image/png');
    stripCanvas.width = 0;
    stripCanvas.height = 0;

    // Clamp pixelRatio safely so mobile Chrome / Android WebView / iOS Safari never overflow canvas memory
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

    let dataUrl: string;
    try {
      dataUrl = await toPng(wrapper, baseOptions);
    } catch (firstErr) {
      console.warn('Export retry without embedded webfonts:', firstErr);
      try {
        dataUrl = await toPng(wrapper, {
          ...baseOptions,
          skipFonts: true,
          pixelRatio: Math.min(safeRatio, 1.5),
        });
      } catch (secondErr) {
        console.warn('Export final low-memory retry:', secondErr);
        dataUrl = await toPng(wrapper, {
          ...baseOptions,
          skipFonts: true,
          pixelRatio: 1,
        });
      }
    }

    return {
      dataUrl,
      headerStripUrl,
      headerStripHeightCss,
      wrapperCssWidth: totalWidth,
      totalCssHeight: totalHeight,
      breakRects,
    };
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
  const { dataUrl } = await captureElementPng({ element, isDark, title });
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
  const { dataUrl } = await captureElementPng({ element, isDark, title });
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
 * Plans exact DOM-aware PDF page cuts in CSS pixels so whole cards stay intact
 * and long lists always break strictly between rows (never slicing through text).
 */
function planPdfSlices(
  totalCssHeight: number,
  page1ContentCss: number,
  contPageContentCss: number,
  breakRects: BreakRect[]
): Array<{ startCss: number; endCss: number }> {
  const slices: Array<{ startCss: number; endCss: number }> = [];
  const blocks = breakRects.filter((r) => r.kind === 'block');
  const rows = breakRects.filter((r) => r.kind === 'row');
  const headings = breakRects.filter((r) => r.kind === 'heading');

  let cursorY = 0;
  const maxPages = 40;

  while (cursorY < totalCssHeight && slices.length < maxPages) {
    const pageBudget = slices.length === 0 ? page1ContentCss : contPageContentCss;
    const remaining = totalCssHeight - cursorY;
    if (remaining <= pageBudget + 6) {
      slices.push({ startCss: cursorY, endCss: totalCssHeight });
      break;
    }

    const rawCut = cursorY + pageBudget;
    let bestCut = rawCut;
    const minAcceptable = cursorY + pageBudget * 0.25;

    // 1. Keep whole cards together if they fit inside ~88% of a page
    const straddlingBlocks = blocks
      .filter((b) => b.top > minAcceptable && b.top < rawCut && b.bottom > rawCut && b.bottom - b.top <= contPageContentCss * 0.88)
      .sort((a, b) => a.top - b.top);
    if (straddlingBlocks.length > 0) {
      bestCut = straddlingBlocks[0].top - 6;
    }

    // 2. Ensure no individual row is sliced in half
    let straddlingRow = rows.find((r) => r.top > minAcceptable && r.top < bestCut && r.bottom > bestCut);
    let safety = 0;
    while (straddlingRow && safety < 5) {
      bestCut = Math.max(minAcceptable, straddlingRow.top - 4);
      straddlingRow = rows.find((r) => r.top > minAcceptable && r.top < bestCut && r.bottom > bestCut);
      safety += 1;
    }

    // 3. Avoid leaving a heading orphaned right at the bottom of a page
    const orphanHeading = headings.find((h) => h.top > minAcceptable && h.bottom <= bestCut && bestCut - h.top < 46);
    if (orphanHeading && orphanHeading.top - 8 > minAcceptable) {
      bestCut = orphanHeading.top - 8;
    }

    const finalCut = bestCut > cursorY + 40 ? bestCut : rawCut;
    slices.push({ startCss: cursorY, endCss: Math.min(totalCssHeight, finalCut) });
    cursorY = finalCut;
  }

  return slices;
}

/**
 * Builds a mobile-friendly Portrait A4 PDF with DOM-aware page breaks,
 * repeating Bengali-capable continuation headers, balanced margins, and page numbers.
 */
async function buildPdfFromCapture(
  capture: CapturedExport,
  isDark: boolean
): Promise<JsPdfInstance> {
  const { jsPDF } = await import('jspdf');
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Could not render image for PDF export.'));
    img.src = capture.dataUrl;
  });

  const imgWidthPx = img.naturalWidth || 1000;
  const imgHeightPx = img.naturalHeight || 1400;
  const pageBgHex = getBackgroundColor(isDark);
  const borderHex = getBorderColor(isDark);
  const mutedHex = getMutedColor(isDark);

  const isUltraWide = imgWidthPx > imgHeightPx * 1.9;
  const pdf = new jsPDF({
    orientation: isUltraWide ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const marginX = 7;
  const page1Top = 6;
  const marginBottom = 11;
  const usableWidth = pageWidth - marginX * 2;
  const cssToMm = usableWidth / capture.wrapperCssWidth;
  const headerStripMm = capture.headerStripHeightCss * cssToMm;
  const contPageTop = 5 + headerStripMm + 3;

  const page1ContentCss = (pageHeight - page1Top - marginBottom) / cssToMm;
  const contPageContentCss = (pageHeight - contPageTop - marginBottom) / cssToMm;

  const paintPageBg = () => {
    pdf.setFillColor(pageBgHex);
    pdf.rect(0, 0, pageWidth, pageHeight, 'F');
  };

  const paintPageFooter = (pageNum: number, totalPages: number) => {
    pdf.setDrawColor(borderHex);
    pdf.setLineWidth(0.2);
    pdf.line(marginX, pageHeight - 8, pageWidth - marginX, pageHeight - 8);
    pdf.setFontSize(8);
    pdf.setTextColor(mutedHex);
    pdf.text(
      `Ruhul Finance  ·  Page ${pageNum} / ${totalPages}`,
      pageWidth / 2,
      pageHeight - 3.8,
      { align: 'center' }
    );
  };

  const totalContentMm = capture.totalCssHeight * cssToMm;
  if (totalContentMm <= pageHeight - page1Top - marginBottom + 3) {
    paintPageBg();
    const fitH = Math.min(totalContentMm, pageHeight - page1Top * 2);
    const fitW = (imgWidthPx * fitH) / imgHeightPx;
    const offsetX = marginX + (usableWidth - fitW) / 2;
    pdf.addImage(capture.dataUrl, 'PNG', offsetX, page1Top, fitW, fitH, undefined, 'FAST');
    return pdf;
  }

  const slices = planPdfSlices(
    capture.totalCssHeight,
    page1ContentCss,
    contPageContentCss,
    capture.breakRects
  );
  const pxPerCss = imgHeightPx / Math.max(1, capture.totalCssHeight);
  const sliceCanvas = document.createElement('canvas');
  const sliceCtx = sliceCanvas.getContext('2d');
  const totalPages = slices.length;

  for (let i = 0; i < totalPages; i++) {
    if (i > 0) pdf.addPage();
    paintPageBg();

    let drawTopMm = page1Top;
    if (i > 0 && capture.headerStripUrl) {
      pdf.addImage(
        capture.headerStripUrl,
        'PNG',
        marginX,
        5,
        usableWidth,
        headerStripMm,
        undefined,
        'FAST'
      );
      drawTopMm = contPageTop;
    }

    const { startCss, endCss } = slices[i];
    const sy = Math.max(0, Math.floor(startCss * pxPerCss));
    const sh = Math.max(1, Math.min(imgHeightPx - sy, Math.ceil((endCss - startCss) * pxPerCss)));

    if (sliceCtx) {
      sliceCanvas.width = imgWidthPx;
      sliceCanvas.height = sh;
      sliceCtx.fillStyle = pageBgHex;
      sliceCtx.fillRect(0, 0, imgWidthPx, sh);
      sliceCtx.drawImage(img, 0, sy, imgWidthPx, sh, 0, 0, imgWidthPx, sh);
      const sliceUrl = sliceCanvas.toDataURL('image/png');
      const sliceHeightMm = (sh / pxPerCss) * cssToMm;
      pdf.addImage(sliceUrl, 'PNG', marginX, drawTopMm, usableWidth, sliceHeightMm, undefined, 'FAST');
    }

    paintPageFooter(i + 1, totalPages);
  }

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
  const capture = await captureElementPng({ element, isDark, title });
  const safeName = safeFullFilename(filename, 'pdf');
  const pdf = await buildPdfFromCapture(capture, isDark);
  const blob = pdf.output('blob');
  const isNative = Capacitor.isNativePlatform();

  if (isNative) {
    const base64 = await blobToBase64(blob);
    const saved = await saveToNativeDevice(safeName, base64, 'PDF');
    return {
      kind: 'pdf',
      filename: safeName,
      location: saved.location,
      previewDataUrl: capture.dataUrl,
      nativeUri: saved.uri,
      isNative: true,
    };
  }

  triggerBlobDownload(blob, safeName);
  return {
    kind: 'pdf',
    filename: safeName,
    location: 'Downloads',
    previewDataUrl: capture.dataUrl,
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

  const capture = await captureElementPng({ element, isDark, title });
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Could not render image for print.'));
    img.src = capture.dataUrl;
  });

  const pageBg = getBackgroundColor(isDark);
  const borderColor = getBorderColor(isDark);
  const mutedColor = getMutedColor(isDark);

  // Build smart DOM-aware paginated HTML pages matching PDF output 1:1
  const usableWidthMm = 210 - 14;
  const pageHeightMm = 297;
  const cssToMm = usableWidthMm / capture.wrapperCssWidth;
  const headerStripMm = capture.headerStripHeightCss * cssToMm;
  const page1ContentCss = (pageHeightMm - 17) / cssToMm;
  const contPageContentCss = (pageHeightMm - (5 + headerStripMm + 3 + 11)) / cssToMm;
  const totalContentMm = capture.totalCssHeight * cssToMm;

  const pageBlocks: string[] = [];
  if (totalContentMm <= pageHeightMm - 14) {
    pageBlocks.push(
      `<div class="rf-print-page"><img src="${capture.dataUrl}" alt="Ruhul Finance Statement" /></div>`
    );
  } else {
    const slices = planPdfSlices(
      capture.totalCssHeight,
      page1ContentCss,
      contPageContentCss,
      capture.breakRects
    );
    const imgWidthPx = img.naturalWidth || 1000;
    const imgHeightPx = img.naturalHeight || 1400;
    const pxPerCss = imgHeightPx / Math.max(1, capture.totalCssHeight);
    const sliceCanvas = document.createElement('canvas');
    const sliceCtx = sliceCanvas.getContext('2d');

    slices.forEach((slice, idx) => {
      const sy = Math.max(0, Math.floor(slice.startCss * pxPerCss));
      const sh = Math.max(1, Math.min(imgHeightPx - sy, Math.ceil((slice.endCss - slice.startCss) * pxPerCss)));
      let sliceUrl = capture.dataUrl;
      if (sliceCtx) {
        sliceCanvas.width = imgWidthPx;
        sliceCanvas.height = sh;
        sliceCtx.fillStyle = pageBg;
        sliceCtx.fillRect(0, 0, imgWidthPx, sh);
        sliceCtx.drawImage(img, 0, sy, imgWidthPx, sh, 0, 0, imgWidthPx, sh);
        sliceUrl = sliceCanvas.toDataURL('image/png');
      }

      const headerHtml =
        idx > 0 && capture.headerStripUrl
          ? `<img class="rf-print-header" src="${capture.headerStripUrl}" alt="" />`
          : '';
      pageBlocks.push(
        `<div class="rf-print-page${idx < slices.length - 1 ? ' rf-break' : ''}">` +
          headerHtml +
          `<img class="rf-print-body" src="${sliceUrl}" alt="Page ${idx + 1}" />` +
          `<div class="rf-print-footer">Ruhul Finance &nbsp;·&nbsp; Page ${idx + 1} / ${slices.length}</div>` +
          `</div>`
      );
    });
    sliceCanvas.width = 0;
    sliceCanvas.height = 0;
  }

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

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
  @page { size: A4 portrait; margin: 6mm 7mm; }
  html, body {
    margin: 0;
    padding: 0;
    background: ${pageBg};
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  .rf-print-page {
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    width: 100%;
    box-sizing: border-box;
    background: ${pageBg};
  }
  .rf-break {
    page-break-after: always;
    break-after: page;
  }
  .rf-print-header {
    display: block;
    width: 100%;
    height: auto;
    margin-bottom: 3mm;
  }
  .rf-print-body, img {
    display: block;
    width: 100%;
    height: auto;
    max-width: 100%;
  }
  .rf-print-footer {
    margin-top: 3mm;
    padding-top: 1.5mm;
    border-top: 0.5pt solid ${borderColor};
    text-align: center;
    font-size: 8pt;
    color: ${mutedColor};
  }
</style>
</head>
<body>
  ${pageBlocks.join('\n')}
</body>
</html>`);
  doc.close();

  const imgs = Array.from(doc.querySelectorAll('img'));
  await Promise.all(
    imgs.map(
      (el) =>
        new Promise<void>((resolve) => {
          if (el.complete) {
            resolve();
            return;
          }
          el.onload = () => resolve();
          el.onerror = () => resolve();
        })
    )
  );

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
