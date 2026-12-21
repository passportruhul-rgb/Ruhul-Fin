import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Info,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  Currency,
  CurrencyDisplay,
  Investment,
  InvestmentEntry,
  InvestmentEntryType,
} from '../types/finance';
import { Translations } from '../i18n/translations';
import {
  computeInvestmentMetrics,
  formatDisplayDate,
  formatMoney,
  getTodayIso,
} from '../utils/finance';

interface InvestmentsViewProps {
  investments: Investment[];
  defaultCurrency: Currency;
  currencyDisplay: CurrencyDisplay;
  t: Translations;
  onAddInvestment: (inv: Omit<Investment, 'id' | 'entries' | 'createdAt' | 'updatedAt'>) => void;
  onDeleteInvestment: (inv: Investment) => void;
  onAddEntry: (invId: string, entry: Omit<InvestmentEntry, 'id' | 'createdAt'>) => void;
  onDeleteEntry: (invId: string, entryId: string) => void;
}

const INVESTMENT_CATEGORIES = ['Agriculture', 'Business', 'Land', 'Real Estate', 'Fixed Deposit', 'Partnership', 'Other'];

export const InvestmentsView: React.FC<InvestmentsViewProps> = ({
  investments,
  defaultCurrency,
  currencyDisplay,
  t,
  onAddInvestment,
  onDeleteInvestment,
  onAddEntry,
  onDeleteEntry,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(investments[0]?.id ?? null);

  // New investment form
  const [name, setName] = useState('');
  const [organization, setOrganization] = useState('');
  const [category, setCategory] = useState('Business');
  const [currency, setCurrency] = useState<Currency>(defaultCurrency);
  const [principalAmount, setPrincipalAmount] = useState('');
  const [date, setDate] = useState(getTodayIso());
  const [notes, setNotes] = useState('');

  // Inline entry form
  const [entryInvId, setEntryInvId] = useState<string | null>(null);
  const [entryType, setEntryType] = useState<InvestmentEntryType>('profit');
  const [entryAmount, setEntryAmount] = useState('');
  const [entryDate, setEntryDate] = useState(getTodayIso());
  const [entryNotes, setEntryNotes] = useState('');

  const resetForm = () => {
    setName('');
    setOrganization('');
    setCategory('Business');
    setCurrency(defaultCurrency);
    setPrincipalAmount('');
    setDate(getTodayIso());
    setNotes('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(principalAmount);
    if (!name.trim() || !Number.isFinite(num) || num <= 0) return;
    onAddInvestment({
      name: name.trim(),
      organization: organization.trim() || 'Independent',
      category,
      currency,
      principalAmount: Math.round(num * 100) / 100,
      date: date || getTodayIso(),
      notes: notes.trim() || undefined,
    });
    resetForm();
    setShowForm(false);
  };

  const openEntryForm = (invId: string, type: InvestmentEntryType) => {
    setEntryInvId(invId);
    setEntryType(type);
    setEntryAmount('');
    setEntryDate(getTodayIso());
    setEntryNotes('');
    setExpandedId(invId);
  };

  const handleEntrySubmit = (e: React.FormEvent, invId: string) => {
    e.preventDefault();
    const num = Number(entryAmount);
    if (!Number.isFinite(num) || num <= 0) return;
    onAddEntry(invId, {
      type: entryType,
      date: entryDate || getTodayIso(),
      amount: Math.round(num * 100) / 100,
      notes: entryNotes.trim() || undefined,
    });
    setEntryInvId(null);
    setEntryAmount('');
    setEntryNotes('');
  };

  const summaries = useMemo(() => {
    const out = {
      SAR: { principal: 0, returned: 0, receivable: 0, profit: 0 },
      BDT: { principal: 0, returned: 0, receivable: 0, profit: 0 },
    };
    for (const inv of investments) {
      const m = computeInvestmentMetrics(inv);
      out[inv.currency].principal += inv.principalAmount;
      out[inv.currency].returned += m.returnedPrincipal;
      out[inv.currency].receivable += m.remainingReceivable;
      out[inv.currency].profit += m.totalProfit;
    }
    return out;
  }, [investments]);

  const inputClass =
    'min-h-[44px] w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100';

  return (
    <div className="animate-rf-in space-y-5 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
            {t.investments.title}
          </h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            {t.investments.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((prev) => !prev)}
          className="flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>{t.actions.addInvestment}</span>
        </button>
      </div>

      {/* Clear rule note */}
      <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200/70 bg-emerald-50/70 px-4 py-3 text-xs leading-relaxed text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{t.investments.principalNote}</span>
      </div>

      {/* Separated SAR & BDT summaries */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {(['SAR', 'BDT'] as const).map((curr) => (
          <div
            key={curr}
            className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]"
          >
            <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
              {curr} Portfolio Summary
            </p>
            <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">{t.investments.principal}</p>
                <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">
                  {formatMoney(summaries[curr].principal, curr, currencyDisplay)}
                </p>
              </div>
              <div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">{t.investments.returned}</p>
                <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-sky-700 dark:text-sky-400">
                  {formatMoney(summaries[curr].returned, curr, currencyDisplay)}
                </p>
              </div>
              <div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">{t.investments.receivable}</p>
                <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-neutral-800 dark:text-neutral-200">
                  {formatMoney(summaries[curr].receivable, curr, currencyDisplay)}
                </p>
              </div>
              <div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">{t.investments.profit}</p>
                <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatMoney(summaries[curr].profit, curr, currencyDisplay)}
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Add investment form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="animate-rf-in space-y-4 rounded-2xl border border-emerald-200 bg-white p-5 dark:border-emerald-900 dark:bg-[#121D18]"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                {t.investments.name}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Paddy Field Lease Share"
                className={inputClass}
                required
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                {t.investments.organization}
              </label>
              <input
                type="text"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="e.g. Cumilla Agro Cooperative"
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                {t.investments.category}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={inputClass}
              >
                {INVESTMENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                {t.form.currency}
              </span>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800">
                {(['SAR', 'BDT'] as const).map((curr) => (
                  <button
                    key={curr}
                    type="button"
                    onClick={() => setCurrency(curr)}
                    className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors ${
                      currency === curr
                        ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                        : 'text-neutral-600 dark:text-neutral-300'
                    }`}
                  >
                    {curr}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                {t.investments.principal} ({currency})
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={principalAmount}
                onChange={(e) => setPrincipalAmount(e.target.value)}
                placeholder="0.00"
                className={`${inputClass} font-mono tabular-nums`}
                required
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                {t.form.date}
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={`${inputClass} font-mono`}
                required
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300">
              {t.form.notes}
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contract duration or terms"
              className={inputClass}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-emerald-700 px-6 text-sm font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600"
            >
              {t.actions.save}
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-neutral-200 px-4 text-sm font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{t.actions.reset}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="min-h-[44px] px-3 text-sm font-medium text-neutral-500"
            >
              {t.actions.cancel}
            </button>
          </div>
        </form>
      )}

      {/* List */}
      {investments.length === 0 ? (
        <div className="rounded-2xl border border-neutral-200 bg-white p-10 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:bg-[#121D18] dark:text-neutral-400">
          {t.investments.noInvestments}
        </div>
      ) : (
        <div className="space-y-4">
          {investments.map((inv) => {
            const m = computeInvestmentMetrics(inv);
            const isExpanded = expandedId === inv.id;

            return (
              <div
                key={inv.id}
                className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 text-xs text-neutral-500 dark:text-neutral-400">
                      <span>{inv.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{inv.organization}</span>
                      <span aria-hidden="true">·</span>
                      <span>{inv.currency}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDisplayDate(inv.date)}</span>
                    </p>
                    <h3 className="mt-1 text-lg font-semibold text-neutral-900 dark:text-neutral-50">
                      {inv.name}
                    </h3>
                  </div>

                  <div className="text-right">
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {t.investments.receivable}
                    </p>
                    <p className="font-mono text-xl font-bold tabular-nums text-neutral-900 dark:text-neutral-50">
                      {formatMoney(m.remainingReceivable, inv.currency, currencyDisplay)}
                    </p>
                  </div>
                </div>

                {/* Separated figures */}
                <div className="mt-4 grid grid-cols-3 gap-3 border-y border-neutral-100 py-3 dark:border-neutral-800">
                  <div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">{t.investments.principal}</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">
                      {formatMoney(inv.principalAmount, inv.currency, currencyDisplay)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">{t.investments.returned}</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-sky-700 dark:text-sky-400">
                      {formatMoney(m.returnedPrincipal, inv.currency, currencyDisplay)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">{t.investments.profit}</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatMoney(m.totalProfit, inv.currency, currencyDisplay)}
                    </p>
                  </div>
                </div>

                {/* Actions */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEntryForm(inv.id, 'principal_return')}
                      className="min-h-[38px] rounded-xl border border-sky-200 bg-sky-50 px-3 text-xs font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-300"
                    >
                      {t.actions.addReturn}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEntryForm(inv.id, 'profit')}
                      className="min-h-[38px] rounded-xl bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600"
                    >
                      {t.actions.addProfit}
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : inv.id)}
                      className="flex min-h-[38px] items-center gap-1 rounded-xl px-2.5 text-xs font-medium text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                    >
                      <span>{t.investments.history} ({inv.entries.length})</span>
                      {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDeleteInvestment(inv)}
                    aria-label={t.actions.delete}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-neutral-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                {/* Inline entry form */}
                {entryInvId === inv.id && (
                  <form
                    onSubmit={(e) => handleEntrySubmit(e, inv.id)}
                    className="mt-4 space-y-3 rounded-xl bg-neutral-50 p-4 dark:bg-[#0D1612]"
                  >
                    <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                      {entryType === 'principal_return'
                        ? t.investments.principalReturnLabel
                        : t.investments.profitLabel}{' '}
                      ({inv.currency})
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={entryAmount}
                        onChange={(e) => setEntryAmount(e.target.value)}
                        placeholder={`Amount (${inv.currency})`}
                        className={`${inputClass} font-mono tabular-nums`}
                        required
                      />
                      <input
                        type="date"
                        value={entryDate}
                        onChange={(e) => setEntryDate(e.target.value)}
                        className={`${inputClass} font-mono`}
                        required
                      />
                      <input
                        type="text"
                        value={entryNotes}
                        onChange={(e) => setEntryNotes(e.target.value)}
                        placeholder={t.form.notes}
                        className={inputClass}
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        className="min-h-[40px] rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800"
                      >
                        {t.actions.save}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEntryInvId(null)}
                        className="min-h-[40px] px-3 text-xs font-medium text-neutral-500"
                      >
                        {t.actions.cancel}
                      </button>
                    </div>
                  </form>
                )}

                {/* History */}
                {isExpanded && (
                  <div className="mt-3 divide-y divide-neutral-100 border-t border-neutral-100 pt-2 dark:divide-neutral-800 dark:border-neutral-800">
                    {inv.notes && (
                      <p className="py-2 text-xs text-neutral-500 dark:text-neutral-400">
                        {inv.notes}
                      </p>
                    )}
                    {inv.entries.length === 0 ? (
                      <p className="py-3 text-xs text-neutral-500 dark:text-neutral-400">
                        {t.investments.noEntries}
                      </p>
                    ) : (
                      [...inv.entries]
                        .sort((a, b) => b.date.localeCompare(a.date))
                        .map((entry) => {
                          const isProfit = entry.type === 'profit';
                          return (
                            <div key={entry.id} className="flex items-center justify-between gap-3 py-2.5">
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                                  {isProfit
                                    ? t.investments.profitLabel
                                    : t.investments.principalReturnLabel}{' '}
                                  ·{' '}
                                  <span className="font-mono font-normal text-neutral-500 dark:text-neutral-400">
                                    {formatDisplayDate(entry.date)}
                                  </span>
                                </p>
                                {entry.notes && (
                                  <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                                    {entry.notes}
                                  </p>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                <span
                                  className={`font-mono text-sm font-semibold tabular-nums ${
                                    isProfit
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-sky-700 dark:text-sky-400'
                                  }`}
                                >
                                  {formatMoney(entry.amount, inv.currency, currencyDisplay)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => onDeleteEntry(inv.id, entry.id)}
                                  aria-label={t.actions.delete}
                                  className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
