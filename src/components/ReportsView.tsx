import React, { useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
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
  formatCompactMoney,
  formatMoney,
  formatMonthLabel,
  getCurrentMonthKey,
  getLastNMonthKeys,
  getTodayIso,
  isTxCountedAsExpense,
  isTxCountedAsIncome,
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
  const barChartRef = useRef<HTMLElement | null>(null);
  const areaChartRef = useRef<HTMLElement | null>(null);
  const categoryRef = useRef<HTMLElement | null>(null);
  const accountsRef = useRef<HTMLElement | null>(null);
  const [periodMode, setPeriodMode] = useState<PeriodMode>('all');
  const [selectedDate, setSelectedDate] = useState(getTodayIso());
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey());
  const [selectedYear, setSelectedYear] = useState(String(new Date().getFullYear()));
  const [chartCurrency, setChartCurrency] = useState<Currency>(defaultCurrency);
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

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

  const periodSummaries = useMemo(() => {
    const map: Record<string, { income: number; expense: number; savings: number }> = {};
    for (const curr of activeCurrencies) {
      map[curr] = { income: 0, expense: 0, savings: 0 };
    }
    for (const tx of filteredPeriodTxs) {
      if (!map[tx.currency]) map[tx.currency] = { income: 0, expense: 0, savings: 0 };
      if (isTxCountedAsIncome(tx)) map[tx.currency].income += tx.amount;
      else if (isTxCountedAsExpense(tx)) map[tx.currency].expense += tx.amount;
    }
    for (const curr of Object.keys(map)) {
      map[curr].savings = map[curr].income - map[curr].expense;
    }
    return map;
  }, [activeCurrencies, filteredPeriodTxs]);

  // Chart data strictly for selected single currency (never mixing currencies)
  const activeCurrencySummary = periodSummaries[chartCurrency] ?? { income: 0, expense: 0, savings: 0 };

  const trendSeries = useMemo(() => {
    if (periodMode === 'all') {
      const monthSet = new Set<string>();
      for (const tx of transactions) {
        if (tx.currency === chartCurrency && tx.date && tx.date.length >= 7) {
          if (accountFilter !== 'all' && tx.accountId !== accountFilter) continue;
          if (categoryFilter !== 'all' && tx.categoryId !== categoryFilter) continue;
          monthSet.add(tx.date.slice(0, 7));
        }
      }
      const months =
        monthSet.size > 0
          ? Array.from(monthSet).sort()
          : getLastNMonthKeys(6, getCurrentMonthKey());
      return months.map((mk) => {
        let income = 0;
        let expense = 0;
        for (const tx of transactions) {
          if (tx.currency !== chartCurrency || !tx.date.startsWith(mk)) continue;
          if (accountFilter !== 'all' && tx.accountId !== accountFilter) continue;
          if (categoryFilter !== 'all' && tx.categoryId !== categoryFilter) continue;
          if (isTxCountedAsIncome(tx)) income += tx.amount;
          else if (isTxCountedAsExpense(tx)) expense += tx.amount;
        }
        return {
          label: formatMonthLabel(mk),
          income,
          expense,
          savings: income - expense,
        };
      });
    }

    if (periodMode === 'yearly') {
      const months = Array.from({ length: 12 }, (_, i) => `${selectedYear}-${String(i + 1).padStart(2, '0')}`);
      return months.map((mk) => {
        let income = 0;
        let expense = 0;
        for (const tx of transactions) {
          if (tx.currency !== chartCurrency || !tx.date.startsWith(mk)) continue;
          if (accountFilter !== 'all' && tx.accountId !== accountFilter) continue;
          if (categoryFilter !== 'all' && tx.categoryId !== categoryFilter) continue;
          if (isTxCountedAsIncome(tx)) income += tx.amount;
          else if (isTxCountedAsExpense(tx)) expense += tx.amount;
        }
        return {
          label: mk.slice(5),
          income,
          expense,
          savings: income - expense,
        };
      });
    }

    if (periodMode === 'daily') {
      const [y, m, d] = selectedDate.split('-').map(Number);
      const base = new Date(y, m - 1, d);
      const days: string[] = [];
      for (let i = 6; i >= 0; i--) {
        const dt = new Date(base);
        dt.setDate(base.getDate() - i);
        days.push(
          `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
        );
      }
      return days.map((iso) => {
        let income = 0;
        let expense = 0;
        for (const tx of transactions) {
          if (tx.currency !== chartCurrency || tx.date !== iso) continue;
          if (accountFilter !== 'all' && tx.accountId !== accountFilter) continue;
          if (categoryFilter !== 'all' && tx.categoryId !== categoryFilter) continue;
          if (isTxCountedAsIncome(tx)) income += tx.amount;
          else if (isTxCountedAsExpense(tx)) expense += tx.amount;
        }
        return {
          label: iso.slice(5),
          income,
          expense,
          savings: income - expense,
        };
      });
    }

    // Monthly mode: show last 6 months ending at selectedMonth
    const monthKeys = getLastNMonthKeys(6, selectedMonth);
    return monthKeys.map((mk) => {
      let income = 0;
      let expense = 0;
      for (const tx of transactions) {
        if (tx.currency !== chartCurrency || !tx.date.startsWith(mk)) continue;
        if (accountFilter !== 'all' && tx.accountId !== accountFilter) continue;
        if (categoryFilter !== 'all' && tx.categoryId !== categoryFilter) continue;
        if (isTxCountedAsIncome(tx)) income += tx.amount;
        else if (isTxCountedAsExpense(tx)) expense += tx.amount;
      }
      return {
        label: formatMonthLabel(mk).split(' ')[0],
        income,
        expense,
        savings: income - expense,
      };
    });
  }, [periodMode, selectedDate, selectedMonth, selectedYear, transactions, chartCurrency, accountFilter, categoryFilter]);

  const categoryBreakdown = useMemo(() => {
    const totals = new Map<string, number>();
    for (const tx of filteredPeriodTxs) {
      if (tx.currency !== chartCurrency || !isTxCountedAsExpense(tx)) continue;
      const key = tx.categoryId ?? 'uncategorized';
      totals.set(key, (totals.get(key) ?? 0) + tx.amount);
    }
    const entries = Array.from(totals.entries())
      .map(([catId, value]) => ({
        name: categories.find((c) => c.id === catId)?.name ?? 'Other',
        value,
      }))
      .sort((a, b) => b.value - a.value);
    const total = entries.reduce((sum, e) => sum + e.value, 0);
    return entries.map((e, idx) => ({
      ...e,
      pct: total > 0 ? Math.round((e.value / total) * 100) : 0,
      color: CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
    }));
  }, [filteredPeriodTxs, chartCurrency, categories]);

  const balances = useMemo(
    () => computeAllAccountBalances(accounts, transactions),
    [accounts, transactions]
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
          {categories.map((c) => (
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
          const data = periodSummaries[curr] ?? { income: 0, expense: 0, savings: 0 };
          const title = `${getCurrencyName(curr, language)} (${curr})`;
          return (
          <div
            key={curr}
            className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="min-w-0 truncate text-sm font-semibold text-neutral-800 dark:text-neutral-100">
                {title} · {periodDisplayLabel}
              </h2>
              <button
                type="button"
                onClick={() => setChartCurrency(curr)}
                className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  chartCurrency === curr
                    ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                    : 'text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/60'
                }`}
              >
                {chartCurrency === curr ? 'Viewing Charts' : 'Show Charts'}
              </button>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-x-3 gap-y-2">
              <div className="min-w-0">
                <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">{t.dashboard.totalIncome}</p>
                <p className="mt-1 break-words font-mono text-xs font-semibold leading-snug tabular-nums text-emerald-700 dark:text-emerald-400 sm:text-base">
                  {formatMoney(data.income, curr, currencyDisplay)}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">{t.dashboard.totalExpenses}</p>
                <p className="mt-1 break-words font-mono text-xs font-semibold leading-snug tabular-nums text-neutral-900 dark:text-neutral-100 sm:text-base">
                  {formatMoney(data.expense, curr, currencyDisplay)}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">{t.dashboard.totalSavings}</p>
                <p
                  className={`mt-1 break-words font-mono text-xs font-semibold leading-snug tabular-nums sm:text-base ${
                    data.savings >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {formatMoney(data.savings, curr, currencyDisplay)}
                </p>
              </div>
            </div>
          </div>
          );
        })}
        </div>
      </div>

      {/* Charts grid strictly scoped to chartCurrency */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Income vs Expense Chart */}
        <section ref={barChartRef} className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
                {t.reports.incomeVsExpense} ({chartCurrency})
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {periodMode === 'all'
                  ? language === 'bn'
                    ? 'সব মাসের তুলনা'
                    : 'All recorded months'
                  : periodMode === 'daily'
                    ? '7-day window'
                    : periodMode === 'monthly'
                      ? '6-month comparison'
                      : `Months in ${selectedYear}`}
              </p>
            </div>
            <ExportMediaButtons
              targetRef={barChartRef}
              filenameBase={`ruhul-finance-income-expense-${chartCurrency}-${periodFileSlug}`}
              title={`${t.reports.incomeVsExpense} (${chartCurrency})`}
              isDark={isDark}
              isBengali={language === 'bn'}
              compact
              onNotify={onNotify}
            />
          </div>

          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trendSeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.22)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCompactMoney(Number(v), chartCurrency).split(' ')[0]}
                />
                <Tooltip
                  formatter={(value) => formatMoney(Number(value), chartCurrency, currencyDisplay)}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid rgba(148,163,184,0.3)',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="income" name={t.actions.income} fill="#059669" radius={[6, 6, 0, 0]} maxBarSize={28} />
                <Bar dataKey="expense" name={t.actions.expense} fill="#64748b" radius={[6, 6, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Savings Trend Chart */}
        <section ref={areaChartRef} className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
                {t.reports.savingsTrend} ({chartCurrency})
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Net period savings: {formatMoney(activeCurrencySummary.savings, chartCurrency, currencyDisplay)}
              </p>
            </div>
            <ExportMediaButtons
              targetRef={areaChartRef}
              filenameBase={`ruhul-finance-savings-${chartCurrency}-${periodFileSlug}`}
              title={`${t.reports.savingsTrend} (${chartCurrency})`}
              isDark={isDark}
              isBengali={language === 'bn'}
              compact
              onNotify={onNotify}
            />
          </div>

          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendSeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="savingsFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.22)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCompactMoney(Number(v), chartCurrency).split(' ')[0]}
                />
                <Tooltip
                  formatter={(value) => formatMoney(Number(value), chartCurrency, currencyDisplay)}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid rgba(148,163,184,0.3)',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="savings"
                  name={t.dashboard.totalSavings}
                  stroke="#059669"
                  strokeWidth={2.5}
                  fill="url(#savingsFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Category-wise Expense Chart */}
        <section ref={categoryRef} className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
              {t.reports.categoryExpenses} ({chartCurrency})
            </h3>
            <ExportMediaButtons
              targetRef={categoryRef}
              filenameBase={`ruhul-finance-categories-${chartCurrency}-${periodFileSlug}`}
              title={`${t.reports.categoryExpenses} (${chartCurrency})`}
              isDark={isDark}
              isBengali={language === 'bn'}
              compact
              onNotify={onNotify}
            />
          </div>

          {categoryBreakdown.length === 0 ? (
            <p className="py-16 text-center text-sm text-neutral-500 dark:text-neutral-400">
              {t.reports.noChartData}
            </p>
          ) : (
            <div className="space-y-4">
              <div className="h-[200px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={categoryBreakdown}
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
                      formatter={(value) => formatMoney(Number(value), chartCurrency, currencyDisplay)}
                      contentStyle={{ borderRadius: '12px', fontSize: '12px' }}
                    />
                    <Bar dataKey="value" radius={[0, 6, 6, 0]} maxBarSize={22}>
                      {categoryBreakdown.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {categoryBreakdown.map((item) => (
                  <div key={item.name} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                    <span className="min-w-0 flex-1 break-words leading-snug text-neutral-700 dark:text-neutral-300">
                      {item.name} · <span className="whitespace-nowrap text-xs text-neutral-400">{item.pct}%</span>
                    </span>
                    <span className="shrink-0 whitespace-nowrap font-mono text-sm font-semibold leading-snug tabular-nums text-neutral-900 dark:text-neutral-100">
                      {formatMoney(item.value, chartCurrency, currencyDisplay)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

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
