import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, ExternalLink, Eye, EyeOff, RotateCcw, X } from 'lucide-react';
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Account,
  Category,
  Currency,
  CurrencyDisplay,
  Language,
  Transaction,
} from '../types/finance';
import { Translations } from '../i18n/translations';
import {
  computeAllAccountBalances,
  computeCurrencyBreakdown,
  CurrencyBreakdown,
  formatDisplayDate,
  formatMoney,
  getCurrentMonthKey,
  getTodayIso,
  isTxCountedAsExpense,
  isTxCountedAsIncome,
} from '../utils/finance';
import { ExportMediaButtons } from './ExportMediaButtons';
import { sanitizeFilenamePart } from '../utils/exportMedia';
import { getActiveCurrencies, getCurrencyName } from '../utils/currencies';
import { setTransactionsListFilters } from '../db/repository';
import {
  CategoryMultiPicker,
  getCategoryDisplayName,
  getTransactionCategoryKey,
  SelectedCategoryChips,
  txMatchesSelectedCategories,
} from './CategoryMultiPicker';

interface ReportsViewProps {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  currencyDisplay: CurrencyDisplay;
  defaultCurrency: Currency;
  language: Language;
  isDark: boolean;
  t: Translations;
  onOpenInTransactions?: () => void;
  onNotify: (msg: string, tone: 'success' | 'error' | 'info') => void;
}

type PeriodMode = 'all' | 'daily' | 'monthly' | 'yearly';

const HIDDEN_CAT_CURRENCIES_KEY = 'ruhul_finance_hidden_cat_currencies_v1';

function readHiddenCategoryCurrencies(): string[] {
  try {
    const raw = window.localStorage.getItem(HIDDEN_CAT_CURRENCIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((c): c is string => typeof c === 'string')
      : [];
  } catch {
    return [];
  }
}

function saveHiddenCategoryCurrencies(list: string[]): void {
  try {
    window.localStorage.setItem(HIDDEN_CAT_CURRENCIES_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

const CATEGORY_COLORS = [
  '#047857',
  '#059669',
  '#10b981',
  '#0284c7',
  '#d97706',
  '#64748b',
  '#0f766e',
  '#475569',
];

interface Pie3DSlice {
  key: string;
  label: string;
  value: number;
  pct: number;
  color: string;
  sideColor: string;
}

function normalizeAngle(rad: number): number {
  const twoPi = Math.PI * 2;
  return ((rad % twoPi) + twoPi) % twoPi;
}

function buildFrontSideSegments(start: number, end: number): Array<[number, number]> {
  const twoPi = Math.PI * 2;
  const span = end - start;
  if (span >= twoPi - 0.0001) return [[0, Math.PI]];
  const s = normalizeAngle(start);
  const e = s + span;
  const segs: Array<[number, number]> = [];
  const candidates: Array<[number, number]> =
    e <= twoPi
      ? [[s, e]]
      : [
          [s, twoPi],
          [0, e - twoPi],
        ];
  for (const [a, b] of candidates) {
    const lo = Math.max(a, 0);
    const hi = Math.min(b, Math.PI);
    if (hi - lo > 0.005) segs.push([lo, hi]);
  }
  return segs;
}

function BdtPie3DChart({
  slices,
  total,
  currencyDisplay,
  isDark,
  language,
}: {
  slices: Pie3DSlice[];
  total: number;
  currencyDisplay: CurrencyDisplay;
  isDark: boolean;
  language: Language;
}) {
  const cx = 160;
  const cy = 104;
  const rx = 114;
  const ry = 60;
  const depth = 26;

  const activeSlices = slices.filter((s) => s.value > 0);

  let cursor = -Math.PI / 2;
  const computed = activeSlices.map((slice) => {
    const angleSpan = (slice.value / total) * Math.PI * 2;
    const start = cursor;
    const end = cursor + angleSpan;
    cursor = end;
    const mid = (start + end) / 2;
    return { ...slice, start, end, mid };
  });

  const point = (angle: number, dy = 0) => ({
    x: cx + rx * Math.cos(angle),
    y: cy + ry * Math.sin(angle) + dy,
  });

  const topSlicePath = (start: number, end: number) => {
    if (end - start >= Math.PI * 2 - 0.0001) {
      return `M ${cx - rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;
    }
    const p1 = point(start);
    const p2 = point(end);
    const largeArc = end - start > Math.PI ? 1 : 0;
    return `M ${cx} ${cy} L ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${rx} ${ry} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)} Z`;
  };

  const sideWallPath = (a: number, b: number) => {
    const t1 = point(a, 0);
    const t2 = point(b, 0);
    const b2 = point(b, depth);
    const b1 = point(a, depth);
    const largeArc = b - a > Math.PI ? 1 : 0;
    return [
      `M ${t1.x.toFixed(2)} ${t1.y.toFixed(2)}`,
      `A ${rx} ${ry} 0 ${largeArc} 1 ${t2.x.toFixed(2)} ${t2.y.toFixed(2)}`,
      `L ${b2.x.toFixed(2)} ${b2.y.toFixed(2)}`,
      `A ${rx} ${ry} 0 ${largeArc} 0 ${b1.x.toFixed(2)} ${b1.y.toFixed(2)}`,
      'Z',
    ].join(' ');
  };

  const dividerColor = isDark ? '#121D18' : '#ffffff';

  return (
    <div
      data-export-stack="true"
      className="flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="w-full max-w-[320px] shrink-0">
        <svg viewBox="0 0 320 205" className="h-auto w-full" role="img" aria-label="BDT 3D Pie Chart">
          {/* Floor shadow */}
          <ellipse
            cx={cx}
            cy={cy + depth + 10}
            rx={rx * 0.96}
            ry={ry * 0.85}
            fill={isDark ? 'rgba(0,0,0,0.45)' : 'rgba(15,23,42,0.10)'}
          />

          {/* 3D extruded front walls */}
          {computed.map((s) =>
            buildFrontSideSegments(s.start, s.end).map(([a, b], idx) => (
              <path
                key={`${s.key}-side-${idx}`}
                d={sideWallPath(a, b)}
                fill={s.sideColor}
                stroke={s.sideColor}
                strokeWidth="0.6"
              />
            ))
          )}

          {/* Top faces */}
          {computed.map((s) => (
            <path
              key={`${s.key}-top`}
              d={topSlicePath(s.start, s.end)}
              fill={s.color}
              stroke={dividerColor}
              strokeWidth="1.5"
            />
          ))}

          {/* Percentage labels inside slices */}
          {computed
            .filter((s) => s.pct >= 8)
            .map((s) => {
              const isFull = s.end - s.start >= Math.PI * 2 - 0.001;
              const lx = isFull ? cx : cx + rx * 0.56 * Math.cos(s.mid);
              const ly = isFull ? cy : cy + ry * 0.56 * Math.sin(s.mid);
              return (
                <text
                  key={`${s.key}-lbl`}
                  x={lx.toFixed(1)}
                  y={ly.toFixed(1)}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#ffffff"
                  fontSize="12"
                  fontWeight="700"
                  style={{ paintOrder: 'stroke', stroke: 'rgba(0,0,0,0.22)', strokeWidth: '2px' }}
                >
                  {s.pct}%
                </text>
              );
            })}
        </svg>
      </div>

      {/* Clear exact BDT + % legend */}
      <div className="w-full flex-1 space-y-2.5">
        {slices.map((s) => (
          <div
            key={s.key}
            data-export-keep-together="true"
            className="flex items-center justify-between gap-3 rounded-xl border border-neutral-100 bg-neutral-50/70 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-[#0D1612]"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <span
                className="h-3.5 w-3.5 shrink-0 rounded-sm shadow-xs"
                style={{ backgroundColor: s.color }}
              />
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <span className="break-words text-sm font-semibold leading-relaxed text-neutral-800 dark:text-neutral-100">
                  {s.label}
                </span>
                <span
                  className="inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold leading-none tabular-nums"
                  style={{
                    backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)',
                    color: s.color,
                  }}
                >
                  {s.pct}%
                </span>
              </div>
            </div>
            <p className="shrink-0 whitespace-nowrap font-mono text-sm font-bold leading-normal tabular-nums text-neutral-900 dark:text-neutral-50">
              {formatMoney(s.value, 'BDT', currencyDisplay)}
            </p>
          </div>
        ))}

        <div
          data-export-keep-together="true"
          className="flex items-center justify-between gap-3 border-t border-neutral-200 px-3.5 pt-3 dark:border-neutral-800"
        >
          <span className="break-words text-xs font-semibold leading-relaxed text-neutral-600 dark:text-neutral-300">
            {language === 'bn' ? 'মোট BDT আউটফ্লো' : 'Total BDT Outflow'}
          </span>
          <span className="shrink-0 whitespace-nowrap font-mono text-sm font-bold leading-normal tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatMoney(total, 'BDT', currencyDisplay)}
          </span>
        </div>
      </div>
    </div>
  );
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  accounts,
  categories,
  transactions,
  currencyDisplay,
  defaultCurrency,
  language,
  isDark,
  t,
  onOpenInTransactions,
  onNotify,
}) => {
  const isBn = language === 'bn';
  const pageRef = useRef<HTMLDivElement | null>(null);
  const summaryRef = useRef<HTMLDivElement | null>(null);
  const pieChartRef = useRef<HTMLElement | null>(null);
  const categoryCardRefs = useRef<Record<string, HTMLElement | null>>({});
  const accountsRef = useRef<HTMLElement | null>(null);
  const drilldownRef = useRef<HTMLDivElement | null>(null);
  const [periodMode, setPeriodMode] = useState<PeriodMode>('all');
  const [selectedDate, setSelectedDate] = useState(getTodayIso());
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey());
  const [selectedYear, setSelectedYear] = useState(String(new Date().getFullYear()));
  const [hiddenCategoryCurrencies, setHiddenCategoryCurrencies] = useState<string[]>(() =>
    readHiddenCategoryCurrencies()
  );
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [catBreakdownType, setCatBreakdownType] = useState<'expense' | 'income'>('expense');
  const [drilldownTarget, setDrilldownTarget] = useState<{
    currency: Currency;
    categoryId: string;
    categoryName: string;
    kind: 'expense' | 'income';
  } | null>(null);

  useEffect(() => {
    if (!drilldownTarget) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrilldownTarget(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [drilldownTarget]);

  const toggleCategoryCurrency = (curr: Currency) => {
    setHiddenCategoryCurrencies((prev) => {
      const next = prev.includes(curr)
        ? prev.filter((c) => c !== curr)
        : [...prev, curr];
      saveHiddenCategoryCurrencies(next);
      return next;
    });
  };

  const revealCategoryCurrency = (curr: Currency) => {
    setHiddenCategoryCurrencies((prev) => {
      if (!prev.includes(curr)) return prev;
      const next = prev.filter((c) => c !== curr);
      saveHiddenCategoryCurrencies(next);
      return next;
    });
    window.setTimeout(() => {
      categoryCardRefs.current[curr]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const periodPrefix =
    periodMode === 'all'
      ? ''
      : periodMode === 'daily'
        ? selectedDate
        : periodMode === 'monthly'
          ? selectedMonth
          : selectedYear;

  const periodDisplayLabel =
    periodMode === 'all'
      ? language === 'bn'
        ? 'সব সময়'
        : 'All Time'
      : periodPrefix;

  const periodFileSlug = periodMode === 'all' ? 'all-time' : periodPrefix;

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const accountNameById = useMemo(
    () => new Map(accounts.map((a) => [a.id, a.name])),
    [accounts]
  );

  const filteredPeriodTxs = useMemo(() => {
    return transactions.filter((tx) => {
      if (periodPrefix && !tx.date.startsWith(periodPrefix)) return false;
      if (accountFilter !== 'all' && tx.accountId !== accountFilter) return false;
      if (
        selectedCategoryIds.length > 0 &&
        !txMatchesSelectedCategories(tx, selectedCategoryIds, categoryMap)
      ) {
        return false;
      }
      return true;
    });
  }, [transactions, periodPrefix, accountFilter, selectedCategoryIds, categoryMap]);

  const activeCurrencies = useMemo(
    () => getActiveCurrencies({ accounts, transactions, defaultCurrency }),
    [accounts, transactions, defaultCurrency]
  );

  const balances = useMemo(
    () => computeAllAccountBalances(accounts, transactions),
    [accounts, transactions]
  );

  const periodSummaries = useMemo(() => {
    const map: Record<string, CurrencyBreakdown> = {};
    for (const curr of activeCurrencies) {
      map[curr] = computeCurrencyBreakdown(
        curr,
        accounts,
        categories,
        filteredPeriodTxs,
        undefined,
        balances,
        categoryMap
      );
    }
    return map;
  }, [activeCurrencies, accounts, categories, filteredPeriodTxs, balances, categoryMap]);

  // BDT 3D Pie Chart data (মোট ব্যয়, মোট ঋণ পরিশোধ, মোট বিনিয়োগ)
  const bdtPieData = useMemo(() => {
    const bdt = computeCurrencyBreakdown(
      'BDT',
      accounts,
      categories,
      filteredPeriodTxs,
      undefined,
      balances,
      categoryMap
    );
    const total = bdt.expense + bdt.loanRepaid + bdt.invested;
    const rawItems = [
      {
        key: 'expense',
        label: language === 'bn' ? 'মোট ব্যয়' : 'Total Expense',
        value: bdt.expense,
        color: '#059669',
        sideColor: '#065f46',
      },
      {
        key: 'loan_repaid',
        label: language === 'bn' ? 'মোট ঋণ পরিশোধ' : 'Loan Repaid',
        value: bdt.loanRepaid,
        color: '#d97706',
        sideColor: '#92400e',
      },
      {
        key: 'invested',
        label: language === 'bn' ? 'মোট বিনিয়োগ' : 'Investment',
        value: bdt.invested,
        color: '#0284c7',
        sideColor: '#075985',
      },
    ];
    const slices: Pie3DSlice[] = rawItems.map((item) => ({
      ...item,
      pct: total > 0 ? Math.round((item.value / total) * 100) : 0,
    }));
    // Fix rounding drift so non-zero percentages sum cleanly to 100%
    if (total > 0) {
      const nonZero = slices.filter((s) => s.value > 0);
      const sumPct = nonZero.reduce((acc, s) => acc + s.pct, 0);
      if (nonZero.length > 0 && sumPct !== 100) {
        const largest = nonZero.reduce((a, b) => (a.value >= b.value ? a : b));
        largest.pct += 100 - sumPct;
      }
    }
    return { slices, total };
  }, [accounts, categories, filteredPeriodTxs, balances, categoryMap, language]);

  const INCOME_COLORS = [
    '#059669',
    '#10b981',
    '#0d9488',
    '#0284c7',
    '#16a34a',
    '#0f766e',
    '#15803d',
    '#475569',
  ];

  const categoryBreakdownsByCurrency = useMemo(() => {
    const byCurr = new Map<string, Map<string, { value: number; count: number }>>();
    for (const tx of filteredPeriodTxs) {
      const matches =
        catBreakdownType === 'expense'
          ? isTxCountedAsExpense(tx)
          : isTxCountedAsIncome(tx);
      if (!matches || tx.amount <= 0) continue;
      let currTotals = byCurr.get(tx.currency);
      if (!currTotals) {
        currTotals = new Map<string, { value: number; count: number }>();
        byCurr.set(tx.currency, currTotals);
      }
      const key = getTransactionCategoryKey(tx, categoryMap);
      const prev = currTotals.get(key) ?? { value: 0, count: 0 };
      currTotals.set(key, { value: prev.value + tx.amount, count: prev.count + 1 });
    }

    const orderedCurrs = Array.from(
      new Set([
        ...activeCurrencies.filter((c) => byCurr.has(c)),
        ...Array.from(byCurr.keys()),
      ])
    );

    const palette = catBreakdownType === 'expense' ? CATEGORY_COLORS : INCOME_COLORS;

    return orderedCurrs.map((curr) => {
      const totals = byCurr.get(curr)!;
      const entries = Array.from(totals.entries())
        .map(([catId, info]) => ({
          id: catId,
          name: getCategoryDisplayName(catId, categories, language),
          value: info.value,
          count: info.count,
        }))
        .sort((a, b) => b.value - a.value);
      const total = entries.reduce((sum, e) => sum + e.value, 0);
      return {
        currency: curr,
        total,
        items: entries.map((e, idx) => ({
          ...e,
          pct: total > 0 ? (e.value / total) * 100 : 0,
          color: palette[idx % palette.length],
        })),
      };
    });
  }, [filteredPeriodTxs, activeCurrencies, categories, categoryMap, language, catBreakdownType]);

  const visibleCategoryBreakdowns = useMemo(
    () =>
      categoryBreakdownsByCurrency.filter(
        (group) => !hiddenCategoryCurrencies.includes(group.currency)
      ),
    [categoryBreakdownsByCurrency, hiddenCategoryCurrencies]
  );

  // Drill-down details (transactions + per-bank breakdown) for clicked category
  const drilldownDetails = useMemo(() => {
    if (!drilldownTarget) return null;
    const txs = filteredPeriodTxs
      .filter((tx) => {
        if (tx.currency !== drilldownTarget.currency) return false;
        const matchesKind =
          drilldownTarget.kind === 'expense'
            ? isTxCountedAsExpense(tx)
            : isTxCountedAsIncome(tx);
        if (!matchesKind) return false;
        const key = getTransactionCategoryKey(tx, categoryMap);
        return key === drilldownTarget.categoryId;
      })
      .sort((a, b) =>
        a.date === b.date
          ? b.createdAt.localeCompare(a.createdAt)
          : b.date.localeCompare(a.date)
      );

    const total = txs.reduce((sum, tx) => sum + tx.amount, 0);
    const bankMap = new Map<string, { accountId: string; name: string; count: number; amount: number }>();
    for (const tx of txs) {
      const name = accountNameById.get(tx.accountId) ?? (isBn ? 'অজানা একাউন্ট' : 'Unknown');
      const prev = bankMap.get(tx.accountId) ?? {
        accountId: tx.accountId,
        name,
        count: 0,
        amount: 0,
      };
      prev.count += 1;
      prev.amount += tx.amount;
      bankMap.set(tx.accountId, prev);
    }
    const byBank = Array.from(bankMap.values()).sort((a, b) => b.amount - a.amount);
    return { txs, total, byBank };
  }, [drilldownTarget, filteredPeriodTxs, categoryMap, accountNameById, isBn]);

  // Helper to jump from Reports straight to Transactions list filtered to the same category(ies)
  const openCategoryInList = (ids: string[], curr?: Currency, kind?: 'expense' | 'income') => {
    setTransactionsListFilters({
      search: '',
      typeFilter: kind ?? 'all',
      subFilter: 'all',
      categoryIds: ids,
      currencyFilter: curr ?? 'all',
      accountFilter,
      dateMode:
        periodMode === 'yearly'
          ? 'year'
          : periodMode === 'monthly' || periodMode === 'daily'
            ? 'month'
            : 'all',
      selectedMonth:
        periodMode === 'daily' ? selectedDate.slice(0, 7) : selectedMonth,
      selectedYear,
    });
    setDrilldownTarget(null);
    onOpenInTransactions?.();
  };

  const selectedCategoryFileLabel = useMemo(() => {
    if (selectedCategoryIds.length === 0) return '';
    const names = selectedCategoryIds
      .slice(0, 2)
      .map((id) => getCategoryDisplayName(id, categories, language));
    const suffix = selectedCategoryIds.length > 2 ? `+${selectedCategoryIds.length - 2}` : '';
    return `${names.join('-')}${suffix}`;
  }, [selectedCategoryIds, categories, language]);

  const years = useMemo(() => {
    const current = new Date().getFullYear();
    const set = new Set<string>([String(current), String(current - 1)]);
    for (const tx of transactions) {
      if (tx.date.length >= 4) set.add(tx.date.slice(0, 4));
    }
    return Array.from(set).sort().reverse();
  }, [transactions]);

  const selectClass =
    'min-h-[40px] rounded-xl border border-neutral-200 bg-white px-3 text-xs font-medium text-neutral-700 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-200';

  return (
    <div ref={pageRef} className="animate-rf-in space-y-6 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
            {t.reports.title}
          </h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            {t.reports.subtitle}
          </p>
        </div>

        <ExportMediaButtons
          targetRef={pageRef}
          filenameBase={selectedCategoryFileLabel || (isBn ? 'রিপোর্ট' : `report-${periodMode}`)}
          title={selectedCategoryFileLabel ? `${selectedCategoryFileLabel} · ${periodDisplayLabel}` : `${t.reports.title} · ${periodDisplayLabel}`}
          isDark={isDark}
          isBengali={language === 'bn'}
          onNotify={onNotify}
        />
      </div>

      {/* Filters toolbar */}
      <div data-export-ignore="true" className="space-y-2.5 rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#121D18]">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800/80">
            {(['all', 'daily', 'monthly', 'yearly'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setPeriodMode(mode)}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  periodMode === mode
                    ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-700 dark:text-white'
                    : 'text-neutral-600 dark:text-neutral-300'
                }`}
              >
                {mode === 'all' ? (language === 'bn' ? 'সব সময়' : 'All Time') : t.reports[mode]}
              </button>
            ))}
          </div>

          {periodMode === 'daily' && (
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className={`${selectClass} font-mono`}
            />
          )}
          {periodMode === 'monthly' && (
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className={`${selectClass} font-mono`}
            />
          )}
          {periodMode === 'yearly' && (
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className={`${selectClass} font-mono`}
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          )}

          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className={selectClass}
          >
            <option value="all">{t.transactions.allAccounts}</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.currency})
              </option>
            ))}
          </select>

          <CategoryMultiPicker
            categories={categories}
            selectedIds={selectedCategoryIds}
            onChange={setSelectedCategoryIds}
            language={language}
            typeHint={catBreakdownType}
          />

          {(accountFilter !== 'all' || selectedCategoryIds.length > 0 || periodMode !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setPeriodMode('all');
                setAccountFilter('all');
                setSelectedCategoryIds([]);
              }}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-neutral-200 bg-neutral-50 px-3 text-xs font-semibold text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-300 dark:hover:bg-neutral-800 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{isBn ? 'রিসেট' : 'Reset'}</span>
            </button>
          )}
        </div>

        <SelectedCategoryChips
          categories={categories}
          selectedIds={selectedCategoryIds}
          onChange={setSelectedCategoryIds}
          language={language}
        />

        {selectedCategoryIds.length > 0 && onOpenInTransactions && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200/70 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-900/70 dark:bg-emerald-950/35 dark:text-emerald-200">
            <span>
              {isBn
                ? `বাছাইকৃত ${selectedCategoryIds.length} টি ক্যাটাগরির হিসাব দেখানো হচ্ছে।`
                : `Showing report for ${selectedCategoryIds.length} selected category(ies).`}
            </span>
            <button
              type="button"
              onClick={() => openCategoryInList(selectedCategoryIds)}
              className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:underline dark:text-emerald-300"
            >
              <span>{isBn ? 'সব লেনদেন তালিকায় দেখুন' : 'View in History'}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Separated SAR and BDT Period Summary Cards */}
      <div ref={summaryRef} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
            {language === 'bn' ? 'সময়ভিত্তিক সারসংক্ষেপ' : 'Period Summary'} · {periodDisplayLabel}
          </p>
          <ExportMediaButtons
            targetRef={summaryRef}
            filenameBase={selectedCategoryFileLabel || (isBn ? 'সারসংক্ষেপ' : 'summary')}
            title={selectedCategoryFileLabel ? `${selectedCategoryFileLabel} · ${periodDisplayLabel}` : `${language === 'bn' ? 'সারসংক্ষেপ' : 'Summary'} · ${periodDisplayLabel}`}
            isDark={isDark}
            isBengali={language === 'bn'}
            compact
            onNotify={onNotify}
          />
        </div>
        <div className={`grid grid-cols-1 gap-4 ${activeCurrencies.length >= 3 ? 'md:grid-cols-2 xl:grid-cols-3' : 'lg:grid-cols-2'}`}>
        {activeCurrencies.map((curr) => {
          const data: CurrencyBreakdown = periodSummaries[curr] ?? {
            currency: curr,
            balance: 0,
            income: 0,
            expense: 0,
            localExpense: 0,
            remittance: 0,
            loanRepaid: 0,
            invested: 0,
          };
          const title = `${getCurrencyName(curr, language)} (${curr})`;
          const isBdt = curr === 'BDT';
          return (
          <div
            key={curr}
            data-export-keep-together="true"
            className={
              isBdt
                ? 'flex h-full flex-col justify-between rounded-2xl bg-[#163E54] p-4 text-white shadow-sm dark:bg-[#0F2C3C]'
                : 'flex h-full flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#121D18]'
            }
          >
            <div className="flex items-center justify-between gap-2">
              <h2
                className={`min-w-0 truncate text-sm font-semibold ${
                  isBdt ? 'text-white' : 'text-neutral-800 dark:text-neutral-100'
                }`}
              >
                {title} · {periodDisplayLabel}
              </h2>
              <button
                type="button"
                onClick={() => revealCategoryCurrency(curr)}
                className={`shrink-0 inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  !hiddenCategoryCurrencies.includes(curr)
                    ? isBdt
                      ? 'bg-white/20 text-white'
                      : 'bg-emerald-700 text-white dark:bg-emerald-600'
                    : isBdt
                      ? 'text-sky-100 hover:bg-white/10'
                      : 'text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/60'
                }`}
              >
                {hiddenCategoryCurrencies.includes(curr) ? (
                  <>
                    <Eye className="h-3 w-3" />
                    <span>{language === 'bn' ? 'আন-হাইড' : 'Unhide'}</span>
                  </>
                ) : (
                  <>
                    <Eye className="h-3 w-3" />
                    <span>{language === 'bn' ? 'ক্যাটাগরি' : 'Categories'}</span>
                  </>
                )}
              </button>
            </div>
            {isBdt ? (
              <div className="mt-3 grid grid-cols-4 gap-x-1.5 border-t border-white/15 pt-3 sm:gap-x-2.5">
                <div className="min-w-0">
                  <p className="truncate text-[10px] leading-tight text-sky-100/80 sm:text-[11px]">
                    {language === 'bn' ? 'মোট আয়' : 'Income'}
                  </p>
                  <p className="mt-0.5 break-words font-mono text-[11px] font-semibold leading-tight tabular-nums text-emerald-200 sm:text-xs">
                    {formatMoney(data.income, curr, currencyDisplay)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[10px] leading-tight text-sky-100/80 sm:text-[11px]">
                    {language === 'bn' ? 'ঋণ পরিশোধ' : 'Loan Paid'}
                  </p>
                  <p className="mt-0.5 break-words font-mono text-[11px] font-semibold leading-tight tabular-nums text-amber-200 sm:text-xs">
                    {formatMoney(data.loanRepaid, curr, currencyDisplay)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[10px] leading-tight text-sky-100/80 sm:text-[11px]">
                    {language === 'bn' ? 'বিনিয়োগ' : 'Invest'}
                  </p>
                  <p className="mt-0.5 break-words font-mono text-[11px] font-semibold leading-tight tabular-nums text-sky-200 sm:text-xs">
                    {formatMoney(data.invested, curr, currencyDisplay)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[10px] leading-tight text-sky-100/80 sm:text-[11px]">
                    {language === 'bn' ? 'মোট ব্যয়' : 'Expense'}
                  </p>
                  <p className="mt-0.5 break-words font-mono text-[11px] font-semibold leading-tight tabular-nums text-white sm:text-xs">
                    {formatMoney(data.expense, curr, currencyDisplay)}
                  </p>
                </div>
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-3 gap-x-2 border-t border-neutral-100 pt-3 dark:border-neutral-800 sm:gap-x-3">
                <div className="min-w-0">
                  <p className="truncate text-[10px] leading-tight text-neutral-500 dark:text-neutral-400 sm:text-[11px]">
                    {language === 'bn' ? 'মোট আয়' : 'Total Income'}
                  </p>
                  <p className="mt-0.5 break-words font-mono text-[11px] font-semibold leading-tight tabular-nums text-emerald-700 dark:text-emerald-400 sm:text-xs">
                    {formatMoney(data.income, curr, currencyDisplay)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[10px] leading-tight text-neutral-500 dark:text-neutral-400 sm:text-[11px]">
                    {language === 'bn' ? 'লোকাল খরচ' : 'Local Expense'}
                  </p>
                  <p className="mt-0.5 break-words font-mono text-[11px] font-semibold leading-tight tabular-nums text-neutral-900 dark:text-neutral-100 sm:text-xs">
                    {formatMoney(data.localExpense, curr, currencyDisplay)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[10px] leading-tight text-neutral-500 dark:text-neutral-400 sm:text-[11px]">
                    {language === 'bn' ? 'মোট রেমিট্যান্স' : 'Remittance'}
                  </p>
                  <p className="mt-0.5 break-words font-mono text-[11px] font-semibold leading-tight tabular-nums text-sky-700 dark:text-sky-400 sm:text-xs">
                    {formatMoney(data.remittance, curr, currencyDisplay)}
                  </p>
                </div>
              </div>
            )}
          </div>
          );
        })}
        </div>
      </div>

      {/* BDT 3D Pie Chart (মোট ব্যয়, মোট ঋণ পরিশোধ, মোট বিনিয়োগ) */}
      <section
        ref={pieChartRef}
        data-export-keep-together="true"
        className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]"
      >
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
              {language === 'bn'
                ? `BDT ৩ডি পাই চার্ট · ${periodDisplayLabel}`
                : `BDT 3D Breakdown · ${periodDisplayLabel}`}
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {language === 'bn'
                ? 'মোট ব্যয়, মোট ঋণ পরিশোধ ও মোট বিনিয়োগের শতকরা ও টাকার হিসাব'
                : 'Share of total expenses, loan repayments, and investments in BDT'}
            </p>
          </div>
          <ExportMediaButtons
            targetRef={pieChartRef}
            filenameBase={`ruhul-finance-bdt-pie3d-${periodFileSlug}`}
            title={
              language === 'bn'
                ? `BDT ৩ডি পাই চার্ট (${periodDisplayLabel})`
                : `BDT 3D Pie Chart (${periodDisplayLabel})`
            }
            isDark={isDark}
            isBengali={language === 'bn'}
            compact
            onNotify={onNotify}
          />
        </div>

        {bdtPieData.total <= 0 ? (
          <p className="py-12 text-center text-sm text-neutral-500 dark:text-neutral-400">
            {language === 'bn'
              ? 'এই সময়ে BDT-তে কোনো ব্যয়, ঋণ পরিশোধ বা বিনিয়োগের তথ্য নেই।'
              : 'No BDT expense, loan repayment, or investment data for this period.'}
          </p>
        ) : (
          <BdtPie3DChart
            slices={bdtPieData.slices}
            total={bdtPieData.total}
            currencyDisplay={currencyDisplay}
            isDark={isDark}
            language={language}
          />
        )}
      </section>

      {/* Category-wise Expense Charts (all currencies with expenses + persistent hide/unhide) */}
      <div className="space-y-4">
        <div
          data-export-ignore="true"
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-[#121D18]"
        >
          <div className="min-w-0 space-y-0.5">
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-50">
              {catBreakdownType === 'expense'
                ? t.reports.categoryExpenses
                : isBn
                  ? 'ক্যাটাগরি অনুযায়ী আয়'
                  : 'Category-wise Income'}
            </h3>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              {isBn
                ? 'যেকোনো ক্যাটাগরিতে চাপ দিলে কোন ব্যাংক থেকে ও কী কারণে হয়েছে তা বিস্তারিত দেখাবে।'
                : 'Tap any category row or bar to see per-bank breakdown and all entries.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Expense / Income Category Toggle */}
            <div className="flex items-center gap-1 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800/80">
              <button
                type="button"
                onClick={() => setCatBreakdownType('expense')}
                className={`min-h-[32px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  catBreakdownType === 'expense'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-neutral-600 dark:text-neutral-300'
                }`}
              >
                {isBn ? 'ব্যয়' : 'Expense'}
              </button>
              <button
                type="button"
                onClick={() => setCatBreakdownType('income')}
                className={`min-h-[32px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  catBreakdownType === 'income'
                    ? 'bg-emerald-700 text-white shadow-xs dark:bg-emerald-600'
                    : 'text-neutral-600 dark:text-neutral-300'
                }`}
              >
                {isBn ? 'আয়' : 'Income'}
              </button>
            </div>

            {categoryBreakdownsByCurrency.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {categoryBreakdownsByCurrency.map(({ currency: curr }) => {
                  const isHidden = hiddenCategoryCurrencies.includes(curr);
                  return (
                    <button
                      key={curr}
                      type="button"
                      onClick={() => toggleCategoryCurrency(curr)}
                      aria-pressed={!isHidden}
                      title={
                        isHidden
                          ? isBn
                            ? `${curr} আন-হাইড করুন`
                            : `Unhide ${curr}`
                          : isBn
                            ? `${curr} হাইড করুন`
                            : `Hide ${curr}`
                      }
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                        isHidden
                          ? 'border-neutral-200 bg-neutral-100 text-neutral-500 hover:bg-neutral-200/70 dark:border-neutral-700 dark:bg-neutral-800/70 dark:text-neutral-400'
                          : 'border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800 dark:border-emerald-600 dark:bg-emerald-600'
                      }`}
                    >
                      {isHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      <span className={isHidden ? 'line-through' : ''}>{curr}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {categoryBreakdownsByCurrency.length === 0 ? (
          <section className="rounded-2xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:bg-[#121D18] dark:text-neutral-400">
            {t.reports.noChartData}
          </section>
        ) : visibleCategoryBreakdowns.length === 0 ? (
          <section className="rounded-2xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:bg-[#121D18] dark:text-neutral-400">
            {language === 'bn'
              ? 'সব কারেন্সি এখন হাইড করা আছে। দেখতে উপরের চোখের আইকনে ক্লিক করে আন-হাইড করুন।'
              : 'All currencies are hidden. Tap an eye button above to unhide any currency.'}
          </section>
        ) : (
          <div
            className={`grid grid-cols-1 gap-6 ${
              visibleCategoryBreakdowns.length >= 2 ? 'xl:grid-cols-2' : ''
            }`}
          >
            {visibleCategoryBreakdowns.map(({ currency: curr, items }) => (
              <section
                key={curr}
                ref={(el) => {
                  categoryCardRefs.current[curr] = el;
                }}
                className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]"
              >
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <h3 className="truncate text-base font-semibold text-neutral-900 dark:text-neutral-50">
                      {catBreakdownType === 'expense'
                        ? t.reports.categoryExpenses
                        : isBn
                          ? 'ক্যাটাগরি অনুযায়ী আয়'
                          : 'Category-wise Income'}{' '}
                      ({curr})
                    </h3>
                    <button
                      data-export-ignore="true"
                      type="button"
                      onClick={() => toggleCategoryCurrency(curr)}
                      aria-label={
                        isBn ? `${curr} হাইড করুন` : `Hide ${curr}`
                      }
                      title={
                        isBn ? `${curr} হাইড করুন` : `Hide ${curr}`
                      }
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
                    >
                      <EyeOff className="h-4 w-4" />
                    </button>
                  </div>
                  <ExportMediaButtons
                    getTargetElement={() => categoryCardRefs.current[curr] ?? null}
                    filenameBase={
                      selectedCategoryFileLabel
                        ? `${selectedCategoryFileLabel}-${curr}`
                        : `${catBreakdownType === 'expense' ? (isBn ? 'ব্যয়-ক্যাটাগরি' : 'expense-categories') : isBn ? 'আয়-ক্যাটাগরি' : 'income-categories'}-${curr}`
                    }
                    title={`${
                      catBreakdownType === 'expense'
                        ? t.reports.categoryExpenses
                        : isBn
                          ? 'ক্যাটাগরি অনুযায়ী আয়'
                          : 'Category-wise Income'
                    } (${curr})`}
                    isDark={isDark}
                    isBengali={isBn}
                    compact
                    onNotify={onNotify}
                  />
                </div>

                <div className="space-y-4">
                  <div
                    data-export-chart="category-bars"
                    className="w-full"
                    style={{ height: `${Math.max(180, Math.min(340, items.length * 42))}px` }}
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={items}
                        layout="vertical"
                        margin={{ top: 0, right: 16, left: 0, bottom: 0 }}
                      >
                        <XAxis type="number" hide />
                        <YAxis
                          type="category"
                          dataKey="name"
                          width={120}
                          tick={{ fontSize: 11, fill: '#64748b' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          formatter={(value) => formatMoney(Number(value), curr, currencyDisplay)}
                          contentStyle={{ borderRadius: '12px', fontSize: '12px' }}
                        />
                        <Bar
                          dataKey="value"
                          radius={[0, 6, 6, 0]}
                          maxBarSize={22}
                          className="cursor-pointer"
                          onClick={(data) => {
                            const clicked = data?.payload as { id: string; name: string } | undefined;
                            if (!clicked) return;
                            setDrilldownTarget({
                              currency: curr,
                              categoryId: clicked.id,
                              categoryName: clicked.name,
                              kind: catBreakdownType,
                            });
                          }}
                        >
                          {items.map((entry) => (
                            <Cell key={entry.id} fill={entry.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {items.map((item) => (
                      <button
                        key={item.id}
                        data-export-row="true"
                        data-bar-name={item.name}
                        data-bar-pct={String(item.pct)}
                        data-bar-color={item.color}
                        data-bar-count={String(item.count)}
                        type="button"
                        onClick={() =>
                          setDrilldownTarget({
                            currency: curr,
                            categoryId: item.id,
                            categoryName: item.name,
                            kind: catBreakdownType,
                          })
                        }
                        className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left text-sm transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800/50"
                      >
                        <span className="min-w-0 flex-1 break-words leading-snug text-neutral-700 dark:text-neutral-300">
                          <span className="font-medium text-neutral-900 dark:text-neutral-100">
                            {item.name}
                          </span>{' '}
                          ·{' '}
                          <span className="whitespace-nowrap text-xs text-neutral-400">
                            {item.pct > 0 && item.pct < 0.1
                              ? '<0.1%'
                              : item.pct < 1 && item.pct > 0
                                ? `${item.pct.toFixed(1)}%`
                                : `${Math.round(item.pct)}%`}
                          </span>{' '}
                          <span className="whitespace-nowrap text-[11px] text-neutral-400">
                            ({item.count} {isBn ? 'টি' : 'entries'})
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1">
                          <span
                            className={`whitespace-nowrap font-mono text-sm font-semibold leading-snug tabular-nums ${
                              catBreakdownType === 'income'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-neutral-900 dark:text-neutral-100'
                            }`}
                          >
                            {catBreakdownType === 'income' ? '+' : ''}
                            {formatMoney(item.value, curr, currencyDisplay)}
                          </span>
                          <ChevronRight className="h-4 w-4 text-neutral-400" />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      {/* Account-wise balances */}
      <div className="grid grid-cols-1 gap-6">

        {/* Account-wise balances */}
        <section ref={accountsRef} className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
              {t.reports.accountBalances}
            </h3>
            <ExportMediaButtons
              targetRef={accountsRef}
              filenameBase={`ruhul-finance-balances-${periodFileSlug}`}
              title={t.reports.accountBalances}
              isDark={isDark}
              isBengali={language === 'bn'}
              compact
              onNotify={onNotify}
            />
          </div>

          <div className="space-y-4">
            {activeCurrencies
              .filter((curr) => accounts.some((a) => a.currency === curr))
              .map((curr) => (
                <div key={curr}>
                  <p className="mb-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                    {curr}
                  </p>
                  <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {accounts
                      .filter((a) => a.currency === curr)
                      .map((acc) => (
                        <div key={acc.id} data-export-row="true" className="flex items-start justify-between gap-3 py-2.5 text-sm">
                          <span className="min-w-0 flex-1 break-words font-medium leading-snug text-neutral-800 dark:text-neutral-200">
                            {acc.name}
                          </span>
                          <span className="shrink-0 whitespace-nowrap font-mono font-semibold leading-snug tabular-nums text-neutral-900 dark:text-neutral-100">
                            {formatMoney(balances[acc.id] ?? 0, curr, currencyDisplay)}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              ))}
          </div>
        </section>
      </div>

      {/* Category Drill-Down Modal (portaled to body for reliable viewport centering) */}
      {drilldownTarget &&
        drilldownDetails &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-export-ignore="true"
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-3 sm:p-4"
            onClick={() => setDrilldownTarget(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="cat-drilldown-title"
              className="flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-xl dark:border-neutral-800 dark:bg-[#121D18]"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="flex items-start justify-between gap-3 border-b border-neutral-100 px-5 py-4 dark:border-neutral-800">
                <div className="min-w-0">
                  <p
                    className={`text-[11px] font-bold uppercase tracking-wide ${
                      drilldownTarget.kind === 'income'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {drilldownTarget.kind === 'income'
                      ? isBn
                        ? 'আয়ের ক্যাটাগরি বিস্তারিত'
                        : 'Income Category Details'
                      : isBn
                        ? 'ব্যয়ের ক্যাটাগরি বিস্তারিত'
                        : 'Expense Category Details'}
                  </p>
                  <h2
                    id="cat-drilldown-title"
                    className="mt-0.5 break-words text-lg font-bold text-neutral-900 dark:text-neutral-50"
                  >
                    {drilldownTarget.categoryName} · {drilldownTarget.currency}
                  </h2>
                  <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                    {periodDisplayLabel} · {drilldownDetails.txs.length}{' '}
                    {isBn ? 'টি লেনদেন' : 'entries'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDrilldownTarget(null)}
                  aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Scrollable Exportable Content */}
              <div className="flex-1 overflow-y-auto px-5 py-4">
                <div ref={drilldownRef} className="space-y-4">
                  {/* Total card */}
                  <div
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 ${
                      drilldownTarget.kind === 'income'
                        ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/70 dark:bg-emerald-950/35'
                        : 'border-rose-200 bg-rose-50/70 dark:border-rose-900/70 dark:bg-rose-950/35'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                        {isBn ? 'সর্বমোট' : 'Total'} ({drilldownTarget.categoryName})
                      </p>
                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        {periodDisplayLabel} · {drilldownTarget.currency}
                      </p>
                    </div>
                    <p
                      className={`font-mono text-xl font-bold tabular-nums ${
                        drilldownTarget.kind === 'income'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {drilldownTarget.kind === 'income' ? '+' : '-'}
                      {formatMoney(
                        drilldownDetails.total,
                        drilldownTarget.currency,
                        currencyDisplay
                      )}
                    </p>
                  </div>

                  {/* Per-bank breakdown */}
                  {drilldownDetails.byBank.length > 0 && (
                    <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5 dark:border-neutral-800 dark:bg-[#0D1612]">
                      <p className="mb-2 text-xs font-semibold text-neutral-800 dark:text-neutral-100">
                        {isBn
                          ? 'কোন কোন ব্যাংক / একাউন্ট থেকে হয়েছে:'
                          : 'Breakdown by Bank / Account:'}
                      </p>
                      <div className="space-y-1.5">
                        {drilldownDetails.byBank.map((bank) => (
                          <div
                            key={bank.accountId}
                            data-export-row="true"
                            className="flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="min-w-0 truncate font-medium text-neutral-700 dark:text-neutral-200">
                              {bank.name}{' '}
                              <span className="text-[10px] font-normal text-neutral-400">
                                ({bank.count} {isBn ? 'টি' : 'entries'})
                              </span>
                            </span>
                            <span
                              className={`shrink-0 font-mono font-semibold tabular-nums ${
                                drilldownTarget.kind === 'income'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-rose-700 dark:text-rose-400'
                              }`}
                            >
                              {drilldownTarget.kind === 'income' ? '+' : '-'}
                              {formatMoney(
                                bank.amount,
                                drilldownTarget.currency,
                                currencyDisplay
                              )}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Transaction rows */}
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                      {isBn
                        ? `সকল লেনদেনের বিস্তারিত (${drilldownDetails.txs.length} টি)`
                        : `All Entries (${drilldownDetails.txs.length})`}
                    </p>
                    {drilldownDetails.txs.length === 0 ? (
                      <p className="py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                        {isBn ? 'কোনো লেনদেন পাওয়া যায়নি।' : 'No entries found.'}
                      </p>
                    ) : (
                      <div className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 px-3.5 dark:divide-neutral-800 dark:border-neutral-800">
                        {drilldownDetails.txs.map((tx) => {
                          const accName =
                            accountNameById.get(tx.accountId) ??
                            (isBn ? 'অজানা একাউন্ট' : 'Unknown');
                          return (
                            <div
                              key={tx.id}
                              data-export-row="true"
                              className="flex items-start justify-between gap-3 py-2.5 text-xs"
                            >
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <p className="break-words font-semibold text-neutral-900 dark:text-neutral-100">
                                  {tx.description}
                                </p>
                                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                                  {accName} · {formatDisplayDate(tx.date)}
                                </p>
                                {tx.notes && (
                                  <p className="break-words text-[11px] text-neutral-500 dark:text-neutral-400">
                                    {tx.notes}
                                  </p>
                                )}
                              </div>
                              <span
                                className={`shrink-0 whitespace-nowrap font-mono text-sm font-semibold tabular-nums ${
                                  drilldownTarget.kind === 'income'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-rose-700 dark:text-rose-400'
                                }`}
                              >
                                {drilldownTarget.kind === 'income' ? '+' : '-'}
                                {formatMoney(
                                  tx.amount,
                                  tx.currency,
                                  currencyDisplay
                                )}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Modal Footer with Export & Open in List */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 px-5 py-3 dark:border-neutral-800">
                <ExportMediaButtons
                  targetRef={drilldownRef}
                  filenameBase={`${sanitizeFilenamePart(drilldownTarget.categoryName)}-${drilldownTarget.currency}`}
                  title={`${drilldownTarget.categoryName} (${drilldownTarget.currency}) · ${periodDisplayLabel}`}
                  isDark={isDark}
                  isBengali={isBn}
                  compact
                  onNotify={onNotify}
                />
                {onOpenInTransactions && (
                  <button
                    type="button"
                    onClick={() =>
                      openCategoryInList(
                        [drilldownTarget.categoryId],
                        drilldownTarget.currency,
                        drilldownTarget.kind
                      )
                    }
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600"
                  >
                    <span>{isBn ? 'তালিকায় খুলুন' : 'Open in History'}</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
