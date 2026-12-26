import React, { useMemo, useRef, useState } from 'react';
import { Download, Search } from 'lucide-react';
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
  downloadTextFile,
  exportTransactionsCsv,
  formatMoney,
  getCurrentMonthKey,
  getTodayIso,
  isTxCountedAsExpense,
  isTxCountedAsIncome,
} from '../utils/finance';
import { TransactionRow } from './TransactionRow';
import { ExportMediaButtons } from './ExportMediaButtons';
import { getActiveCurrencies } from '../utils/currencies';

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
  onNotify,
}) => {
  const pageRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [currencyFilter, setCurrencyFilter] = useState<'all' | Currency>('all');
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [dateMode, setDateMode] = useState<'all' | 'month' | 'year'>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthKey());
  const [selectedYear, setSelectedYear] = useState<string>(String(new Date().getFullYear()));
  const [visibleCount, setVisibleCount] = useState(60);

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
  }, [transactions, search, datePrefix, typeFilter, currencyFilter, accountFilter, accounts, categories]);

  const activeCurrencies = useMemo(
    () => getActiveCurrencies({ accounts, transactions }),
    [accounts, transactions]
  );

  // Separate totals per currency (never combined; transfers stay separate from income/expense)
  const totals = useMemo(() => {
    const feeRe = /(?:ভ্যাট\/ফি|VAT\/Fee):\s*([\d,]+(?:\.\d+)?)/i;
    const result: Record<
      string,
      {
        income: number;
        expense: number;
        transfer: number;
        transferOut: number;
        transferIn: number;
        transferFee: number;
      }
    > = {};
    for (const tx of filtered) {
      if (!result[tx.currency]) {
        result[tx.currency] = {
          income: 0,
          expense: 0,
          transfer: 0,
          transferOut: 0,
          transferIn: 0,
          transferFee: 0,
        };
      }
      if (tx.type === 'transfer') {
        result[tx.currency].transfer += tx.amount;
        if (accountFilter !== 'all') {
          if (tx.accountId === accountFilter) result[tx.currency].transferOut += tx.amount;
          if (tx.toAccountId === accountFilter) result[tx.currency].transferIn += tx.amount;
        }
        if (tx.notes) {
          const match = tx.notes.match(feeRe);
          if (match) {
            const parsedFee = Number(match[1].replace(/,/g, ''));
            if (Number.isFinite(parsedFee) && parsedFee > 0) {
              result[tx.currency].transferFee += parsedFee;
            }
          }
        }
      } else if (isTxCountedAsIncome(tx)) {
        result[tx.currency].income += tx.amount;
      } else if (isTxCountedAsExpense(tx)) {
        result[tx.currency].expense += tx.amount;
      }
    }
    return result;
  }, [filtered, accountFilter]);

  const summaryCurrencies = useMemo(() => {
    if (currencyFilter !== 'all') return [currencyFilter];
    const present = Object.keys(totals);
    return present.length > 0 ? present : activeCurrencies.slice(0, 2);
  }, [currencyFilter, totals, activeCurrencies]);

  const handleExportCsv = () => {
    const csv = exportTransactionsCsv(filtered, accounts, categories);
    downloadTextFile(csv, `ruhul-finance-transactions-${getTodayIso()}.csv`, 'text/csv;charset=utf-8;');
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
            filenameBase="ruhul-finance-transactions"
            title={t.transactions.title}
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
                onClick={() => setTypeFilter(type)}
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
        </div>
      </div>

      {/* Filtered independent summary bar */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {summaryCurrencies.map((curr) => {
          const item = totals[curr] ?? {
            income: 0,
            expense: 0,
            transfer: 0,
            transferOut: 0,
            transferIn: 0,
            transferFee: 0,
          };
          const showOnlyTransfer = typeFilter === 'transfer';
          const showBothDirs =
            accountFilter !== 'all' && item.transferOut > 0 && item.transferIn > 0;
          return (
            <div
              key={curr}
              className="rounded-xl border border-neutral-200 bg-white px-4 py-3 text-xs dark:border-neutral-800 dark:bg-[#121D18]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-neutral-700 dark:text-neutral-200">
                  {curr}
                </span>
                {showOnlyTransfer ? (
                  <span className="font-mono font-semibold tabular-nums text-sky-700 dark:text-sky-400">
                    {language === 'bn' ? 'মোট ট্রান্সফার: ' : 'Total Transfer: '}
                    {formatMoney(item.transfer, curr, currencyDisplay)}
                  </span>
                ) : (
                  <div className="flex items-center gap-3 font-mono tabular-nums">
                    <span className="text-emerald-700 dark:text-emerald-400">
                      +{formatMoney(item.income, curr, currencyDisplay)}
                    </span>
                    <span className="text-neutral-600 dark:text-neutral-300">
                      -{formatMoney(item.expense, curr, currencyDisplay)}
                    </span>
                  </div>
                )}
              </div>

              {showOnlyTransfer && (showBothDirs || item.transferFee > 0) && (
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 border-t border-neutral-100 pt-1.5 text-[11px] font-mono tabular-nums dark:border-neutral-800">
                  {showBothDirs && (
                    <span className="text-neutral-500 dark:text-neutral-400">
                      {language === 'bn' ? 'পাঠানো' : 'Out'}{' '}
                      {formatMoney(item.transferOut, curr, currencyDisplay)}
                      {' · '}
                      {language === 'bn' ? 'প্রাপ্ত' : 'In'}{' '}
                      {formatMoney(item.transferIn, curr, currencyDisplay)}
                    </span>
                  )}
                  {item.transferFee > 0 && (
                    <span className="text-amber-700 dark:text-amber-400">
                      {language === 'bn' ? 'মোট ভ্যাট/ফি: ' : 'Total Fee: '}
                      {formatMoney(item.transferFee, curr, currencyDisplay)}
                    </span>
                  )}
                </div>
              )}

              {!showOnlyTransfer && typeFilter === 'all' && item.transfer > 0 && (
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 border-t border-neutral-100 pt-1.5 text-[11px] font-mono tabular-nums dark:border-neutral-800">
                  <span className="text-sky-700 dark:text-sky-400">
                    {language === 'bn' ? 'ট্রান্সফার: ' : 'Transfer: '}
                    {formatMoney(item.transfer, curr, currencyDisplay)}
                  </span>
                  {item.transferFee > 0 && (
                    <span className="text-amber-700 dark:text-amber-400">
                      {language === 'bn' ? 'ফি: ' : 'Fee: '}
                      {formatMoney(item.transferFee, curr, currencyDisplay)}
                    </span>
                  )}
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
            filenameBase="ruhul-finance-filtered-transactions"
            title={
              language === 'bn'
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
