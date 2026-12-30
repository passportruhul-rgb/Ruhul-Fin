import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, RotateCcw, Search } from 'lucide-react';
import {
  Account,
  Category,
  Currency,
  CurrencyDisplay,
  Language,
  Transaction,
  TransactionType,
} from '../types/finance';
import { Translations } from '../i18n/translations';
import {
  clearTransactionsListFilters,
  getTransactionsListFilters,
  setTransactionsListFilters,
  TransactionSubFilter,
} from '../db/repository';
import {
  computeAllAccountBalances,
  downloadTextFile,
  exportTransactionsCsv,
  formatMoney,
  getCurrentMonthKey,
  getDownloadTimestamp,
  isRemittanceTx,
  isVatFeeTx,
  roundMoney,
} from '../utils/finance';
import { TransactionRow } from './TransactionRow';
import { ExportMediaButtons } from './ExportMediaButtons';
import { getActiveCurrencies } from '../utils/currencies';
import {
  CategoryMultiPicker,
  getCategoryDisplayName,
  SelectedCategoryChips,
  SPECIAL_CAT_REMITTANCE,
  SPECIAL_CAT_UNCATEGORIZED,
  SPECIAL_CAT_VAT_FEE,
  txMatchesSelectedCategories,
} from './CategoryMultiPicker';

interface TransactionsListViewProps {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  currencyDisplay: CurrencyDisplay;
  language: Language;
  isDark: boolean;
  t: Translations;
  onEdit: (tx: Transaction) => void;
  onDelete: (tx: Transaction) => void;
  editLockEnabled?: boolean;
  onNotify: (msg: string, tone: 'success' | 'error' | 'info') => void;
}

export const TransactionsListView: React.FC<TransactionsListViewProps> = ({
  accounts,
  categories,
  transactions,
  currencyDisplay,
  language,
  isDark,
  t,
  onEdit,
  onDelete,
  editLockEnabled = false,
  onNotify,
}) => {
  const pageRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const initialFilters = useMemo(() => getTransactionsListFilters(), []);
  const [search, setSearch] = useState(() => initialFilters?.search ?? '');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>(
    () => initialFilters?.typeFilter ?? 'all'
  );
  const [subFilter, setSubFilter] = useState<TransactionSubFilter>(
    () => initialFilters?.subFilter ?? 'all'
  );
  const [categoryIds, setCategoryIds] = useState<string[]>(
    () => initialFilters?.categoryIds ?? []
  );
  const [currencyFilter, setCurrencyFilter] = useState<'all' | Currency>(
    () => (initialFilters?.currencyFilter as 'all' | Currency) || 'all'
  );
  const [accountFilter, setAccountFilter] = useState<string>(
    () => initialFilters?.accountFilter ?? 'all'
  );
  const [dateMode, setDateMode] = useState<'all' | 'month' | 'year'>(
    () => initialFilters?.dateMode ?? 'all'
  );
  const [selectedMonth, setSelectedMonth] = useState<string>(
    () => initialFilters?.selectedMonth || getCurrentMonthKey()
  );
  const [selectedYear, setSelectedYear] = useState<string>(
    () => initialFilters?.selectedYear || String(new Date().getFullYear())
  );
  const [visibleCount, setVisibleCount] = useState(60);

  // Persist filters across navigation and app restarts
  useEffect(() => {
    setTransactionsListFilters({
      search,
      typeFilter,
      subFilter,
      categoryIds,
      currencyFilter,
      accountFilter,
      dateMode,
      selectedMonth,
      selectedYear,
    });
  }, [
    search,
    typeFilter,
    subFilter,
    categoryIds,
    currencyFilter,
    accountFilter,
    dateMode,
    selectedMonth,
    selectedYear,
  ]);

  // Safely fall back only if accounts are loaded and the saved account no longer exists
  useEffect(() => {
    if (
      accounts.length > 0 &&
      accountFilter !== 'all' &&
      !accounts.some((a) => a.id === accountFilter)
    ) {
      setAccountFilter('all');
    }
  }, [accounts, accountFilter]);

  // Safely prune removed categories while keeping special synthetic keys
  useEffect(() => {
    if (categories.length === 0 || categoryIds.length === 0) return;
    const valid = new Set<string>([
      SPECIAL_CAT_REMITTANCE,
      SPECIAL_CAT_VAT_FEE,
      SPECIAL_CAT_UNCATEGORIZED,
      ...categories.map((c) => c.id),
    ]);
    const filteredIds = categoryIds.filter((id) => valid.has(id));
    if (filteredIds.length !== categoryIds.length) {
      setCategoryIds(filteredIds);
    }
  }, [categories, categoryIds]);

  const handleTypeFilterChange = (nextType: 'all' | TransactionType) => {
    setTypeFilter(nextType);
    if (nextType === 'transfer' && subFilter !== 'all' && subFilter !== 'transfer') {
      setSubFilter('all');
    } else if (
      nextType === 'income' &&
      [
        'actual_expense',
        'vat_fee',
        'transfer',
        'remittance_out',
        'loan_given',
        'loan_repay_paid',
        'inv_principal',
        'inv_loss',
      ].includes(subFilter)
    ) {
      setSubFilter('all');
    } else if (
      nextType === 'expense' &&
      [
        'actual_income',
        'transfer',
        'remittance_in',
        'loan_taken',
        'loan_repay_received',
        'inv_return',
        'inv_profit',
      ].includes(subFilter)
    ) {
      setSubFilter('all');
    }
  };

  const handleSubFilterChange = (nextSub: TransactionSubFilter) => {
    setSubFilter(nextSub);
    if (nextSub === 'transfer') {
      setTypeFilter('transfer');
    } else if (
      nextSub === 'actual_expense' ||
      nextSub === 'vat_fee' ||
      nextSub === 'remittance_out' ||
      nextSub === 'loan_given' ||
      nextSub === 'loan_repay_paid' ||
      nextSub === 'inv_principal' ||
      nextSub === 'inv_loss'
    ) {
      setTypeFilter('expense');
    } else if (
      nextSub === 'actual_income' ||
      nextSub === 'remittance_in' ||
      nextSub === 'loan_taken' ||
      nextSub === 'loan_repay_received' ||
      nextSub === 'inv_return' ||
      nextSub === 'inv_profit'
    ) {
      setTypeFilter('income');
    } else {
      setTypeFilter('all');
    }
    setVisibleCount(60);
  };

  const hasActiveFilters =
    search.trim() !== '' ||
    typeFilter !== 'all' ||
    subFilter !== 'all' ||
    categoryIds.length > 0 ||
    currencyFilter !== 'all' ||
    accountFilter !== 'all' ||
    dateMode !== 'all';

  const handleResetFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setSubFilter('all');
    setCategoryIds([]);
    setCurrencyFilter('all');
    setAccountFilter('all');
    setDateMode('all');
    setSelectedMonth(getCurrentMonthKey());
    setSelectedYear(String(new Date().getFullYear()));
    setVisibleCount(60);
    clearTransactionsListFilters();
  };

  const availableYears = useMemo(() => {
    const current = new Date().getFullYear();
    const set = new Set<string>([String(current), String(current - 1)]);
    for (const tx of transactions) {
      if (tx.date && tx.date.length >= 4) set.add(tx.date.slice(0, 4));
    }
    return Array.from(set).sort().reverse();
  }, [transactions]);

  const datePrefix =
    dateMode === 'month' ? selectedMonth : dateMode === 'year' ? selectedYear : '';

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...transactions]
      .filter((tx) => {
        if (datePrefix && !tx.date.startsWith(datePrefix)) return false;
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (currencyFilter !== 'all' && tx.currency !== currencyFilter) return false;
        if (
          accountFilter !== 'all' &&
          tx.accountId !== accountFilter &&
          tx.toAccountId !== accountFilter
        ) {
          return false;
        }
        if (
          categoryIds.length > 0 &&
          !txMatchesSelectedCategories(tx, categoryIds, categoryMap)
        ) {
          return false;
        }
        if (subFilter !== 'all') {
          const isRemit = isRemittanceTx(tx, categoryMap);
          const isFee = isVatFeeTx(tx, categoryMap);
          switch (subFilter) {
            case 'actual_expense':
              if (tx.type !== 'expense' || tx.noAccountImpact || tx.refAction || isRemit || isFee) {
                return false;
              }
              break;
            case 'actual_income':
              if (tx.type !== 'income' || tx.noAccountImpact || tx.refAction || isRemit) {
                return false;
              }
              break;
            case 'vat_fee':
              if (tx.type !== 'expense' || tx.noAccountImpact || tx.refAction || isRemit || !isFee) {
                return false;
              }
              break;
            case 'transfer':
              if (tx.type !== 'transfer') return false;
              break;
            case 'remittance':
              if (tx.type === 'transfer' || tx.noAccountImpact || tx.refAction || !isRemit) {
                return false;
              }
              break;
            case 'remittance_out':
              if (tx.type !== 'expense' || tx.noAccountImpact || tx.refAction || !isRemit) {
                return false;
              }
              break;
            case 'remittance_in':
              if (tx.type !== 'income' || tx.noAccountImpact || tx.refAction || !isRemit) {
                return false;
              }
              break;
            case 'loan':
              if (
                tx.refAction !== 'loan_taken' &&
                tx.refAction !== 'loan_given' &&
                tx.refAction !== 'loan_repay_paid' &&
                tx.refAction !== 'loan_repay_received'
              ) {
                return false;
              }
              break;
            case 'loan_taken':
            case 'loan_given':
            case 'loan_repay_paid':
            case 'loan_repay_received':
              if (tx.refAction !== subFilter) return false;
              break;
            case 'investment':
              if (
                tx.refAction !== 'inv_principal' &&
                tx.refAction !== 'inv_return' &&
                tx.refAction !== 'inv_profit' &&
                tx.refAction !== 'inv_loss'
              ) {
                return false;
              }
              break;
            case 'inv_principal':
            case 'inv_return':
            case 'inv_profit':
            case 'inv_loss':
              if (tx.refAction !== subFilter) return false;
              break;
          }
        }
        if (q) {
          const acc = accounts.find((a) => a.id === tx.accountId)?.name ?? '';
          const toAcc = tx.toAccountId
            ? accounts.find((a) => a.id === tx.toAccountId)?.name ?? ''
            : '';
          const cat = tx.categoryId
            ? categories.find((c) => c.id === tx.categoryId)?.name ?? ''
            : '';
          const haystack = `${tx.description} ${tx.notes ?? ''} ${acc} ${toAcc} ${cat} ${tx.date} ${tx.amount} ${tx.currency}`.toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        a.date === b.date
          ? b.createdAt.localeCompare(a.createdAt)
          : b.date.localeCompare(a.date)
      );
  }, [
    transactions,
    search,
    datePrefix,
    typeFilter,
    subFilter,
    categoryIds,
    currencyFilter,
    accountFilter,
    accounts,
    categories,
    categoryMap,
  ]);

  const activeCurrencies = useMemo(
    () => getActiveCurrencies({ accounts, transactions }),
    [accounts, transactions]
  );

  const exactAccountBalances = useMemo(
    () => computeAllAccountBalances(accounts, transactions),
    [accounts, transactions]
  );

  // Separate per-currency flow breakdown (never combines currencies; every sub-bucket sums to its total)
  const totals = useMemo(() => {
    interface CurrencyFlowBreakdown {
      // Inflows (type === 'income' && !noAccountImpact)
      totalIn: number;
      actualIncome: number;
      remittanceIn: number;
      loanTaken: number;
      loanRepayReceived: number;
      invReturn: number;
      invProfit: number;
      // Outflows (type === 'expense' && !noAccountImpact)
      totalOut: number;
      actualExpense: number;
      vatFee: number;
      remittanceOut: number;
      loanRepayPaid: number;
      loanGiven: number;
      invPrincipal: number;
      invLoss: number;
      paperLoss: number;
      // Transfers (type === 'transfer')
      transfer: number;
      transferOut: number;
      transferIn: number;
      transferFee: number;
    }

    const empty = (): CurrencyFlowBreakdown => ({
      totalIn: 0,
      actualIncome: 0,
      remittanceIn: 0,
      loanTaken: 0,
      loanRepayReceived: 0,
      invReturn: 0,
      invProfit: 0,
      totalOut: 0,
      actualExpense: 0,
      vatFee: 0,
      remittanceOut: 0,
      loanRepayPaid: 0,
      loanGiven: 0,
      invPrincipal: 0,
      invLoss: 0,
      paperLoss: 0,
      transfer: 0,
      transferOut: 0,
      transferIn: 0,
      transferFee: 0,
    });

    const feeRe = /(?:ভ্যাট\/ফি|VAT\/Fee):\s*([\d,]+(?:\.\d+)?)/i;
    const result: Record<string, CurrencyFlowBreakdown> = {};

    for (const tx of filtered) {
      if (!result[tx.currency]) result[tx.currency] = empty();
      const b = result[tx.currency];

      if (tx.type === 'transfer') {
        if (tx.toAccountId && tx.accountId === tx.toAccountId) continue;
        const safeAmt = Number.isFinite(tx.amount) ? tx.amount : 0;
        b.transfer += safeAmt;
        if (accountFilter !== 'all') {
          if (tx.accountId === accountFilter) b.transferOut += safeAmt;
          if (tx.toAccountId === accountFilter) b.transferIn += safeAmt;
        }
        if (tx.notes && (accountFilter === 'all' || tx.accountId === accountFilter)) {
          const match = tx.notes.match(feeRe);
          if (match) {
            const parsedFee = Number(match[1].replace(/,/g, ''));
            if (Number.isFinite(parsedFee) && parsedFee > 0) {
              b.transferFee += parsedFee;
            }
          }
        }
        continue;
      }

      if (tx.noAccountImpact) {
        if (tx.refAction === 'inv_loss') b.paperLoss += Number.isFinite(tx.amount) ? tx.amount : 0;
        continue;
      }

      const safeAmt = Number.isFinite(tx.amount) ? tx.amount : 0;
      if (tx.type === 'income') {
        b.totalIn += safeAmt;
        if (tx.refAction === 'loan_taken') b.loanTaken += safeAmt;
        else if (tx.refAction === 'loan_repay_received') b.loanRepayReceived += safeAmt;
        else if (tx.refAction === 'inv_return') b.invReturn += safeAmt;
        else if (tx.refAction === 'inv_profit') b.invProfit += safeAmt;
        else if (isRemittanceTx(tx, categoryMap)) b.remittanceIn += safeAmt;
        else b.actualIncome += safeAmt;
      } else if (tx.type === 'expense') {
        b.totalOut += safeAmt;
        if (tx.refAction === 'loan_repay_paid') b.loanRepayPaid += safeAmt;
        else if (tx.refAction === 'loan_given') b.loanGiven += safeAmt;
        else if (tx.refAction === 'inv_principal') b.invPrincipal += safeAmt;
        else if (tx.refAction === 'inv_loss') b.invLoss += safeAmt;
        else if (isRemittanceTx(tx, categoryMap)) b.remittanceOut += safeAmt;
        else if (isVatFeeTx(tx, categoryMap)) b.vatFee += safeAmt;
        else b.actualExpense += safeAmt;
      }
    }

    for (const currKey of Object.keys(result)) {
      const b = result[currKey];
      (Object.keys(b) as Array<keyof CurrencyFlowBreakdown>).forEach((k) => {
        b[k] = roundMoney(b[k]);
      });
    }
    return result;
  }, [filtered, accountFilter, categoryMap]);

  const summaryCurrencies = useMemo(() => {
    if (currencyFilter !== 'all') return [currencyFilter];
    const present = Object.keys(totals);
    return present.length > 0 ? present : activeCurrencies.slice(0, 2);
  }, [currencyFilter, totals, activeCurrencies]);

  // Bank/account breakdown shown automatically when filtering by 1 or more categories
  const accountBreakdownByCurrency = useMemo(() => {
    if (categoryIds.length === 0) return {};
    const out: Record<
      string,
      Array<{ accountId: string; name: string; count: number; totalIn: number; totalOut: number }>
    > = {};
    const mapByCurr = new Map<
      string,
      Map<string, { accountId: string; name: string; count: number; totalIn: number; totalOut: number }>
    >();

    for (const tx of filtered) {
      if (tx.type === 'transfer' || tx.noAccountImpact) continue;
      let currMap = mapByCurr.get(tx.currency);
      if (!currMap) {
        currMap = new Map();
        mapByCurr.set(tx.currency, currMap);
      }
      const accName =
        accounts.find((a) => a.id === tx.accountId)?.name ??
        (language === 'bn' ? 'অজানা একাউন্ট' : 'Unknown Account');
      const existing = currMap.get(tx.accountId) ?? {
        accountId: tx.accountId,
        name: accName,
        count: 0,
        totalIn: 0,
        totalOut: 0,
      };
      existing.count += 1;
      if (tx.type === 'income') existing.totalIn += tx.amount;
      else if (tx.type === 'expense') existing.totalOut += tx.amount;
      currMap.set(tx.accountId, existing);
    }

    for (const [curr, currMap] of mapByCurr.entries()) {
      out[curr] = Array.from(currMap.values()).sort(
        (a, b) => b.totalOut + b.totalIn - (a.totalOut + a.totalIn)
      );
    }
    return out;
  }, [categoryIds, filtered, accounts, language]);

  const selectedCategoryFileLabel = useMemo(() => {
    if (categoryIds.length === 0) return '';
    const names = categoryIds
      .slice(0, 2)
      .map((id) => getCategoryDisplayName(id, categories, language));
    const suffix = categoryIds.length > 2 ? `+${categoryIds.length - 2}` : '';
    return `${names.join('-')}${suffix}`;
  }, [categoryIds, categories, language]);

  const handleExportCsv = () => {
    const startedAt = getDownloadTimestamp();
    const csv = exportTransactionsCsv(filtered, accounts, categories);
    downloadTextFile(csv, `ruhul-finance-transactions-${startedAt}.csv`, 'text/csv;charset=utf-8;');
  };

  return (
    <div ref={pageRef} className="animate-rf-in space-y-5 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
            {t.transactions.title}
          </h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            {t.transactions.summaryNote}
          </p>
        </div>

        <div data-export-ignore="true" className="flex flex-wrap items-center gap-2">
          <ExportMediaButtons
            targetRef={pageRef}
            filenameBase={selectedCategoryFileLabel || (language === 'bn' ? 'লেনদেন' : 'transactions')}
            title={selectedCategoryFileLabel ? `${t.transactions.title} · ${selectedCategoryFileLabel}` : t.transactions.title}
            isDark={isDark}
            isBengali={language === 'bn'}
            onNotify={onNotify}
          />
          <button
            type="button"
            onClick={handleExportCsv}
            className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-50 dark:border-neutral-700 dark:bg-[#121D18] dark:text-neutral-200 dark:hover:bg-neutral-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div data-export-ignore="true" className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#121D18]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.transactions.searchPlaceholder}
            className="min-h-[44px] w-full rounded-xl border border-neutral-200 bg-neutral-50 pl-10 pr-4 text-sm text-neutral-900 outline-none focus:border-emerald-600 focus:bg-white dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Type segmented tabs */}
          <div className="flex items-center gap-1 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800/80">
            {(['all', 'income', 'expense', 'transfer'] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => handleTypeFilterChange(type)}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  typeFilter === type
                    ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-700 dark:text-white'
                    : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-300'
                }`}
              >
                {type === 'all'
                  ? t.transactions.all
                  : type === 'income'
                    ? t.actions.income
                    : type === 'expense'
                      ? t.actions.expense
                      : t.actions.transfer}
              </button>
            ))}
          </div>

          <select
            value={currencyFilter}
            onChange={(e) => setCurrencyFilter(e.target.value as 'all' | Currency)}
            aria-label="Filter by currency"
            className="min-h-[40px] rounded-xl border border-neutral-200 bg-white px-3 text-xs font-medium text-neutral-700 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-200"
          >
            <option value="all">{t.transactions.allCurrencies}</option>
            {activeCurrencies.map((curr) => (
              <option key={curr} value={curr}>
                {curr}
              </option>
            ))}
          </select>

          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            aria-label="Filter by account"
            className="min-h-[40px] rounded-xl border border-neutral-200 bg-white px-3 text-xs font-medium text-neutral-700 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-200"
          >
            <option value="all">{t.transactions.allAccounts}</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} ({acc.currency})
              </option>
            ))}
          </select>

          <select
            value={dateMode}
            onChange={(e) => setDateMode(e.target.value as 'all' | 'month' | 'year')}
            aria-label={language === 'bn' ? 'সময় অনুযায়ী ফিল্টার' : 'Filter by period'}
            className="min-h-[40px] rounded-xl border border-neutral-200 bg-white px-3 text-xs font-medium text-neutral-700 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-200"
          >
            <option value="all">{language === 'bn' ? 'সব সময়' : 'All Time'}</option>
            <option value="month">{language === 'bn' ? 'নির্দিষ্ট মাস' : 'By Month'}</option>
            <option value="year">{language === 'bn' ? 'নির্দিষ্ট বছর' : 'By Year'}</option>
          </select>

          {dateMode === 'month' && (
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value || getCurrentMonthKey())}
              aria-label={language === 'bn' ? 'মাস নির্বাচন' : 'Select month'}
              className="min-h-[40px] rounded-xl border border-neutral-200 bg-white px-3 font-mono text-xs font-medium text-neutral-700 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-200"
            />
          )}

          {dateMode === 'year' && (
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              aria-label={language === 'bn' ? 'বছর নির্বাচন' : 'Select year'}
              className="min-h-[40px] rounded-xl border border-neutral-200 bg-white px-3 font-mono text-xs font-medium text-neutral-700 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-200"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          )}

          <select
            value={subFilter}
            onChange={(e) => handleSubFilterChange(e.target.value as TransactionSubFilter)}
            aria-label={language === 'bn' ? 'লেনদেনের ধরন অনুযায়ী ফিল্টার' : 'Filter by kind'}
            className="min-h-[40px] max-w-full rounded-xl border border-neutral-200 bg-white px-3 text-xs font-medium text-neutral-700 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-200"
          >
            <option value="all">{language === 'bn' ? 'সব ধরন' : 'All Kinds'}</option>
            <optgroup label={language === 'bn' ? 'প্রকৃত আয় ও ব্যয়' : 'Actual Flow'}>
              <option value="actual_expense">
                {language === 'bn' ? 'একচুয়াল ব্যয়' : 'Actual Expense'}
              </option>
              <option value="actual_income">
                {language === 'bn' ? 'প্রকৃত আয়' : 'Actual Income'}
              </option>
              <option value="vat_fee">
                {language === 'bn' ? 'ভ্যাট/ট্যাক্স ও ফি' : 'VAT / Fee'}
              </option>
            </optgroup>
            <optgroup label={language === 'bn' ? 'ট্রান্সফার ও রেমিট্যান্স' : 'Transfer & Remittance'}>
              <option value="transfer">
                {language === 'bn' ? 'ট্রান্সফার' : 'Transfer'}
              </option>
              <option value="remittance">
                {language === 'bn' ? 'রেমিট্যান্স (সব)' : 'Remittance (All)'}
              </option>
              <option value="remittance_out">
                {language === 'bn' ? 'রেমিট্যান্স পাঠানো' : 'Remittance Out'}
              </option>
              <option value="remittance_in">
                {language === 'bn' ? 'রেমিট্যান্স প্রাপ্তি' : 'Remittance In'}
              </option>
            </optgroup>
            <optgroup label={language === 'bn' ? 'ঋণ / লোন' : 'Loans'}>
              <option value="loan">{language === 'bn' ? 'লোন (সব)' : 'Loan (All)'}</option>
              <option value="loan_taken">{language === 'bn' ? 'ঋণ নেয়া' : 'Loan Taken'}</option>
              <option value="loan_given">{language === 'bn' ? 'ঋণ দেয়া' : 'Loan Given'}</option>
              <option value="loan_repay_paid">
                {language === 'bn' ? 'লোন পরিশোধ (প্রদত্ত)' : 'Loan Repaid (Paid)'}
              </option>
              <option value="loan_repay_received">
                {language === 'bn' ? 'লোন ফেরত পাওয়া' : 'Loan Repaid (In)'}
              </option>
            </optgroup>
            <optgroup label={language === 'bn' ? 'বিনিয়োগ' : 'Investments'}>
              <option value="investment">
                {language === 'bn' ? 'বিনিয়োগ (সব)' : 'Investment (All)'}
              </option>
              <option value="inv_principal">
                {language === 'bn' ? 'বিনিয়োগ মূলধন' : 'Capital Invested'}
              </option>
              <option value="inv_return">
                {language === 'bn' ? 'মূলধন ফেরত' : 'Capital Return'}
              </option>
              <option value="inv_profit">
                {language === 'bn' ? 'বিনিয়োগ লাভ' : 'Investment Profit'}
              </option>
              <option value="inv_loss">
                {language === 'bn' ? 'বিনিয়োগ লস' : 'Investment Loss'}
              </option>
            </optgroup>
          </select>

          <CategoryMultiPicker
            categories={categories}
            selectedIds={categoryIds}
            onChange={(next) => {
              setCategoryIds(next);
              setVisibleCount(60);
            }}
            language={language}
            typeHint={typeFilter}
          />

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-neutral-200 bg-neutral-50 px-3 text-xs font-semibold text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-300 dark:hover:bg-neutral-800 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{language === 'bn' ? 'ফিল্টার রিসেট' : 'Reset'}</span>
            </button>
          )}
        </div>

        <SelectedCategoryChips
          categories={categories}
          selectedIds={categoryIds}
          onChange={(next) => {
            setCategoryIds(next);
            setVisibleCount(60);
          }}
          language={language}
        />
      </div>

      {/* Filtered independent summary bar with full inflow / outflow / transfer breakdown */}
      <div
        className={`grid grid-cols-1 gap-3 ${
          summaryCurrencies.length > 1 ? 'xl:grid-cols-2' : ''
        }`}
      >
        {summaryCurrencies.map((curr) => {
          const item = totals[curr] ?? {
            totalIn: 0,
            actualIncome: 0,
            remittanceIn: 0,
            loanTaken: 0,
            loanRepayReceived: 0,
            invReturn: 0,
            invProfit: 0,
            totalOut: 0,
            actualExpense: 0,
            vatFee: 0,
            remittanceOut: 0,
            loanRepayPaid: 0,
            loanGiven: 0,
            invPrincipal: 0,
            invLoss: 0,
            paperLoss: 0,
            transfer: 0,
            transferOut: 0,
            transferIn: 0,
            transferFee: 0,
          };

          const isBn = language === 'bn';
          const isSpecificAccount = accountFilter !== 'all';
          const selectedAcc = isSpecificAccount
            ? accounts.find((a) => a.id === accountFilter)
            : undefined;
          const selectedAccName = selectedAcc?.name;

          const netReal = roundMoney(item.totalIn - item.totalOut);
          const netTransfer = roundMoney(item.transferIn - item.transferOut);
          const netWithTransfer = roundMoney(
            item.totalIn + item.transferIn - (item.totalOut + item.transferOut)
          );

          // Show exact reconciled balance sourced directly from computeAllAccountBalances
          // so History, Home, and Reports always agree 100% for every existing or new bank/wallet
          const canShowReconciledBalance =
            typeFilter === 'all' &&
            subFilter === 'all' &&
            categoryIds.length === 0 &&
            dateMode === 'all' &&
            search.trim() === '' &&
            (isSpecificAccount
              ? selectedAcc !== undefined && selectedAcc.currency === curr
              : accounts.some((a) => a.currency === curr));
          const openingBal = canShowReconciledBalance
            ? roundMoney(
                isSpecificAccount
                  ? Number.isFinite(selectedAcc?.openingBalance)
                    ? selectedAcc!.openingBalance
                    : 0
                  : accounts
                      .filter((a) => a.currency === curr)
                      .reduce(
                        (sum, a) => sum + (Number.isFinite(a.openingBalance) ? a.openingBalance : 0),
                        0
                      )
              )
            : 0;
          const reconciledBalance = canShowReconciledBalance
            ? roundMoney(
                isSpecificAccount && selectedAcc
                  ? exactAccountBalances[selectedAcc.id] ?? 0
                  : accounts
                      .filter((a) => a.currency === curr)
                      .reduce((sum, a) => sum + (exactAccountBalances[a.id] ?? 0), 0)
              )
            : 0;

          const incomeRows = [
            { label: isBn ? 'প্রকৃত আয়' : 'Actual Income', value: item.actualIncome },
            { label: isBn ? 'রেমিট্যান্স প্রাপ্তি' : 'Remittance In', value: item.remittanceIn },
            { label: isBn ? 'ঋণ নেয়া' : 'Loan Taken', value: item.loanTaken },
            { label: isBn ? 'লোন ফেরত পাওয়া' : 'Loan Repaid In', value: item.loanRepayReceived },
            { label: isBn ? 'মূলধন ফেরত' : 'Capital Return', value: item.invReturn },
            { label: isBn ? 'বিনিয়োগ লাভ' : 'Invest Profit', value: item.invProfit },
          ].filter((r) => r.value > 0);

          const expenseRows = [
            { label: isBn ? 'একচুয়াল ব্যয়' : 'Actual Expense', value: item.actualExpense },
            { label: isBn ? 'ভ্যাট/ট্যাক্স ও ফি' : 'VAT / Fee', value: item.vatFee },
            { label: isBn ? 'রেমিট্যান্স পাঠানো' : 'Remittance Out', value: item.remittanceOut },
            { label: isBn ? 'লোন পরিশোধ' : 'Loan Repaid', value: item.loanRepayPaid },
            { label: isBn ? 'ঋণ দেয়া' : 'Loan Given', value: item.loanGiven },
            { label: isBn ? 'বিনিয়োগ' : 'Investment', value: item.invPrincipal },
            { label: isBn ? 'বিনিয়োগ লস' : 'Invest Loss', value: item.invLoss },
          ].filter((r) => r.value > 0);

          const isGroupSubFilter =
            subFilter === 'remittance' || subFilter === 'loan' || subFilter === 'investment';
          const showIncome =
            isGroupSubFilter
              ? item.totalIn > 0 || (item.totalOut === 0 && item.paperLoss === 0)
              : typeFilter === 'all' || typeFilter === 'income';
          const showExpense =
            isGroupSubFilter
              ? item.totalOut > 0 || item.paperLoss > 0 || item.totalIn === 0
              : typeFilter === 'all' || typeFilter === 'expense';
          const showTransfer =
            typeFilter === 'transfer' ||
            (typeFilter === 'all' && subFilter === 'all' && item.transfer > 0);

          const activeSectionCount =
            (showIncome ? 1 : 0) + (showExpense ? 1 : 0) + (showTransfer ? 1 : 0);

          const transferHeadline = isSpecificAccount
            ? item.transferIn > 0 && item.transferOut > 0
              ? `${netTransfer >= 0 ? '+' : '-'}${formatMoney(Math.abs(netTransfer), curr, currencyDisplay)}`
              : item.transferOut > 0
                ? `-${formatMoney(item.transferOut, curr, currencyDisplay)}`
                : item.transferIn > 0
                  ? `+${formatMoney(item.transferIn, curr, currencyDisplay)}`
                  : formatMoney(0, curr, currencyDisplay)
            : formatMoney(item.transfer, curr, currencyDisplay);

          const transferHeadlineColor = isSpecificAccount
            ? item.transferIn > 0 && item.transferOut > 0
              ? netTransfer >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-rose-700 dark:text-rose-400'
              : item.transferOut > 0
                ? 'text-rose-700 dark:text-rose-400'
                : item.transferIn > 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-sky-700 dark:text-sky-400'
            : 'text-sky-700 dark:text-sky-400';

          return (
            <div
              key={curr}
              data-export-keep-together="true"
              className="rounded-2xl border border-neutral-200 bg-white p-4 text-xs dark:border-neutral-800 dark:bg-[#121D18]"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-2 dark:border-neutral-800">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-neutral-900 dark:text-neutral-50">
                    {curr}
                  </span>
                  {selectedAccName ? (
                    <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                      · {selectedAccName}
                    </span>
                  ) : (
                    <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
                      · {isBn ? 'সব একাউন্ট' : 'All accounts'}
                    </span>
                  )}
                </div>
                {typeFilter === 'all' && (
                  <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 font-mono text-[11px] font-medium tabular-nums text-neutral-500 dark:text-neutral-400">
                    {canShowReconciledBalance ? (
                      <span>
                        {isSpecificAccount
                          ? isBn
                            ? 'বর্তমান ব্যালেন্স: '
                            : 'Balance: '
                          : isBn
                            ? 'মোট ব্যালেন্স: '
                            : 'Total Balance: '}
                        <span
                          className={
                            reconciledBalance >= 0
                              ? 'text-xs font-bold text-emerald-700 dark:text-emerald-400'
                              : 'text-xs font-bold text-rose-600 dark:text-rose-400'
                          }
                        >
                          {formatMoney(reconciledBalance, curr, currencyDisplay)}
                        </span>
                      </span>
                    ) : (
                      <span>
                        {isBn ? 'নিট পরিবর্তন: ' : 'Net Change: '}
                        <span
                          className={
                            (isSpecificAccount ? netWithTransfer : netReal) >= 0
                              ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                              : 'font-semibold text-rose-600 dark:text-rose-400'
                          }
                        >
                          {(isSpecificAccount ? netWithTransfer : netReal) >= 0 ? '+' : ''}
                          {formatMoney(
                            isSpecificAccount ? netWithTransfer : netReal,
                            curr,
                            currencyDisplay
                          )}
                        </span>
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div
                className={`grid grid-cols-1 gap-3 ${
                  activeSectionCount === 3
                    ? 'md:grid-cols-3'
                    : activeSectionCount === 2
                      ? 'md:grid-cols-2'
                      : ''
                }`}
              >
                {showIncome && (
                  <div className="rounded-xl bg-emerald-50/50 p-3 dark:bg-emerald-950/25">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                        {isBn ? 'মোট আয়' : 'Total Income'}
                      </span>
                      <span className="font-mono text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                        +{formatMoney(item.totalIn, curr, currencyDisplay)}
                      </span>
                    </div>
                    {incomeRows.length > 0 && (
                      <div className="mt-2 space-y-1 border-t border-emerald-200/60 pt-2 dark:border-emerald-900/50">
                        {incomeRows.map((row) => (
                          <div
                            key={row.label}
                            className="flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="text-neutral-600 dark:text-neutral-300">
                              {row.label}
                            </span>
                            <span className="font-mono font-medium tabular-nums text-neutral-800 dark:text-neutral-100">
                              {formatMoney(row.value, curr, currencyDisplay)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {showExpense && (
                  <div className="rounded-xl bg-rose-50/50 p-3 dark:bg-rose-950/20">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-rose-900 dark:text-rose-200">
                        {isBn ? 'মোট ব্যয়' : 'Total Out'}
                      </span>
                      <span className="font-mono text-sm font-bold tabular-nums text-rose-700 dark:text-rose-400">
                        -{formatMoney(item.totalOut, curr, currencyDisplay)}
                      </span>
                    </div>
                    {(expenseRows.length > 0 || item.paperLoss > 0) && (
                      <div className="mt-2 space-y-1 border-t border-rose-200/60 pt-2 dark:border-rose-900/50">
                        {expenseRows.map((row) => (
                          <div
                            key={row.label}
                            className="flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="text-neutral-600 dark:text-neutral-300">
                              {row.label}
                            </span>
                            <span className="font-mono font-medium tabular-nums text-neutral-800 dark:text-neutral-100">
                              {formatMoney(row.value, curr, currencyDisplay)}
                            </span>
                          </div>
                        ))}
                        {item.paperLoss > 0 && (
                          <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                            <span>{isBn ? 'ব্যাংক বহির্ভূত লস' : 'Paper Loss'}</span>
                            <span className="font-mono tabular-nums">
                              {formatMoney(item.paperLoss, curr, currencyDisplay)}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {showTransfer && (
                  <div className="rounded-xl bg-sky-50/60 p-3 dark:bg-sky-950/25">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sky-900 dark:text-sky-200">
                        {isSpecificAccount
                          ? item.transferIn > 0 && item.transferOut > 0
                            ? isBn
                              ? 'ট্রান্সফার নিট'
                              : 'Transfer Net'
                            : item.transferOut > 0
                              ? isBn
                                ? 'ট্রান্সফার ব্যয় (প্রদত্ত)'
                                : 'Transfer Out'
                              : item.transferIn > 0
                                ? isBn
                                  ? 'ট্রান্সফার আয় (আগত)'
                                  : 'Transfer In'
                                : isBn
                                  ? 'ট্রান্সফার'
                                  : 'Transfer'
                          : isBn
                            ? 'অভ্যন্তরীণ ট্রান্সফার'
                            : 'Internal Transfer'}
                      </span>
                      <span className={`font-mono text-sm font-bold tabular-nums ${transferHeadlineColor}`}>
                        {transferHeadline}
                      </span>
                    </div>
                    <div className="mt-2 space-y-1 border-t border-sky-200/60 pt-2 dark:border-sky-900/50">
                      {!isSpecificAccount && (
                        <p className="text-[10.5px] leading-snug text-neutral-500 dark:text-neutral-400">
                          {isBn
                            ? 'একই মুদ্রায় এক ব্যাংক থেকে অন্য ব্যাংকে যাওয়া (মোট আয়/ব্যয়ে যুক্ত হয়নি)'
                            : 'Moved between accounts of this currency (excluded from total income/expense)'}
                        </p>
                      )}
                      {isSpecificAccount && item.transferIn > 0 && item.transferOut > 0 && (
                        <>
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-neutral-600 dark:text-neutral-300">
                              {isBn ? 'ট্রান্সফার আয় (আগত)' : 'Transfer In'}
                            </span>
                            <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                              +{formatMoney(item.transferIn, curr, currencyDisplay)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-neutral-600 dark:text-neutral-300">
                              {isBn ? 'ট্রান্সফার ব্যয় (প্রদত্ত)' : 'Transfer Out'}
                            </span>
                            <span className="font-mono font-semibold tabular-nums text-rose-700 dark:text-rose-400">
                              -{formatMoney(item.transferOut, curr, currencyDisplay)}
                            </span>
                          </div>
                        </>
                      )}
                      {isSpecificAccount && !(item.transferIn > 0 && item.transferOut > 0) && (
                        <p className="text-[10.5px] leading-snug text-neutral-500 dark:text-neutral-400">
                          {item.transferOut > 0
                            ? isBn
                              ? 'এই একাউন্ট থেকে অন্য একাউন্টে পাঠানো হয়েছে (উপরের মোট ব্যয়ে যুক্ত হয়নি)'
                              : 'Sent from this account to another (separate from total out above)'
                            : item.transferIn > 0
                              ? isBn
                                ? 'অন্য একাউন্ট থেকে এই একাউন্টে এসেছে (উপরের মোট আয়ে যুক্ত হয়নি)'
                                : 'Received from another account (separate from total income above)'
                              : ''}
                        </p>
                      )}
                      {item.transferFee > 0 && (
                        <div className="flex items-center justify-between gap-2 text-[11px] text-amber-700 dark:text-amber-400">
                          <span>
                            {isBn
                              ? 'ট্রান্সফার ফি (উপরের ভ্যাটে যুক্ত)'
                              : 'Transfer Fee (incl. in VAT)'}
                          </span>
                          <span className="font-mono font-medium tabular-nums">
                            {formatMoney(item.transferFee, curr, currencyDisplay)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Exact opening-to-current reconciliation for single bank */}
              {canShowReconciledBalance && (
                <div className="mt-3 space-y-1 rounded-xl border border-neutral-200/80 bg-neutral-50/70 px-3 py-2.5 text-[11px] dark:border-neutral-800 dark:bg-[#0D1612]">
                  {openingBal !== 0 && (
                    <div className="flex items-center justify-between gap-2 text-neutral-600 dark:text-neutral-300">
                      <span>{isBn ? 'শুরুর ব্যালেন্স (Opening)' : 'Opening Balance'}</span>
                      <span className="font-mono font-medium tabular-nums">
                        {openingBal >= 0 ? '+' : ''}
                        {formatMoney(openingBal, curr, currencyDisplay)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 text-neutral-600 dark:text-neutral-300">
                    <span>{isBn ? 'প্রকৃত আয় − ব্যয়' : 'Income − Expense'}</span>
                    <span className="font-mono font-medium tabular-nums">
                      {netReal >= 0 ? '+' : ''}
                      {formatMoney(netReal, curr, currencyDisplay)}
                    </span>
                  </div>
                  {isSpecificAccount && (item.transferIn > 0 || item.transferOut > 0) && (
                    <div className="flex items-center justify-between gap-2 text-neutral-600 dark:text-neutral-300">
                      <span>{isBn ? 'ট্রান্সফার (আগত − প্রদত্ত)' : 'Transfers (In − Out)'}</span>
                      <span className="font-mono font-medium tabular-nums">
                        {netTransfer >= 0 ? '+' : ''}
                        {formatMoney(netTransfer, curr, currencyDisplay)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 border-t border-neutral-200 pt-1.5 font-semibold text-neutral-900 dark:border-neutral-700 dark:text-neutral-50">
                    <span>
                      {isSpecificAccount
                        ? isBn
                          ? 'বর্তমান একাউন্ট ব্যালেন্স'
                          : 'Current Account Balance'
                        : isBn
                          ? 'মোট বর্তমান ব্যালেন্স'
                          : 'Total Current Balance'}
                    </span>
                    <span
                      className={`font-mono text-xs font-bold tabular-nums ${
                        reconciledBalance >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatMoney(reconciledBalance, curr, currencyDisplay)}
                    </span>
                  </div>
                </div>
              )}

              {/* Per-bank breakdown when filtering by specific category(ies) */}
              {categoryIds.length > 0 &&
                (accountBreakdownByCurrency[curr]?.length ?? 0) > 0 && (
                  <div className="mt-3 rounded-xl border border-neutral-200/80 bg-neutral-50/70 px-3 py-2.5 text-[11px] dark:border-neutral-800 dark:bg-[#0D1612]">
                    <p className="mb-1.5 font-semibold text-neutral-700 dark:text-neutral-200">
                      {isBn
                        ? 'কোন কোন ব্যাংক/একাউন্ট থেকে হয়েছে:'
                        : 'By Bank / Account:'}
                    </p>
                    <div className="space-y-1.5">
                      {accountBreakdownByCurrency[curr].map((row) => (
                        <div
                          key={row.accountId}
                          data-export-row="true"
                          className="flex flex-wrap items-center justify-between gap-2"
                        >
                          <span className="min-w-0 truncate text-neutral-700 dark:text-neutral-300">
                            {row.name}{' '}
                            <span className="text-[10px] text-neutral-400">
                              ({row.count} {isBn ? 'টি' : 'entries'})
                            </span>
                          </span>
                          <div className="flex shrink-0 items-center gap-2 font-mono font-semibold tabular-nums">
                            {row.totalIn > 0 && (
                              <span className="text-emerald-700 dark:text-emerald-400">
                                +{formatMoney(row.totalIn, curr, currencyDisplay)}
                              </span>
                            )}
                            {row.totalOut > 0 && (
                              <span className="text-rose-700 dark:text-rose-400">
                                -{formatMoney(row.totalOut, curr, currencyDisplay)}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
            </div>
          );
        })}
      </div>

      {/* List */}
      <div ref={listRef} className="rounded-2xl border border-neutral-200 bg-white px-5 py-3 dark:border-neutral-800 dark:bg-[#121D18]">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-2.5 dark:border-neutral-800">
          <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
            {language === 'bn'
              ? `তালিকা (${filtered.length} টি লেনদেন)`
              : `Entries (${filtered.length})`}
          </p>
          <ExportMediaButtons
            targetRef={listRef}
            filenameBase={selectedCategoryFileLabel || (language === 'bn' ? 'লেনদেন-তালিকা' : 'transactions-list')}
            title={
              selectedCategoryFileLabel
                ? `${selectedCategoryFileLabel} (${filtered.length})`
                : language === 'bn'
                  ? `লেনদেন তালিকা (${filtered.length} টি)`
                  : `Transactions List (${filtered.length})`
            }
            isDark={isDark}
            isBengali={language === 'bn'}
            compact
            onNotify={onNotify}
          />
        </div>
        {filtered.length === 0 ? (
          <p className="py-12 text-center text-sm text-neutral-500 dark:text-neutral-400">
            {t.transactions.noMatches}
          </p>
        ) : (
          <>
            {filtered.slice(0, visibleCount).map((tx) => (
              <TransactionRow
                key={tx.id}
                transaction={tx}
                accounts={accounts}
                categories={categories}
                currencyDisplay={currencyDisplay}
                onEdit={onEdit}
                onDelete={onDelete}
                editLockEnabled={editLockEnabled}
                editLabel={t.actions.edit}
                deleteLabel={t.actions.delete}
              />
            ))}
            {filtered.length > visibleCount && (
              <div className="border-t border-neutral-100 py-3 text-center dark:border-neutral-800">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + 60)}
                  className="rounded-xl border border-neutral-200 bg-neutral-50 px-5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-neutral-700 dark:bg-[#0E1713] dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                >
                  {language === 'bn'
                    ? `আরও দেখুন (${filtered.length - visibleCount} টি বাকি)`
                    : `Show more (${filtered.length - visibleCount} remaining)`}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
