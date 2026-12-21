import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Info, RotateCcw } from 'lucide-react';
import {
  Account,
  Category,
  Currency,
  Transaction,
  TransactionType,
} from '../types/finance';
import { Translations } from '../i18n/translations';
import { getTodayIso } from '../utils/finance';

interface TransactionFormViewProps {
  accounts: Account[];
  categories: Category[];
  defaultCurrency: Currency;
  initialType: TransactionType;
  editingTransaction: Transaction | null;
  t: Translations;
  onSave: (tx: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>, editingId?: string) => void;
  onCancelEdit: () => void;
  onNotify: (msg: string, tone: 'success' | 'error' | 'info') => void;
}

export const TransactionFormView: React.FC<TransactionFormViewProps> = ({
  accounts,
  categories,
  defaultCurrency,
  initialType,
  editingTransaction,
  t,
  onSave,
  onCancelEdit,
  onNotify,
}) => {
  const [type, setType] = useState<TransactionType>(initialType);
  const [date, setDate] = useState<string>(getTodayIso());
  const [currency, setCurrency] = useState<Currency>(defaultCurrency);
  const [accountId, setAccountId] = useState<string>('');
  const [toAccountId, setToAccountId] = useState<string>('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [amount, setAmount] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [error, setError] = useState<string>('');

  const matchingAccounts = useMemo(
    () => accounts.filter((a) => a.currency === currency),
    [accounts, currency]
  );

  const matchingCategories = useMemo(
    () =>
      type === 'transfer'
        ? []
        : categories.filter((c) => c.type === type),
    [categories, type]
  );

  const selectedCategory = categories.find((c) => c.id === categoryId);
  const isRemittanceCategory =
    selectedCategory?.name.toLowerCase().includes('remittance') ?? false;

  const resetFormFields = (nextType: TransactionType = type, nextCurrency: Currency = defaultCurrency) => {
    setDate(getTodayIso());
    setCurrency(nextCurrency);
    const sameCurrAccs = accounts.filter((a) => a.currency === nextCurrency);
    setAccountId(sameCurrAccs[0]?.id ?? '');
    setToAccountId(sameCurrAccs[1]?.id ?? '');
    const nextCats =
      nextType === 'transfer'
        ? []
        : categories.filter((c) => c.type === nextType);
    setCategoryId(nextCats[0]?.id ?? '');
    setAmount('');
    setDescription('');
    setNotes('');
    setError('');
  };

  // Populate when editing or changing initialType
  useEffect(() => {
    if (editingTransaction) {
      setType(editingTransaction.type);
      setDate(editingTransaction.date);
      setCurrency(editingTransaction.currency);
      setAccountId(editingTransaction.accountId);
      setToAccountId(editingTransaction.toAccountId ?? '');
      setCategoryId(editingTransaction.categoryId ?? '');
      setAmount(String(editingTransaction.amount));
      setDescription(editingTransaction.description);
      setNotes(editingTransaction.notes ?? '');
      setError('');
    } else {
      setType(initialType);
      resetFormFields(initialType, defaultCurrency);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingTransaction, initialType]);

  // Keep account dropdowns valid when currency changes
  useEffect(() => {
    const valid = matchingAccounts.some((a) => a.id === accountId);
    if (!valid) {
      setAccountId(matchingAccounts[0]?.id ?? '');
    }
    if (type === 'transfer') {
      const toValid = matchingAccounts.some((a) => a.id === toAccountId && a.id !== accountId);
      if (!toValid) {
        const alt = matchingAccounts.find((a) => a.id !== (valid ? accountId : matchingAccounts[0]?.id));
        setToAccountId(alt?.id ?? '');
      }
    }
  }, [currency, matchingAccounts, accountId, toAccountId, type]);

  // Keep category valid when switching income/expense
  useEffect(() => {
    if (type !== 'transfer') {
      const valid = matchingCategories.some((c) => c.id === categoryId);
      if (!valid) {
        setCategoryId(matchingCategories[0]?.id ?? '');
      }
    }
  }, [type, matchingCategories, categoryId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError(t.form.requiredAmountError);
      return;
    }

    const fromAcc = accounts.find((a) => a.id === accountId);
    if (!fromAcc) {
      setError('Please select a valid account.');
      return;
    }

    if (fromAcc.currency !== currency) {
      setError(t.form.sameCurrencyError);
      return;
    }

    if (type === 'transfer') {
      const toAcc = accounts.find((a) => a.id === toAccountId);
      if (!toAcc || toAcc.id === fromAcc.id) {
        setError(t.form.sameAccountError);
        return;
      }
      if (toAcc.currency !== fromAcc.currency) {
        setError(t.form.sameCurrencyError);
        return;
      }
    }

    const fallbackDesc =
      type === 'transfer'
        ? `${fromAcc.name} → ${accounts.find((a) => a.id === toAccountId)?.name ?? ''}`
        : selectedCategory?.name ?? (type === 'income' ? t.actions.income : t.actions.expense);

    onSave(
      {
        type,
        date: date || getTodayIso(),
        currency,
        accountId: fromAcc.id,
        toAccountId: type === 'transfer' ? toAccountId : undefined,
        categoryId: type === 'transfer' ? undefined : categoryId || undefined,
        amount: Math.round(parsedAmount * 100) / 100,
        description: description.trim() || fallbackDesc,
        notes: notes.trim() || undefined,
      },
      editingTransaction?.id
    );

    // Clear all fields and reset cleanly for next entry
    resetFormFields(type, currency);
  };

  const handleManualReset = () => {
    if (editingTransaction) {
      onCancelEdit();
    }
    resetFormFields(type, defaultCurrency);
    onNotify(t.messages.formReset, 'info');
  };

  const inputClass =
    'min-h-[46px] w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-neutral-900 outline-none transition-colors focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100 dark:focus:border-emerald-500';
  const labelClass = 'mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300';

  return (
    <div className="animate-rf-in mx-auto max-w-2xl space-y-5 pb-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
          {editingTransaction ? t.form.editingTransaction : t.form.newEntry}
        </h1>
        <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
          {t.dashboard.independentNotice}
        </p>
      </div>

      {/* Type segmented control */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-neutral-200/70 p-1.5 dark:bg-neutral-800/80">
        {(
          [
            { id: 'income', label: t.actions.income, icon: ArrowDownLeft },
            { id: 'expense', label: t.actions.expense, icon: ArrowUpRight },
            { id: 'transfer', label: t.actions.transfer, icon: ArrowLeftRight },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = type === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setType(item.id);
                setError('');
              }}
              className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                active
                  ? item.id === 'income'
                    ? 'bg-emerald-700 text-white shadow-xs dark:bg-emerald-600'
                    : item.id === 'transfer'
                      ? 'bg-sky-700 text-white shadow-xs dark:bg-sky-600'
                      : 'bg-neutral-900 text-white shadow-xs dark:bg-neutral-100 dark:text-neutral-900'
                  : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Form card */}
      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18] sm:p-6"
      >
        {/* Helpful currency/transfer notes */}
        {type === 'transfer' && (
          <div className="flex items-start gap-2.5 rounded-xl bg-sky-50 px-3.5 py-3 text-xs leading-relaxed text-sky-900 dark:bg-sky-950/50 dark:text-sky-200">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{t.form.transferRuleHint}</span>
          </div>
        )}

        {type !== 'transfer' && isRemittanceCategory && (
          <div className="flex items-start gap-2.5 rounded-xl bg-emerald-50 px-3.5 py-3 text-xs leading-relaxed text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{t.form.remittanceHint}</span>
          </div>
        )}

        {/* Currency + Date */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <span className={labelClass}>{t.form.currency}</span>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-neutral-200 bg-neutral-50 p-1 dark:border-neutral-700 dark:bg-[#0D1612]">
              {(['SAR', 'BDT'] as const).map((curr) => (
                <button
                  key={curr}
                  type="button"
                  onClick={() => setCurrency(curr)}
                  className={`min-h-[38px] rounded-lg text-sm font-semibold transition-colors ${
                    currency === curr
                      ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                      : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white'
                  }`}
                >
                  {curr}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="tx-date" className={labelClass}>
              {t.form.date}
            </label>
            <input
              id="tx-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
              required
            />
          </div>
        </div>

        {/* Account pickers */}
        {type === 'transfer' ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="tx-from-account" className={labelClass}>
                {t.form.fromAccount} ({currency})
              </label>
              <select
                id="tx-from-account"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className={inputClass}
                required
              >
                {matchingAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.currency})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="tx-to-account" className={labelClass}>
                {t.form.toAccount} ({currency})
              </label>
              <select
                id="tx-to-account"
                value={toAccountId}
                onChange={(e) => setToAccountId(e.target.value)}
                className={inputClass}
                required
              >
                {matchingAccounts
                  .filter((a) => a.id !== accountId)
                  .map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({acc.currency})
                    </option>
                  ))}
              </select>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="tx-account" className={labelClass}>
                {t.form.account} ({currency})
              </label>
              <select
                id="tx-account"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className={inputClass}
                required
              >
                {matchingAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.currency})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="tx-category" className={labelClass}>
                {t.form.category}
              </label>
              <select
                id="tx-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className={inputClass}
                required
              >
                {matchingCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Amount */}
        <div>
          <label htmlFor="tx-amount" className={labelClass}>
            {t.form.amount} ({currency})
          </label>
          <input
            id="tx-amount"
            type="number"
            step="0.01"
            min="0.01"
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={`${inputClass} font-mono text-lg font-semibold tabular-nums`}
            required
          />
        </div>

        {/* Description */}
        <div>
          <label htmlFor="tx-description" className={labelClass}>
            {t.form.description}
          </label>
          <input
            id="tx-description"
            type="text"
            placeholder={
              type === 'transfer'
                ? 'e.g. Monthly wallet top up'
                : type === 'income'
                  ? 'e.g. Salary deposit'
                  : 'e.g. Household groceries'
            }
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={inputClass}
          />
        </div>

        {/* Notes */}
        <div>
          <label htmlFor="tx-notes" className={labelClass}>
            {t.form.notes}
          </label>
          <textarea
            id="tx-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-neutral-900 outline-none transition-colors focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100 dark:focus:border-emerald-500"
            placeholder="Optional reference details"
          />
        </div>

        {error && (
          <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
            {error}
          </p>
        )}

        {/* Submit / Reset buttons */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            className="min-h-[48px] flex-1 rounded-xl bg-emerald-700 px-6 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 active:scale-[0.99] dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            {editingTransaction ? t.actions.update : t.actions.save}
          </button>

          <button
            type="button"
            onClick={handleManualReset}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-white px-5 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            <RotateCcw className="h-4 w-4" />
            <span>{t.actions.reset}</span>
          </button>

          {editingTransaction && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="min-h-[48px] rounded-xl px-4 text-sm font-medium text-neutral-500 transition-colors hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white"
            >
              {t.actions.cancel}
            </button>
          )}
        </div>
      </form>
    </div>
  );
};
