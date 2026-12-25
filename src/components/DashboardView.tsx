import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  ChevronRight,
  HandCoins,
  Landmark,
  Search,
  Send,
  ShoppingBag,
  TrendingUp,
  Wallet,
  X,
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
import { TransactionRow } from './TransactionRow';
import { ExportMediaButtons } from './ExportMediaButtons';
import { sanitizeFilenamePart } from '../utils/exportMedia';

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
  homeRemitCurrencies?: [Currency, Currency];
  language: Language;
  isDark: boolean;
  t: Translations;
  onNavigate: (tab: NavTab) => void;
  onQuickAdd: (mode: UnifiedEntryMode) => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (tx: Transaction) => void;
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
  overviewHiddenAccountIds,
  overviewSummaryCurrency,
  homeRemitCurrencies,
  language,
  isDark,
  t,
  onNavigate,
  onQuickAdd,
  onEditTransaction,
  onDeleteTransaction,
  onNotify,
}) => {
  const pageRef = useRef<HTMLDivElement | null>(null);
  const accountsRef = useRef<HTMLElement | null>(null);
  const recentRef = useRef<HTMLElement | null>(null);
  const accountModalExportRef = useRef<HTMLDivElement | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [recentSearch, setRecentSearch] = useState('');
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

  const hiddenAccountSet = useMemo(
    () => new Set(overviewHiddenAccountIds ?? []),
    [overviewHiddenAccountIds]
  );

  const visibleAccountGroups = useMemo(() => {
    const allowedCurrencies = visibleCurrencies;
    return allowedCurrencies
      .map((curr) => ({
        curr,
        items: accounts.filter((a) => a.currency === curr && !hiddenAccountSet.has(a.id)),
      }))
      .filter((group) => group.items.length > 0);
  }, [visibleCurrencies, accounts, hiddenAccountSet]);

  const recentTransactions = useMemo(() => {
    const q = recentSearch.trim().toLowerCase();
    const sorted = [...transactions].sort((a, b) =>
      a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)
    );
    if (!q) return sorted.slice(0, 7);
    return sorted
      .filter((tx) => {
        const acc = accounts.find((a) => a.id === tx.accountId)?.name ?? '';
        const toAcc = tx.toAccountId ? accounts.find((a) => a.id === tx.toAccountId)?.name ?? '' : '';
        const cat = tx.categoryId ? categories.find((c) => c.id === tx.categoryId)?.name ?? '' : '';
        const haystack = `${tx.description} ${tx.notes ?? ''} ${acc} ${toAcc} ${cat} ${tx.date} ${tx.amount} ${tx.currency}`.toLowerCase();
        return haystack.includes(q);
      })
      .slice(0, 20);
  }, [transactions, recentSearch, accounts, categories]);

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

    // Remittance vs local expenses for the selected primary summary currency
    let sabRemit = 0;
    let barqRemit = 0;
    let otherRemit = 0;
    let localExpense = 0;
    const catMap = new Map(categories.map((c) => [c.id, c.name]));
    const accMap = new Map(accounts.map((a) => [a.id, a.name]));

    for (const tx of transactions) {
      if (tx.currency !== primarySummaryCurr) continue;
      if (periodPrefix && !tx.date.startsWith(periodPrefix)) continue;
      if (!isTxCountedAsExpense(tx)) continue;

      const catName = tx.categoryId ? catMap.get(tx.categoryId) ?? '' : '';
      const text = `${catName} ${tx.description} ${tx.notes ?? ''}`.toLowerCase();
      const isRemittance =
        Boolean(tx.linkedPairTxId) ||
        /remit|রেমিট|hundi|হুন্ডি|দেশে পাঠ|bd send|sent to bd|send home/.test(text);

      if (isRemittance) {
        const accName = (accMap.get(tx.accountId) ?? '').toLowerCase();
        if (/\bsab\b|সাব/.test(accName)) sabRemit += tx.amount;
        else if (/barq|বার্ক/.test(accName)) barqRemit += tx.amount;
        else otherRemit += tx.amount;
      } else {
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
      sabRemit,
      barqRemit,
      otherRemit,
      totalRemit: sabRemit + barqRemit + otherRemit,
      localExpense,
    };
  }, [investments, loans, transactions, categories, accounts, periodPrefix, primarySummaryCurr]);

  // Two user-selectable Remittance currencies for the Home Screen
  const remitPairCurrencies: [Currency, Currency] = useMemo(() => {
    if (homeRemitCurrencies && homeRemitCurrencies[0] && homeRemitCurrencies[1]) {
      return homeRemitCurrencies;
    }
    const first = activeCurrencies.find((c) => c !== 'BDT') ?? activeCurrencies[0] ?? 'SAR';
    const second = activeCurrencies.find((c) => c !== first) ?? 'BDT';
    return [first, second];
  }, [homeRemitCurrencies, activeCurrencies]);

  const remitPairCards = useMemo(() => {
    const accMap = new Map(accounts.map((a) => [a.id, a.name]));
    return remitPairCurrencies.map((curr) => {
      let sent = 0;
      let received = 0;
      let sab = 0;
      let barq = 0;
      for (const tx of transactions) {
        if (tx.currency !== curr) continue;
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
      const primaryAmount = mode === 'sent' ? sent : received;
      return {
        currency: curr,
        sent,
        received,
        sab,
        barq,
        mode,
        primaryAmount,
      };
    });
  }, [remitPairCurrencies, transactions, periodPrefix, categoryMap, accounts]);

  const selectedAccount = selectedAccountId
    ? accounts.find((a) => a.id === selectedAccountId) ?? null
    : null;

  const selectedAccountTxs = useMemo(() => {
    if (!selectedAccount) return [];
    return transactions
      .filter((tx) => tx.accountId === selectedAccount.id || tx.toAccountId === selectedAccount.id)
      .sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)));
  }, [selectedAccount, transactions]);

  const AccountTypeIcon = (type: Account['type']) => {
    if (type === 'bank') return Landmark;
    if (type === 'cash') return Banknote;
    return Wallet;
  };

  return (
    <div ref={pageRef} className="animate-rf-in space-y-6 pb-8">
      {/* Intro heading */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50 sm:text-3xl">
            {t.dashboard.greeting}
          </h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            {t.dashboard.subtitle} · {periodLabel}
          </p>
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
            ? 'text-[10px] leading-tight text-sky-100/80 sm:text-[11px]'
            : isPrimary
              ? 'text-[10px] leading-tight text-emerald-100/80 sm:text-[11px]'
              : 'text-[10px] leading-tight text-neutral-500 dark:text-neutral-400 sm:text-[11px]';

          return (
            <div key={curr} className={cardClass}>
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

      {/* Prominent 2-Currency Remittance Summary (selectable in Settings) */}
      <section
        aria-label={language === 'bn' ? 'রেমিট্যান্স সারসংক্ষেপ' : 'Remittance Summary'}
        className="rounded-2xl border border-sky-200/80 bg-white p-4 dark:border-sky-900/60 dark:bg-[#121D18]"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-400">
              <Send className="h-3.5 w-3.5" />
            </div>
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-50">
              {language === 'bn' ? 'মোট রেমিট্যান্স' : 'Total Remittance'}
              <span className="ml-1.5 text-xs font-normal text-neutral-500 dark:text-neutral-400">
                · {periodLabel}
              </span>
            </h2>
          </div>
          <button
            data-export-ignore="true"
            type="button"
            onClick={() => onNavigate('settings')}
            className="text-[11px] font-semibold text-sky-700 hover:underline dark:text-sky-400 whitespace-nowrap"
          >
            {language === 'bn' ? 'মুদ্রা বদলান' : 'Change'}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {remitPairCards.map((item, idx) => (
            <button
              key={`${item.currency}-${idx}`}
              type="button"
              onClick={() => onNavigate('transactions')}
              className="flex items-start justify-between gap-3 rounded-xl border border-neutral-100 bg-neutral-50/70 px-3.5 py-3 text-left transition-colors hover:border-sky-300 dark:border-neutral-800 dark:bg-[#0D1612] dark:hover:border-sky-800"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                  {getCurrencyName(item.currency, language)} ({item.currency})
                </p>
                <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                  {item.mode === 'sent'
                    ? language === 'bn'
                      ? 'পাঠানো রেমিট্যান্স'
                      : 'Remittance Sent'
                    : language === 'bn'
                      ? 'প্রাপ্ত রেমিট্যান্স'
                      : 'Remittance Received'}
                </p>
                {item.mode === 'sent' && (item.sab > 0 || item.barq > 0) && (
                  <p className="mt-1 font-mono text-[10px] text-neutral-500 dark:text-neutral-400">
                    SAB {Math.round(item.sab)} · Barq {Math.round(item.barq)}
                  </p>
                )}
                {item.sent > 0 && item.received > 0 && (
                  <p className="mt-1 font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                    {language === 'bn' ? 'প্রাপ্ত: ' : 'Received: '}
                    {formatMoney(item.received, item.currency, currencyDisplay)}
                  </p>
                )}
              </div>
              <p className="shrink-0 whitespace-nowrap font-mono text-base font-bold tabular-nums text-sky-700 dark:text-sky-400 sm:text-lg">
                {formatMoney(item.primaryAmount, item.currency, currencyDisplay)}
              </p>
            </button>
          ))}
        </div>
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

        {/* Investment Receivable */}
        <button
          type="button"
          onClick={() => onNavigate('investments')}
          className="flex flex-col items-start justify-between rounded-2xl border border-neutral-200 bg-white p-3.5 text-left transition-colors hover:border-emerald-300 dark:border-neutral-800 dark:bg-[#121D18] dark:hover:border-emerald-800"
        >
          <div className="flex w-full items-center justify-between gap-1">
            <span className="text-[11px] font-semibold leading-tight text-neutral-500 dark:text-neutral-400">
              {language === 'bn' ? 'বিনিয়োগ বকেয়া' : 'Invest Due'}
            </span>
            <Wallet className="h-3.5 w-3.5 shrink-0 text-sky-700 dark:text-sky-400" />
          </div>
          <div className="mt-2.5 w-full space-y-0.5 font-mono tabular-nums">
            <p className="break-words text-xs font-bold leading-snug text-neutral-900 dark:text-neutral-50">
              {formatMoney(overviewMetrics.investReceivable[primarySummaryCurr] ?? 0, primarySummaryCurr, currencyDisplay)}
            </p>
            {secondarySummaryCurr && (
              <p className="break-words text-[11px] font-medium leading-snug text-neutral-500 dark:text-neutral-400">
                {formatMoney(overviewMetrics.investReceivable[secondarySummaryCurr] ?? 0, secondarySummaryCurr, currencyDisplay)}
              </p>
            )}
          </div>
        </button>

        {/* Total Loans Taken (Payable) */}
        <button
          type="button"
          onClick={() => onNavigate('loans')}
          className="flex flex-col items-start justify-between rounded-2xl border border-neutral-200 bg-white p-3.5 text-left transition-colors hover:border-amber-300 dark:border-neutral-800 dark:bg-[#121D18] dark:hover:border-amber-800"
        >
          <div className="flex w-full items-center justify-between gap-1">
            <span className="text-[11px] font-semibold leading-tight text-neutral-500 dark:text-neutral-400">
              {language === 'bn' ? 'মোট নেওয়া লোন' : 'Loans Taken'}
            </span>
            <HandCoins className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
          </div>
          <div className="mt-2.5 w-full space-y-0.5 font-mono tabular-nums">
            <p className="break-words text-xs font-bold leading-snug text-amber-700 dark:text-amber-400">
              {formatMoney(overviewMetrics.loanTakenDue[primarySummaryCurr] ?? 0, primarySummaryCurr, currencyDisplay)}
            </p>
            {secondarySummaryCurr && (
              <p className="break-words text-[11px] font-medium leading-snug text-neutral-500 dark:text-neutral-400">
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

        {/* Remittance */}
        <button
          type="button"
          onClick={() => onNavigate('transactions')}
          className="flex flex-col items-start justify-between rounded-2xl border border-neutral-200 bg-white p-3.5 text-left transition-colors hover:border-sky-300 dark:border-neutral-800 dark:bg-[#121D18] dark:hover:border-sky-800"
        >
          <div className="flex w-full items-center justify-between gap-1">
            <span className="text-[11px] font-semibold leading-tight text-neutral-500 dark:text-neutral-400">
              {language === 'bn'
                ? `রেমিট্যান্স (${primarySummaryCurr})`
                : `Remittance (${primarySummaryCurr})`}
            </span>
            <Send className="h-3.5 w-3.5 shrink-0 text-sky-700 dark:text-sky-400" />
          </div>
          <div className="mt-2.5 w-full space-y-0.5 font-mono tabular-nums">
            <p className="break-words text-xs font-bold leading-snug text-sky-700 dark:text-sky-400">
              {formatMoney(overviewMetrics.totalRemit, primarySummaryCurr, currencyDisplay)}
            </p>
            <p className="break-words text-[10px] leading-snug text-neutral-500 dark:text-neutral-400">
              {overviewMetrics.sabRemit > 0 || overviewMetrics.barqRemit > 0
                ? `SAB ${Math.round(overviewMetrics.sabRemit)} · Barq ${Math.round(overviewMetrics.barqRemit)}`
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
        <div className="grid grid-cols-5 gap-2 sm:gap-3">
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

      {/* Main 2-column grid on desktop: Accounts & Wallets + Recent Transactions */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Accounts & Wallets */}
        <section ref={accountsRef} className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18] xl:col-span-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
              {t.dashboard.bankAccounts}
            </h2>
            <div data-export-ignore="true" className="flex flex-wrap items-center gap-2">
              <ExportMediaButtons
                targetRef={accountsRef}
                filenameBase="ruhul-finance-accounts"
                title={t.dashboard.bankAccounts}
                isDark={isDark}
                isBengali={language === 'bn'}
                compact
                onNotify={onNotify}
              />
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="whitespace-nowrap text-xs font-semibold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
              >
                {t.dashboard.manageAccounts}
              </button>
            </div>
          </div>

          <div className="space-y-5">
            {visibleAccountGroups.length === 0 ? (
              <p className="py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                {language === 'bn'
                  ? 'এই ওভারভিউতে কোনো ব্যাংক নির্বাচন করা হয়নি — সেটিংস থেকে বেছে নিন।'
                  : 'No accounts selected for Overview — customize in Settings.'}
              </p>
            ) : (
              visibleAccountGroups.map((group, groupIdx) => (
                <div key={group.curr}>
                  <p className="mb-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                    {getCurrencyName(group.curr, language)} ({group.curr}) · {group.items.length}
                  </p>
                  <div className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                    {group.items.map((acc) => {
                      const Icon = AccountTypeIcon(acc.type);
                      const bal = accountBalances[acc.id] ?? 0;
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => setSelectedAccountId(acc.id)}
                          className="flex min-h-[54px] w-full items-center justify-between gap-3 py-2.5 text-left transition-colors hover:bg-neutral-50/80 dark:hover:bg-white/[0.02]"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <div
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                                groupIdx === 0
                                  ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                                  : 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300'
                              }`}
                            >
                              <Icon className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">
                                {acc.name}
                              </p>
                              <p className="text-xs capitalize text-neutral-500 dark:text-neutral-400">
                                {acc.type}
                              </p>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <span className="font-mono text-sm font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">
                              {formatMoney(bal, acc.currency, currencyDisplay)}
                            </span>
                            <ChevronRight className="h-4 w-4 text-neutral-400" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Recent Transactions */}
        <section ref={recentRef} className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18] xl:col-span-7">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
              {t.dashboard.recentTransactions}
            </h2>
            <div data-export-ignore="true" className="flex flex-wrap items-center gap-2">
              <ExportMediaButtons
                targetRef={recentRef}
                filenameBase="ruhul-finance-recent-transactions"
                title={t.dashboard.recentTransactions}
                isDark={isDark}
                isBengali={language === 'bn'}
                compact
                onNotify={onNotify}
              />
              <button
                type="button"
                onClick={() => onNavigate('transactions')}
                className="whitespace-nowrap text-xs font-semibold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
              >
                {t.dashboard.viewAll}
              </button>
            </div>
          </div>

          <div data-export-ignore="true" className="relative mb-2 mt-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
            <input
              type="search"
              value={recentSearch}
              onChange={(e) => setRecentSearch(e.target.value)}
              placeholder={
                language === 'bn'
                  ? 'আয়, ব্যয়, একাউন্ট বা টাকা খুঁজুন...'
                  : 'Search income, expense, account, amount...'
              }
              className="min-h-[38px] w-full rounded-xl border border-neutral-200 bg-neutral-50 pl-9 pr-3 text-xs text-neutral-900 outline-none focus:border-emerald-600 focus:bg-white dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
            />
          </div>

          {recentTransactions.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                {recentSearch.trim()
                  ? t.transactions.noMatches
                  : t.dashboard.noTransactions}
              </p>
              {!recentSearch.trim() && (
                <button
                  type="button"
                  onClick={() => onQuickAdd('income')}
                  className="mt-4 min-h-[44px] rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                >
                  {t.dashboard.logFirst}
                </button>
              )}
            </div>
          ) : (
            <div>
              {recentTransactions.map((tx) => (
                <TransactionRow
                  key={tx.id}
                  transaction={tx}
                  accounts={accounts}
                  categories={categories}
                  currencyDisplay={currencyDisplay}
                  onEdit={onEditTransaction}
                  onDelete={onDeleteTransaction}
                  editLabel={t.actions.edit}
                  deleteLabel={t.actions.delete}
                />
              ))}
            </div>
          )}

          <p className="mt-4 border-t border-neutral-100 pt-3 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
            {t.dashboard.independentNotice}
          </p>
        </section>
      </div>

      {/* Account History Drawer/Modal */}
      {selectedAccount && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4"
          onClick={() => setSelectedAccountId(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="animate-rf-in flex max-h-[85vh] w-full max-w-xl flex-col rounded-t-3xl border border-neutral-200 bg-white shadow-xl dark:border-neutral-800 dark:bg-[#121D18] sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-neutral-100 p-5 dark:border-neutral-800">
              <div className="min-w-0">
                <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  {selectedAccount.currency} · <span className="capitalize">{selectedAccount.type}</span>
                </p>
                <h3 className="mt-0.5 break-words text-xl font-bold text-neutral-900 dark:text-neutral-50">
                  {selectedAccount.name}
                </h3>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatMoney(
                    accountBalances[selectedAccount.id] ?? 0,
                    selectedAccount.currency,
                    currencyDisplay
                  )}
                </p>
                <div className="mt-2.5">
                  <ExportMediaButtons
                    targetRef={accountModalExportRef}
                    filenameBase={`account-${sanitizeFilenamePart(selectedAccount.name)}-${selectedAccount.currency}`}
                    title={`${selectedAccount.name} (${selectedAccount.currency})`}
                    isDark={isDark}
                    isBengali={language === 'bn'}
                    compact
                    onNotify={onNotify}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAccountId(null)}
                aria-label="Close"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div ref={accountModalExportRef} className="flex-1 overflow-y-auto px-5 py-2">
              <div className="mb-2 border-b border-neutral-100 pb-2 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                <span className="font-semibold text-neutral-800 dark:text-neutral-200">{selectedAccount.name}</span>
                {' · '}
                {selectedAccount.currency}
                {' · '}
                {t.dashboard.totalBalance}:{' '}
                <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatMoney(
                    accountBalances[selectedAccount.id] ?? 0,
                    selectedAccount.currency,
                    currencyDisplay
                  )}
                </span>
              </div>
              {selectedAccountTxs.length === 0 ? (
                <p className="py-10 text-center text-sm text-neutral-500 dark:text-neutral-400">
                  {t.dashboard.noTransactions}
                </p>
              ) : (
                selectedAccountTxs.map((tx) => (
                  <TransactionRow
                    key={tx.id}
                    transaction={tx}
                    accounts={accounts}
                    categories={categories}
                    currencyDisplay={currencyDisplay}
                    onEdit={(item) => {
                      setSelectedAccountId(null);
                      onEditTransaction(item);
                    }}
                    onDelete={onDeleteTransaction}
                    editLabel={t.actions.edit}
                    deleteLabel={t.actions.delete}
                  />
                ))
              )}
            </div>

            <div className="border-t border-neutral-100 px-5 py-3 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
              {t.form.openingBalance}:{' '}
              <span className="font-mono tabular-nums">
                {formatMoney(selectedAccount.openingBalance, selectedAccount.currency, currencyDisplay)}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
