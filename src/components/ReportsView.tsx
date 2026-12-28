import React, { useMemo, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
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
  formatMoney,
  getCurrentMonthKey,
  getTodayIso,
  isRemittanceCategoryName,
  isRemittanceTx,
  isTxCountedAsExpense,
  isVatFeeTx,
} from '../utils/finance';
import { ExportMediaButtons } from './ExportMediaButtons';
import { getActiveCurrencies, getCurrencyName } from '../utils/currencies';

interface ReportsViewProps {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  currencyDisplay: CurrencyDisplay;
  defaultCurrency: Currency;
  language: Language;
  isDark: boolean;
  t: Translations;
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
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:justify-between">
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
            className="flex items-center justify-between gap-3 rounded-xl border border-neutral-100 bg-neutral-50/70 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-[#0D1612]"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className="h-3.5 w-3.5 shrink-0 rounded-sm shadow-xs"
                style={{ backgroundColor: s.color }}
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-neutral-800 dark:text-neutral-100">
                  {s.label}
                </p>
                <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  {s.pct}%
                </p>
              </div>
            </div>
            <p className="shrink-0 whitespace-nowrap font-mono text-sm font-bold tabular-nums text-neutral-900 dark:text-neutral-50">
              {formatMoney(s.value, 'BDT', currencyDisplay)}
            </p>
          </div>
        ))}

        <div className="flex items-center justify-between gap-3 border-t border-neutral-200 px-3.5 pt-2.5 dark:border-neutral-800">
          <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
            {language === 'bn' ? 'মোট BDT আউটফ্লো' : 'Total BDT Outflow'}
          </span>
          <span className="whitespace-nowrap font-mono text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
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
  onNotify,
}) => {
  const pageRef = useRef<HTMLDivElement | null>(null);
  const summaryRef = useRef<HTMLDivElement | null>(null);
  const pieChartRef = useRef<HTMLElement | null>(null);
  const categoryCardRefs = useRef<Record<string, HTMLElement | null>>({});
  const accountsRef = useRef<HTMLElement | null>(null);
  const [periodMode, setPeriodMode] = useState<PeriodMode>('all');
  const [selectedDate, setSelectedDate] = useState(getTodayIso());
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey());
  const [selectedYear, setSelectedYear] = useState(String(new Date().getFullYear()));
  const [hiddenCategoryCurrencies, setHiddenCategoryCurrencies] = useState<string[]>(() =>
    readHiddenCategoryCurrencies()
  );
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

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

  const filteredPeriodTxs = useMemo(() => {
    return transactions.filter((tx) => {
      if (periodPrefix && !tx.date.startsWith(periodPrefix)) return false;
      if (accountFilter !== 'all' && tx.accountId !== accountFilter) return false;
      if (categoryFilter !== 'all' && tx.categoryId !== categoryFilter) return false;
      return true;
    });
  }, [transactions, periodPrefix, accountFilter, categoryFilter]);

  const activeCurrencies = useMemo(
    () => getActiveCurrencies({ accounts, transactions, defaultCurrency }),
    [accounts, transactions, defaultCurrency]
  );

  const balances = useMemo(
    () => computeAllAccountBalances(accounts, transactions),
    [accounts, transactions]
  );

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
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

  const categoryBreakdownsByCurrency = useMemo(() => {
    const byCurr = new Map<string, Map<string, number>>();
    for (const tx of filteredPeriodTxs) {
      if (!isTxCountedAsExpense(tx) || tx.amount <= 0) continue;
      let currTotals = byCurr.get(tx.currency);
      if (!currTotals) {
        currTotals = new Map<string, number>();
        byCurr.set(tx.currency, currTotals);
      }
      const key = isRemittanceTx(tx, categoryMap)
        ? '__remittance__'
        : tx.categoryId
          ? tx.categoryId
          : isVatFeeTx(tx, categoryMap)
            ? '__vat_fee__'
            : 'uncategorized';
      currTotals.set(key, (currTotals.get(key) ?? 0) + tx.amount);
    }

    const orderedCurrs = Array.from(
      new Set([
        ...activeCurrencies.filter((c) => byCurr.has(c)),
        ...Array.from(byCurr.keys()),
      ])
    );

    return orderedCurrs.map((curr) => {
      const totals = byCurr.get(curr)!;
      const entries = Array.from(totals.entries())
        .map(([catId, value]) => ({
          id: catId,
          name:
            catId === '__remittance__'
              ? language === 'bn'
                ? 'রেমিট্যান্স'
                : 'Remittance'
              : catId === '__vat_fee__'
                ? language === 'bn'
                  ? 'ভ্যাট / ট্যাক্স ও ফি'
                  : 'VAT / Transfer Fee'
                : categories.find((c) => c.id === catId)?.name ?? 'Other',
          value,
        }))
        .sort((a, b) => b.value - a.value);
      const total = entries.reduce((sum, e) => sum + e.value, 0);
      return {
        currency: curr,
        total,
        items: entries.map((e, idx) => ({
          ...e,
          pct: total > 0 ? (e.value / total) * 100 : 0,
          color: CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
        })),
      };
    });
  }, [filteredPeriodTxs, activeCurrencies, categories, categoryMap, language]);

  const visibleCategoryBreakdowns = useMemo(
    () =>
      categoryBreakdownsByCurrency.filter(
        (group) => !hiddenCategoryCurrencies.includes(group.currency)
      ),
    [categoryBreakdownsByCurrency, hiddenCategoryCurrencies]
  );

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
          filenameBase={`ruhul-finance-report-${periodMode}-${periodFileSlug}`}
          title={`${t.reports.title} · ${periodDisplayLabel}`}
          isDark={isDark}
          isBengali={language === 'bn'}
          onNotify={onNotify}
        />
      </div>

      {/* Filters toolbar */}
      <div data-export-ignore="true" className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#121D18]">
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

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className={selectClass}
        >
          <option value="all">All Categories</option>
          {categories
            .filter((c) => !isRemittanceCategoryName(c.name))
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.type})
              </option>
            ))}
        </select>
      </div>

      {/* Separated SAR and BDT Period Summary Cards */}
      <div ref={summaryRef} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
            {language === 'bn' ? 'সময়ভিত্তিক সারসংক্ষেপ' : 'Period Summary'} · {periodDisplayLabel}
          </p>
          <ExportMediaButtons
            targetRef={summaryRef}
            filenameBase={`ruhul-finance-summary-${periodFileSlug}`}
            title={`${language === 'bn' ? 'সারসংক্ষেপ' : 'Summary'} · ${periodDisplayLabel}`}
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
      <section ref={pieChartRef} className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]">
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
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-50">
              {t.reports.categoryExpenses}
            </h3>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              {language === 'bn'
                ? 'চোখের আইকনে ক্লিক করে যেকোনো কারেন্সি হাইড বা আন-হাইড করুন — পরিবর্তন স্থায়ীভাবে সেভ থাকবে।'
                : 'Tap the eye icon to hide or unhide any currency — your preference stays saved.'}
            </p>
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
                        ? language === 'bn'
                          ? `${curr} আন-হাইড করুন`
                          : `Unhide ${curr}`
                        : language === 'bn'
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
                      {t.reports.categoryExpenses} ({curr})
                    </h3>
                    <button
                      data-export-ignore="true"
                      type="button"
                      onClick={() => toggleCategoryCurrency(curr)}
                      aria-label={
                        language === 'bn' ? `${curr} হাইড করুন` : `Hide ${curr}`
                      }
                      title={
                        language === 'bn' ? `${curr} হাইড করুন` : `Hide ${curr}`
                      }
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
                    >
                      <EyeOff className="h-4 w-4" />
                    </button>
                  </div>
                  <ExportMediaButtons
                    getTargetElement={() => categoryCardRefs.current[curr] ?? null}
                    filenameBase={`ruhul-finance-categories-${curr}-${periodFileSlug}`}
                    title={`${t.reports.categoryExpenses} (${curr})`}
                    isDark={isDark}
                    isBengali={language === 'bn'}
                    compact
                    onNotify={onNotify}
                  />
                </div>

                <div className="space-y-4">
                  <div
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
                        <Bar dataKey="value" radius={[0, 6, 6, 0]} maxBarSize={22}>
                          {items.map((entry) => (
                            <Cell key={entry.id} fill={entry.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {items.map((item) => (
                      <div key={item.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                        <span className="min-w-0 flex-1 break-words leading-snug text-neutral-700 dark:text-neutral-300">
                          {item.name} ·{' '}
                          <span className="whitespace-nowrap text-xs text-neutral-400">
                            {item.pct > 0 && item.pct < 0.1
                              ? '<0.1%'
                              : item.pct < 1 && item.pct > 0
                                ? `${item.pct.toFixed(1)}%`
                                : `${Math.round(item.pct)}%`}
                          </span>
                        </span>
                        <span className="shrink-0 whitespace-nowrap font-mono text-sm font-semibold leading-snug tabular-nums text-neutral-900 dark:text-neutral-100">
                          {formatMoney(item.value, curr, currencyDisplay)}
                        </span>
                      </div>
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
                        <div key={acc.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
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
    </div>
  );
};
