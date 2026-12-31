import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  HandCoins,
  Send,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import {
  Account,
  Category,
  Currency,
  CurrencyDisplay,
  Investment,
  Language,
  Loan,
  NavTab,
  Transaction,
  UnifiedEntryMode,
} from '../types/finance';
import {
  getActiveCurrencies,
  getCurrencyInfo,
  getCurrencyName,
  resolveVisibleOverviewCurrencies,
} from '../utils/currencies';
import { Translations } from '../i18n/translations';
import {
  computeAllAccountBalances,
  computeCurrencyBreakdown,
  computeInvestmentMetrics,
  computeLoanMetrics,
  formatMoney,
  formatMonthLabel,
  getCurrentMonthKey,
  isRemittanceTx,
  isTxCountedAsExpense,
  isTxCountedAsIncome,
} from '../utils/finance';
import { ExportMediaButtons } from './ExportMediaButtons';

interface DashboardViewProps {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  loans: Loan[];
  investments: Investment[];
  currencyDisplay: CurrencyDisplay;
  defaultCurrency: Currency;
  overviewCurrencies?: Currency[];
  overviewMaxCurrencies?: number;
  overviewHiddenAccountIds?: string[];
  overviewSummaryCurrency?: Currency;
  homeRemitCurrency?: Currency;
  language: Language;
  isDark: boolean;
  t: Translations;
  onNavigate: (tab: NavTab) => void;
  onQuickAdd: (mode: UnifiedEntryMode, refId?: string) => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (tx: Transaction) => void;
  editLockEnabled?: boolean;
  onNotify: (msg: string, tone: 'success' | 'error' | 'info') => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  accounts,
  categories,
  transactions,
  loans,
  investments,
  currencyDisplay,
  defaultCurrency,
  overviewCurrencies,
  overviewMaxCurrencies,
  overviewHiddenAccountIds: _overviewHiddenAccountIds,
  overviewSummaryCurrency,
  homeRemitCurrency,
  language,
  isDark,
  t,
  onNavigate,
  onQuickAdd,
  onEditTransaction: _onEditTransaction,
  onDeleteTransaction: _onDeleteTransaction,
  editLockEnabled: _editLockEnabled = false,
  onNotify,
}) => {
  const pageRef = useRef<HTMLDivElement | null>(null);
  const currentMonth = getCurrentMonthKey();
  const [periodMode, setPeriodMode] = useState<'all' | 'this_month' | 'month' | 'year'>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonth);
  const [selectedYear, setSelectedYear] = useState<string>(String(new Date().getFullYear()));

  const availableYears = useMemo(() => {
    const current = new Date().getFullYear();
    const set = new Set<string>([String(current), String(current - 1)]);
    for (const tx of transactions) {
      if (tx.date && tx.date.length >= 4) set.add(tx.date.slice(0, 4));
    }
    return Array.from(set).sort().reverse();
  }, [transactions]);

  const periodPrefix =
    periodMode === 'all'
      ? undefined
      : periodMode === 'this_month'
        ? currentMonth
        : periodMode === 'month'
          ? selectedMonth
          : selectedYear;

  const periodLabel =
    periodMode === 'all'
      ? language === 'bn'
        ? 'সব সময় (সকল তারিখ)'
        : 'All Time'
      : periodMode === 'this_month'
        ? formatMonthLabel(currentMonth)
        : periodMode === 'month'
          ? formatMonthLabel(selectedMonth)
          : selectedYear;

  const activeCurrencies = useMemo(
    () =>
      getActiveCurrencies({
        accounts,
        transactions,
        loans,
        investments,
        defaultCurrency,
        extraCurrencies: overviewCurrencies,
      }),
    [accounts, transactions, loans, investments, defaultCurrency, overviewCurrencies]
  );

  const visibleCurrencies = useMemo(
    () =>
      resolveVisibleOverviewCurrencies(
        activeCurrencies,
        overviewCurrencies,
        overviewMaxCurrencies
      ),
    [activeCurrencies, overviewCurrencies, overviewMaxCurrencies]
  );

  const primarySummaryCurr: Currency = useMemo(() => {
    if (overviewSummaryCurrency && visibleCurrencies.includes(overviewSummaryCurrency)) {
      return overviewSummaryCurrency;
    }
    return visibleCurrencies[0] ?? defaultCurrency ?? 'SAR';
  }, [overviewSummaryCurrency, visibleCurrencies, defaultCurrency]);

  const secondarySummaryCurr: Currency | undefined = useMemo(
    () => visibleCurrencies.find((c) => c !== primarySummaryCurr),
    [visibleCurrencies, primarySummaryCurr]
  );

  const accountBalances = useMemo(
    () => computeAllAccountBalances(accounts, transactions),
    [accounts, transactions]
  );

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const currencyCards = useMemo(
    () =>
      visibleCurrencies.map((curr) => {
        const summary = computeCurrencyBreakdown(
          curr,
          accounts,
          categories,
          transactions,
          periodPrefix,
          accountBalances,
          categoryMap
        );
        const openingTotal = accounts
          .filter((a) => a.currency === curr)
          .reduce((sum, a) => sum + a.openingBalance, 0);
        return { curr, summary, openingTotal };
      }),
    [visibleCurrencies, accounts, categories, transactions, periodPrefix, accountBalances, categoryMap]
  );

  // Compact overview metrics (strictly separating each currency, zero auto-conversion)
  const overviewMetrics = useMemo(() => {
    const investPrincipal: Record<string, number> = {};
    const investReceivable: Record<string, number> = {};
    const investNetPL: Record<string, number> = {};
    for (const inv of investments) {
      const m = computeInvestmentMetrics(inv);
      investPrincipal[inv.currency] = (investPrincipal[inv.currency] ?? 0) + inv.principalAmount;
      investReceivable[inv.currency] = (investReceivable[inv.currency] ?? 0) + m.remainingReceivable;
      investNetPL[inv.currency] = (investNetPL[inv.currency] ?? 0) + m.netProfit;
    }

    const loanTakenDue: Record<string, number> = {};
    const loanTakenTotal: Record<string, number> = {};
    const loanGivenDue: Record<string, number> = {};
    const loanGivenTotal: Record<string, number> = {};
    for (const loan of loans) {
      const m = computeLoanMetrics(loan);
      if (loan.direction === 'taken') {
        loanTakenDue[loan.currency] = (loanTakenDue[loan.currency] ?? 0) + m.remaining;
        loanTakenTotal[loan.currency] = (loanTakenTotal[loan.currency] ?? 0) + loan.amount;
      } else {
        loanGivenDue[loan.currency] = (loanGivenDue[loan.currency] ?? 0) + m.remaining;
        loanGivenTotal[loan.currency] = (loanGivenTotal[loan.currency] ?? 0) + loan.amount;
      }
    }

    // Remittance & local expenses for primary summary currency + total income per currency
    let localExpense = 0;
    const totalIncomeByCurr: Record<string, number> = {};
    const catMap = new Map(categories.map((c) => [c.id, c.name]));

    for (const tx of transactions) {
      if (tx.type === 'transfer') continue;
      if (periodPrefix && !tx.date.startsWith(periodPrefix)) continue;

      if (isTxCountedAsIncome(tx)) {
        totalIncomeByCurr[tx.currency] = (totalIncomeByCurr[tx.currency] ?? 0) + tx.amount;
        continue;
      }

      if (tx.currency !== primarySummaryCurr) continue;
      if (!isTxCountedAsExpense(tx)) continue;

      if (!isRemittanceTx(tx, catMap)) {
        localExpense += tx.amount;
      }
    }

    return {
      investPrincipal,
      investReceivable,
      investNetPL,
      loanTakenDue,
      loanTakenTotal,
      loanGivenDue,
      loanGivenTotal,
      totalIncomeByCurr,
      localExpense,
    };
  }, [investments, loans, transactions, categories, periodPrefix, primarySummaryCurr]);

  // Single user-selectable Remittance currency for the Remittance box on Home
  const selectedRemitCurr: Currency = useMemo(() => {
    if (homeRemitCurrency) return homeRemitCurrency;
    return activeCurrencies.find((c) => c !== 'BDT') ?? primarySummaryCurr ?? 'SAR';
  }, [homeRemitCurrency, activeCurrencies, primarySummaryCurr]);

  const remitBoxData = useMemo(() => {
    const accMap = new Map(accounts.map((a) => [a.id, a.name]));
    let sent = 0;
    let received = 0;
    let sab = 0;
    let barq = 0;
    for (const tx of transactions) {
      if (tx.currency !== selectedRemitCurr) continue;
      if (periodPrefix && !tx.date.startsWith(periodPrefix)) continue;
      if (!isRemittanceTx(tx, categoryMap)) continue;
      if (isTxCountedAsExpense(tx)) {
        sent += tx.amount;
        const accName = (accMap.get(tx.accountId) ?? '').toLowerCase();
        if (/\bsab\b|সাব/.test(accName)) sab += tx.amount;
        else if (/barq|বার্ক/.test(accName)) barq += tx.amount;
      } else if (isTxCountedAsIncome(tx)) {
        received += tx.amount;
      }
    }
    const mode: 'sent' | 'received' = sent > 0 || received === 0 ? 'sent' : 'received';
    return {
      currency: selectedRemitCurr,
      sent,
      received,
      sab,
      barq,
      mode,
      amount: mode === 'sent' ? sent : received,
    };
  }, [selectedRemitCurr, transactions, periodPrefix, categoryMap, accounts]);

  return (
    <div ref={pageRef} className="animate-rf-in space-y-6 pb-8">
      {/* Intro heading */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50 sm:text-3xl">
            {t.dashboard.greeting}
          </h1>
        </div>

        <ExportMediaButtons
          targetRef={pageRef}
          filenameBase={`ruhul-finance-overview-${periodPrefix ?? 'all-time'}`}
          title={`${language === 'bn' ? 'সার্বিক হিসাব ও ব্যালেন্স' : 'Financial Overview'} · ${periodLabel}`}
          isDark={isDark}
          isBengali={language === 'bn'}
          onNotify={onNotify}
        />
      </div>

      {/* Period selector for Income / Expense / Savings (Total Balance is always all-time) */}
      <div
        data-export-ignore="true"
        className="flex flex-wrap items-center gap-2"
      >
        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-neutral-200 bg-white p-1 dark:border-neutral-800 dark:bg-[#121D18]">
          {(
            [
              { id: 'all', label: language === 'bn' ? 'সব সময়' : 'All Time' },
              { id: 'this_month', label: language === 'bn' ? 'এই মাস' : 'This Month' },
              { id: 'month', label: language === 'bn' ? 'মাস' : 'Month' },
              { id: 'year', label: language === 'bn' ? 'বছর' : 'Year' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPeriodMode(item.id)}
              className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                periodMode === item.id
                  ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                  : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {periodMode === 'month' && (
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value || currentMonth)}
            aria-label={language === 'bn' ? 'মাস নির্বাচন করুন' : 'Select month'}
            className="min-h-[40px] rounded-xl border border-neutral-200 bg-white px-3 font-mono text-xs font-medium text-neutral-700 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#121D18] dark:text-neutral-200"
          />
        )}

        {periodMode === 'year' && (
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            aria-label={language === 'bn' ? 'বছর নির্বাচন করুন' : 'Select year'}
            className="min-h-[40px] rounded-xl border border-neutral-200 bg-white px-3 font-mono text-xs font-medium text-neutral-700 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#121D18] dark:text-neutral-200"
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Independent multi-currency balance cards (NEVER combined) */}
      <section
        className={`grid grid-cols-1 gap-4 ${
          currencyCards.length === 1
            ? 'lg:grid-cols-1'
            : currencyCards.length >= 3
              ? 'md:grid-cols-2 xl:grid-cols-3'
              : 'lg:grid-cols-2'
        }`}
        aria-label="Independent currency balances"
      >
        {currencyCards.map(({ curr, summary, openingTotal }, index) => {
          const isBdt = curr === 'BDT';
          const isPrimary = index === 0 && !isBdt;
          const isFilled = isPrimary || isBdt;
          const currName = getCurrencyName(curr, language);
          const info = getCurrencyInfo(curr);

          const cardClass = isBdt
            ? 'flex h-full flex-col justify-between rounded-2xl bg-[#163E54] p-5 text-white shadow-sm dark:bg-[#0F2C3C]'
            : isPrimary
              ? 'flex h-full flex-col justify-between rounded-2xl bg-emerald-800 p-5 text-white shadow-sm dark:bg-emerald-900'
              : 'flex h-full flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-5 text-neutral-900 dark:border-neutral-800 dark:bg-[#121D18] dark:text-neutral-50';

          const subTextClass = isBdt
            ? 'text-sky-100/85'
            : isPrimary
              ? 'text-emerald-100/90'
              : 'text-neutral-500 dark:text-neutral-400';

          const codeTextClass = isBdt
            ? 'text-sky-200'
            : isPrimary
              ? 'text-emerald-100'
              : 'text-emerald-700 dark:text-emerald-400';

          const dividerClass = isFilled
            ? 'border-white/15'
            : 'border-neutral-100 dark:border-neutral-800';

          const metricLabelClass = isBdt
            ? 'text-[10px] leading-snug text-sky-100/80 sm:text-[11px]'
            : isPrimary
              ? 'text-[10px] leading-snug text-emerald-100/80 sm:text-[11px]'
              : 'text-[10px] leading-snug text-neutral-500 dark:text-neutral-400 sm:text-[11px]';

          return (
            <div key={curr} data-export-keep-together="true" className={cardClass}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className={`text-xs font-medium leading-snug ${subTextClass}`}>
                    {currName} · {t.dashboard.totalBalance}
                  </p>
                  <p className="mt-1.5 break-words font-mono text-2xl font-semibold leading-tight tracking-tight tabular-nums sm:text-3xl">
                    {formatMoney(summary.balance, curr, currencyDisplay)}
                  </p>
                </div>
                <span className={`shrink-0 text-xs font-semibold tracking-wide ${codeTextClass}`}>
                  {info.code}
                </span>
              </div>

              <div>
                {isBdt ? (
                  <div className={`mt-4 grid grid-cols-4 gap-x-1.5 border-t pt-3 sm:gap-x-2.5 ${dividerClass}`}>
                    <div className="min-w-0">
                      <p className={`truncate ${metricLabelClass}`}>
                        {language === 'bn' ? 'মোট আয়' : 'Income'}
                      </p>
                      <p className="mt-0.5 break-words font-mono text-[11px] font-semibold leading-tight tabular-nums text-emerald-200 sm:text-xs">
                        {formatMoney(summary.income, curr, currencyDisplay)}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className={`truncate ${metricLabelClass}`}>
                        {language === 'bn' ? 'ঋণ পরিশোধ' : 'Loan Paid'}
                      </p>
                      <p className="mt-0.5 break-words font-mono text-[11px] font-semibold leading-tight tabular-nums text-amber-200 sm:text-xs">
                        {formatMoney(summary.loanRepaid, curr, currencyDisplay)}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className={`truncate ${metricLabelClass}`}>
                        {language === 'bn' ? 'বিনিয়োগ' : 'Invest'}
                      </p>
                      <p className="mt-0.5 break-words font-mono text-[11px] font-semibold leading-tight tabular-nums text-sky-200 sm:text-xs">
                        {formatMoney(summary.invested, curr, currencyDisplay)}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className={`truncate ${metricLabelClass}`}>
                        {language === 'bn' ? 'মোট ব্যয়' : 'Expense'}
                      </p>
                      <p className="mt-0.5 break-words font-mono text-[11px] font-semibold leading-tight tabular-nums text-white sm:text-xs">
                        {formatMoney(summary.expense, curr, currencyDisplay)}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className={`mt-4 grid grid-cols-3 gap-x-2 border-t pt-3 sm:gap-x-3 ${dividerClass}`}>
                    <div className="min-w-0">
                      <p className={`truncate ${metricLabelClass}`}>
                        {language === 'bn' ? 'মোট আয়' : 'Total Income'}
                      </p>
                      <p
                        className={`mt-0.5 break-words font-mono text-[11px] font-semibold leading-tight tabular-nums sm:text-xs ${
                          isPrimary ? 'text-white' : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {formatMoney(summary.income, curr, currencyDisplay)}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className={`truncate ${metricLabelClass}`}>
                        {language === 'bn' ? 'লোকাল খরচ' : 'Local Expense'}
                      </p>
                      <p
                        className={`mt-0.5 break-words font-mono text-[11px] font-semibold leading-tight tabular-nums sm:text-xs ${
                          isPrimary ? 'text-emerald-50' : 'text-neutral-800 dark:text-neutral-200'
                        }`}
                      >
                        {formatMoney(summary.localExpense, curr, currencyDisplay)}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className={`truncate ${metricLabelClass}`}>
                        {language === 'bn' ? 'মোট রেমিট্যান্স' : 'Remittance'}
                      </p>
                      <p
                        className={`mt-0.5 break-words font-mono text-[11px] font-semibold leading-tight tabular-nums sm:text-xs ${
                          isPrimary ? 'text-sky-200' : 'text-sky-700 dark:text-sky-400'
                        }`}
                      >
                        {formatMoney(summary.remittance, curr, currencyDisplay)}
                      </p>
                    </div>
                  </div>
                )}
                {openingTotal !== 0 && (
                  <p
                    className={`mt-2 text-[10px] ${
                      isBdt
                        ? 'text-sky-100/70'
                        : isPrimary
                          ? 'text-emerald-100/75'
                          : 'text-neutral-500 dark:text-neutral-400'
                    }`}
                  >
                    {t.form.openingBalance}:{' '}
                    <span className="font-mono tabular-nums">
                      {formatMoney(openingTotal, curr, currencyDisplay)}
                    </span>
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </section>

      {/* Compact 6-Square Summary Grid (driven by user's selected overview currency) */}
      <section
        aria-label={language === 'bn' ? 'সংক্ষিপ্ত সারসংক্ষেপ' : 'Key Metrics Summary'}
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
      >
        {/* Total Invested */}
        <button
          type="button"
          onClick={() => onNavigate('investments')}
          className="flex flex-col items-start justify-between rounded-2xl border border-neutral-200 bg-white p-3.5 text-left transition-colors hover:border-emerald-300 dark:border-neutral-800 dark:bg-[#121D18] dark:hover:border-emerald-800"
        >
          <div className="flex w-full items-center justify-between gap-1">
            <span className="text-[11px] font-semibold leading-tight text-neutral-500 dark:text-neutral-400">
              {language === 'bn' ? 'মোট বিনিয়োগ' : 'Total Invest'}
            </span>
            <TrendingUp className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
          </div>
          <div className="mt-2.5 w-full space-y-0.5 font-mono tabular-nums">
            <p className="break-words text-xs font-bold leading-snug text-neutral-900 dark:text-neutral-50">
              {formatMoney(overviewMetrics.investPrincipal[primarySummaryCurr] ?? 0, primarySummaryCurr, currencyDisplay)}
            </p>
            {secondarySummaryCurr && (
              <p className="break-words text-[11px] font-medium leading-snug text-neutral-500 dark:text-neutral-400">
                {formatMoney(overviewMetrics.investPrincipal[secondarySummaryCurr] ?? 0, secondarySummaryCurr, currencyDisplay)}
              </p>
            )}
          </div>
        </button>

        {/* Total Income (replaces Invest Due) */}
        <button
          type="button"
          onClick={() => onNavigate('transactions')}
          className="flex flex-col items-start justify-between rounded-2xl border border-neutral-200 bg-white p-3.5 text-left transition-colors hover:border-emerald-300 dark:border-neutral-800 dark:bg-[#121D18] dark:hover:border-emerald-800"
        >
          <div className="flex w-full items-center justify-between gap-1">
            <span className="text-[11px] font-semibold leading-tight text-neutral-500 dark:text-neutral-400">
              {language === 'bn' ? 'মোট আয়' : 'Total Income'}
            </span>
            <ArrowDownLeft className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
          </div>
          <div className="mt-2.5 w-full space-y-0.5 font-mono tabular-nums">
            <p className="break-words text-xs font-bold leading-snug text-emerald-700 dark:text-emerald-400">
              {formatMoney(overviewMetrics.totalIncomeByCurr[primarySummaryCurr] ?? 0, primarySummaryCurr, currencyDisplay)}
            </p>
            {secondarySummaryCurr && (
              <p className="break-words text-[11px] font-medium leading-snug text-neutral-500 dark:text-neutral-400">
                {formatMoney(overviewMetrics.totalIncomeByCurr[secondarySummaryCurr] ?? 0, secondarySummaryCurr, currencyDisplay)}
              </p>
            )}
          </div>
        </button>

        {/* Total Loans Taken (Payable) */}
        <button
          type="button"
          onClick={() => onNavigate('loans')}
          className="flex flex-col items-start justify-between rounded-2xl border border-rose-200/80 bg-white p-3.5 text-left transition-colors hover:border-rose-400 dark:border-rose-900/60 dark:bg-[#121D18] dark:hover:border-rose-600"
        >
          <div className="flex w-full items-center justify-between gap-1">
            <span className="text-[11px] font-semibold leading-tight text-rose-700/90 dark:text-rose-300">
              {language === 'bn' ? 'মোট নেওয়া লোন' : 'Loans Taken'}
            </span>
            <HandCoins className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
          </div>
          <div className="mt-2.5 w-full space-y-1 font-mono tabular-nums">
            <p className="inline-block max-w-full break-words rounded-lg border border-rose-200/90 bg-rose-50 px-2 py-0.5 text-xs font-bold leading-snug text-rose-700 shadow-xs shadow-rose-200/80 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300 dark:shadow-rose-950/70">
              {formatMoney(overviewMetrics.loanTakenDue[primarySummaryCurr] ?? 0, primarySummaryCurr, currencyDisplay)}
            </p>
            {secondarySummaryCurr && (
              <p className="break-words text-[11px] font-semibold leading-snug text-rose-600/90 dark:text-rose-300/90">
                {formatMoney(overviewMetrics.loanTakenDue[secondarySummaryCurr] ?? 0, secondarySummaryCurr, currencyDisplay)}
              </p>
            )}
          </div>
        </button>

        {/* Total Loans Given (Receivable) */}
        <button
          type="button"
          onClick={() => onNavigate('loans')}
          className="flex flex-col items-start justify-between rounded-2xl border border-neutral-200 bg-white p-3.5 text-left transition-colors hover:border-emerald-300 dark:border-neutral-800 dark:bg-[#121D18] dark:hover:border-emerald-800"
        >
          <div className="flex w-full items-center justify-between gap-1">
            <span className="text-[11px] font-semibold leading-tight text-neutral-500 dark:text-neutral-400">
              {language === 'bn' ? 'মোট দেওয়া লোন' : 'Loans Given'}
            </span>
            <HandCoins className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
          </div>
          <div className="mt-2.5 w-full space-y-0.5 font-mono tabular-nums">
            <p className="break-words text-xs font-bold leading-snug text-emerald-700 dark:text-emerald-400">
              {formatMoney(overviewMetrics.loanGivenDue[primarySummaryCurr] ?? 0, primarySummaryCurr, currencyDisplay)}
            </p>
            {secondarySummaryCurr && (
              <p className="break-words text-[11px] font-medium leading-snug text-neutral-500 dark:text-neutral-400">
                {formatMoney(overviewMetrics.loanGivenDue[secondarySummaryCurr] ?? 0, secondarySummaryCurr, currencyDisplay)}
              </p>
            )}
          </div>
        </button>

        {/* Remittance (single currency selected in Settings) */}
        <button
          type="button"
          onClick={() => onNavigate('transactions')}
          className="flex flex-col items-start justify-between rounded-2xl border border-neutral-200 bg-white p-3.5 text-left transition-colors hover:border-sky-300 dark:border-neutral-800 dark:bg-[#121D18] dark:hover:border-sky-800"
        >
          <div className="flex w-full items-center justify-between gap-1">
            <span className="text-[11px] font-semibold leading-tight text-neutral-500 dark:text-neutral-400">
              {language === 'bn'
                ? `রেমিট্যান্স (${remitBoxData.currency})`
                : `Remittance (${remitBoxData.currency})`}
            </span>
            <Send className="h-3.5 w-3.5 shrink-0 text-sky-700 dark:text-sky-400" />
          </div>
          <div className="mt-2.5 w-full space-y-0.5 font-mono tabular-nums">
            <p className="break-words text-xs font-bold leading-snug text-sky-700 dark:text-sky-400">
              {formatMoney(remitBoxData.amount, remitBoxData.currency, currencyDisplay)}
            </p>
            <p className="break-words text-[10px] leading-snug text-neutral-500 dark:text-neutral-400">
              {remitBoxData.mode === 'sent' && (remitBoxData.sab > 0 || remitBoxData.barq > 0)
                ? `SAB ${Math.round(remitBoxData.sab)} · Barq ${Math.round(remitBoxData.barq)}`
                : remitBoxData.mode === 'received' && remitBoxData.received > 0
                  ? language === 'bn'
                    ? `প্রাপ্ত · ${periodLabel}`
                    : `Received · ${periodLabel}`
                  : periodLabel}
            </p>
          </div>
        </button>

        {/* Local Expense */}
        <button
          type="button"
          onClick={() => onNavigate('transactions')}
          className="flex flex-col items-start justify-between rounded-2xl border border-neutral-200 bg-white p-3.5 text-left transition-colors hover:border-neutral-300 dark:border-neutral-800 dark:bg-[#121D18] dark:hover:border-neutral-700"
        >
          <div className="flex w-full items-center justify-between gap-1">
            <span className="text-[11px] font-semibold leading-tight text-neutral-500 dark:text-neutral-400">
              {language === 'bn'
                ? `লোকাল খরচ (${primarySummaryCurr})`
                : `Local Expense (${primarySummaryCurr})`}
            </span>
            <ShoppingBag className="h-3.5 w-3.5 shrink-0 text-neutral-600 dark:text-neutral-300" />
          </div>
          <div className="mt-2.5 w-full space-y-0.5 font-mono tabular-nums">
            <p className="break-words text-xs font-bold leading-snug text-neutral-900 dark:text-neutral-50">
              {formatMoney(overviewMetrics.localExpense, primarySummaryCurr, currencyDisplay)}
            </p>
            <p className="break-words text-[10px] leading-snug text-neutral-500 dark:text-neutral-400">
              {periodLabel}
            </p>
          </div>
        </button>
      </section>

      {/* Quick Actions */}
      <section aria-label={t.dashboard.quickActions}>
        <h2 className="mb-3 text-sm font-semibold text-neutral-700 dark:text-neutral-300">
          {t.dashboard.quickActions}
        </h2>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 sm:gap-3">
          {[
            {
              key: 'income',
              label: t.actions.income,
              icon: ArrowDownLeft,
              onClick: () => onQuickAdd('income'),
              accent: 'text-emerald-700 dark:text-emerald-400',
            },
            {
              key: 'expense',
              label: t.actions.expense,
              icon: ArrowUpRight,
              onClick: () => onQuickAdd('expense'),
              accent: 'text-neutral-800 dark:text-neutral-200',
            },
            {
              key: 'transfer',
              label: t.actions.transfer,
              icon: ArrowLeftRight,
              onClick: () => onQuickAdd('transfer'),
              accent: 'text-sky-700 dark:text-sky-400',
            },
            {
              key: 'remittance',
              label: language === 'bn' ? 'রেমিট্যান্স' : 'Remit',
              icon: Send,
              onClick: () => onQuickAdd('remittance'),
              accent: 'text-sky-700 dark:text-sky-400',
            },
            {
              key: 'loan',
              label: t.actions.loan,
              icon: HandCoins,
              onClick: () => onQuickAdd('loan_given'),
              accent: 'text-amber-700 dark:text-amber-400',
            },
            {
              key: 'invest',
              label: t.actions.investment,
              icon: TrendingUp,
              onClick: () => onQuickAdd('inv_principal'),
              accent: 'text-emerald-800 dark:text-emerald-300',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={item.onClick}
                className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-neutral-200 bg-white px-2 py-3 text-center transition-colors hover:border-emerald-300 hover:bg-emerald-50/40 active:scale-[0.98] dark:border-neutral-800 dark:bg-[#121D18] dark:hover:border-emerald-800 dark:hover:bg-emerald-950/30"
              >
                <Icon className={`h-5 w-5 ${item.accent}`} />
                <span className="whitespace-nowrap text-xs font-medium text-neutral-800 dark:text-neutral-200">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
