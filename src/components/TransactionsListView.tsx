import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import {
  Account,
  Category,
  Currency,
  CurrencyDisplay,
  Transaction,
  TransactionType,
} from '../types/finance';
import { Translations } from '../i18n/translations';
import {
  downloadTextFile,
  exportTransactionsCsv,
  formatMoney,
  getTodayIso,
} from '../utils/finance';
import { TransactionRow } from './TransactionRow';

interface TransactionsListViewProps {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  currencyDisplay: CurrencyDisplay;
  t: Translations;
  onEdit: (tx: Transaction) => void;
  onDelete: (tx: Transaction) => void;
}

export const TransactionsListView: React.FC<TransactionsListViewProps> = ({
  accounts,
  categories,
  transactions,
  currencyDisplay,
  t,
  onEdit,
  onDelete,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [currencyFilter, setCurrencyFilter] = useState<'all' | Currency>('all');
  const [accountFilter, setAccountFilter] = useState<string>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...transactions]
      .filter((tx) => {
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
          const haystack = `${tx.description} ${tx.notes ?? ''} ${acc} ${toAcc} ${cat} ${tx.date}`.toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        a.date === b.date
          ? b.createdAt.localeCompare(a.createdAt)
          : b.date.localeCompare(a.date)
      );
  }, [transactions, search, typeFilter, currencyFilter, accountFilter, accounts, categories]);

  // Separate totals for filtered SAR & BDT (never combined)
  const totals = useMemo(() => {
    const result = {
      SAR: { income: 0, expense: 0 },
      BDT: { income: 0, expense: 0 },
    };
    for (const tx of filtered) {
      if (tx.type === 'income') result[tx.currency].income += tx.amount;
      else if (tx.type === 'expense') result[tx.currency].expense += tx.amount;
    }
    return result;
  }, [filtered]);

  const handleExportCsv = () => {
    const csv = exportTransactionsCsv(filtered, accounts, categories);
    downloadTextFile(csv, `ruhul-finance-transactions-${getTodayIso()}.csv`, 'text/csv;charset=utf-8;');
  };

  return (
    <div className="animate-rf-in space-y-5 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
            {t.transactions.title}
          </h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            {t.transactions.summaryNote}
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="flex min-h-[42px] items-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-50 dark:border-neutral-700 dark:bg-[#121D18] dark:text-neutral-200 dark:hover:bg-neutral-800 whitespace-nowrap"
        >
          <Download className="h-4 w-4" />
          <span>{t.actions.exportCsv}</span>
        </button>
      </div>

      {/* Filters */}
      <div className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#121D18]">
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
            <option value="SAR">SAR</option>
            <option value="BDT">BDT</option>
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
        </div>
      </div>

      {/* Filtered independent summary bar */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {(currencyFilter === 'all' || currencyFilter === 'SAR') && (
          <div className="flex items-center justify-between rounded-xl border border-neutral-200 bg-white px-4 py-3 text-xs dark:border-neutral-800 dark:bg-[#121D18]">
            <span className="font-semibold text-neutral-700 dark:text-neutral-200">SAR</span>
            <div className="flex items-center gap-3 font-mono tabular-nums">
              <span className="text-emerald-700 dark:text-emerald-400">
                +{formatMoney(totals.SAR.income, 'SAR', currencyDisplay)}
              </span>
              <span className="text-neutral-600 dark:text-neutral-300">
                -{formatMoney(totals.SAR.expense, 'SAR', currencyDisplay)}
              </span>
            </div>
          </div>
        )}
        {(currencyFilter === 'all' || currencyFilter === 'BDT') && (
          <div className="flex items-center justify-between rounded-xl border border-neutral-200 bg-white px-4 py-3 text-xs dark:border-neutral-800 dark:bg-[#121D18]">
            <span className="font-semibold text-neutral-700 dark:text-neutral-200">BDT</span>
            <div className="flex items-center gap-3 font-mono tabular-nums">
              <span className="text-emerald-700 dark:text-emerald-400">
                +{formatMoney(totals.BDT.income, 'BDT', currencyDisplay)}
              </span>
              <span className="text-neutral-600 dark:text-neutral-300">
                -{formatMoney(totals.BDT.expense, 'BDT', currencyDisplay)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* List */}
      <div className="rounded-2xl border border-neutral-200 bg-white px-5 py-2 dark:border-neutral-800 dark:bg-[#121D18]">
        {filtered.length === 0 ? (
          <p className="py-12 text-center text-sm text-neutral-500 dark:text-neutral-400">
            {t.transactions.noMatches}
          </p>
        ) : (
          filtered.map((tx) => (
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
          ))
        )}
      </div>
    </div>
  );
};
