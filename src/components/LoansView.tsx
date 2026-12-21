import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  Account,
  Currency,
  CurrencyDisplay,
  Loan,
  LoanDirection,
  LoanRepayment,
} from '../types/finance';
import { Translations } from '../i18n/translations';
import {
  computeLoanMetrics,
  formatDisplayDate,
  formatMoney,
  getTodayIso,
} from '../utils/finance';

interface LoansViewProps {
  loans: Loan[];
  accounts: Account[];
  defaultCurrency: Currency;
  currencyDisplay: CurrencyDisplay;
  t: Translations;
  onAddLoan: (loan: Omit<Loan, 'id' | 'repayments' | 'createdAt' | 'updatedAt'>) => void;
  onDeleteLoan: (loan: Loan) => void;
  onAddRepayment: (
    loanId: string,
    repayment: Omit<LoanRepayment, 'id' | 'createdAt'>,
    linkedAccountId?: string
  ) => void;
  onDeleteRepayment: (loanId: string, repaymentId: string) => void;
}

export const LoansView: React.FC<LoansViewProps> = ({
  loans,
  accounts,
  defaultCurrency,
  currencyDisplay,
  t,
  onAddLoan,
  onDeleteLoan,
  onAddRepayment,
  onDeleteRepayment,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(loans[0]?.id ?? null);
  const [filterDir, setFilterDir] = useState<'all' | LoanDirection>('all');

  // New loan form state
  const [counterparty, setCounterparty] = useState('');
  const [direction, setDirection] = useState<LoanDirection>('given');
  const [currency, setCurrency] = useState<Currency>(defaultCurrency);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getTodayIso());
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');

  // Repayment inline form state
  const [repLoanId, setRepLoanId] = useState<string | null>(null);
  const [repAmount, setRepAmount] = useState('');
  const [repDate, setRepDate] = useState(getTodayIso());
  const [repNotes, setRepNotes] = useState('');
  const [repLinkAccount, setRepLinkAccount] = useState(false);
  const [repAccountId, setRepAccountId] = useState('');

  const resetLoanForm = () => {
    setCounterparty('');
    setDirection('given');
    setCurrency(defaultCurrency);
    setAmount('');
    setDate(getTodayIso());
    setDueDate('');
    setNotes('');
    setFormError('');
  };

  const handleSubmitLoan = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const num = Number(amount);
    if (!counterparty.trim()) {
      setFormError('Please enter a borrower or lender name.');
      return;
    }
    if (!Number.isFinite(num) || num <= 0) {
      setFormError(t.form.requiredAmountError);
      return;
    }
    onAddLoan({
      counterparty: counterparty.trim(),
      direction,
      currency,
      amount: Math.round(num * 100) / 100,
      date: date || getTodayIso(),
      dueDate: dueDate || undefined,
      notes: notes.trim() || undefined,
    });
    resetLoanForm();
    setShowForm(false);
  };

  const openRepaymentForm = (loan: Loan) => {
    setRepLoanId(loan.id);
    setRepAmount('');
    setRepDate(getTodayIso());
    setRepNotes('');
    setRepLinkAccount(false);
    const sameCurr = accounts.filter((a) => a.currency === loan.currency);
    setRepAccountId(sameCurr[0]?.id ?? '');
    setExpandedId(loan.id);
  };

  const handleRepaymentSubmit = (e: React.FormEvent, loan: Loan) => {
    e.preventDefault();
    const num = Number(repAmount);
    if (!Number.isFinite(num) || num <= 0) return;
    onAddRepayment(
      loan.id,
      {
        date: repDate || getTodayIso(),
        amount: Math.round(num * 100) / 100,
        notes: repNotes.trim() || undefined,
      },
      repLinkAccount && repAccountId ? repAccountId : undefined
    );
    setRepLoanId(null);
    setRepAmount('');
    setRepNotes('');
    setRepLinkAccount(false);
  };

  // Independent SAR / BDT totals
  const summary = useMemo(() => {
    const out = {
      SAR: { receivable: 0, payable: 0 },
      BDT: { receivable: 0, payable: 0 },
    };
    for (const loan of loans) {
      const { remaining } = computeLoanMetrics(loan);
      if (loan.direction === 'given') out[loan.currency].receivable += remaining;
      else out[loan.currency].payable += remaining;
    }
    return out;
  }, [loans]);

  const visibleLoans = useMemo(
    () => loans.filter((l) => filterDir === 'all' || l.direction === filterDir),
    [loans, filterDir]
  );

  const inputClass =
    'min-h-[44px] w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100';

  return (
    <div className="animate-rf-in space-y-5 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
            {t.loans.title}
          </h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            {t.loans.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((prev) => !prev)}
          className="flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>{t.actions.addLoan}</span>
        </button>
      </div>

      {/* Separated SAR & BDT Outstanding Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {(['SAR', 'BDT'] as const).map((curr) => (
          <div
            key={curr}
            className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]"
          >
            <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
              {curr} Outstanding
            </p>
            <div className="mt-3 grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {t.loans.given}
                </p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatMoney(summary[curr].receivable, curr, currencyDisplay)}
                </p>
              </div>
              <div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {t.loans.taken}
                </p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                  {formatMoney(summary[curr].payable, curr, currencyDisplay)}
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Add Loan Form */}
      {showForm && (
        <form
          onSubmit={handleSubmitLoan}
          className="animate-rf-in space-y-4 rounded-2xl border border-emerald-200 bg-white p-5 dark:border-emerald-900 dark:bg-[#121D18]"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                {t.loans.counterparty}
              </label>
              <input
                type="text"
                value={counterparty}
                onChange={(e) => setCounterparty(e.target.value)}
                placeholder="e.g. Tariq Mahmud"
                className={inputClass}
                required
              />
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                {t.loans.direction}
              </span>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800">
                {(['given', 'taken'] as const).map((dir) => (
                  <button
                    key={dir}
                    type="button"
                    onClick={() => setDirection(dir)}
                    className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors ${
                      direction === dir
                        ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                        : 'text-neutral-600 dark:text-neutral-300'
                    }`}
                  >
                    {dir === 'given' ? t.loans.given : t.loans.taken}
                  </button>
                ))}
              </div>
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
                        ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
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
                {t.loans.loanAmount} ({currency})
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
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

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                {t.loans.dueDate}
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={`${inputClass} font-mono`}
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
              placeholder="Agreement details or purpose"
              className={inputClass}
            />
          </div>

          {formError && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{formError}</p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-emerald-700 px-6 text-sm font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600"
            >
              {t.actions.save}
            </button>
            <button
              type="button"
              onClick={resetLoanForm}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-neutral-200 px-4 text-sm font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{t.actions.reset}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="min-h-[44px] px-3 text-sm font-medium text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
            >
              {t.actions.cancel}
            </button>
          </div>
        </form>
      )}

      {/* Filter tabs */}
      <div className="flex w-fit items-center gap-1 rounded-xl bg-neutral-200/70 p-1 dark:bg-neutral-800/80">
        {(['all', 'given', 'taken'] as const).map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => setFilterDir(d)}
            className={`min-h-[36px] rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              filterDir === d
                ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-700 dark:text-white'
                : 'text-neutral-600 dark:text-neutral-300'
            }`}
          >
            {d === 'all' ? t.transactions.all : d === 'given' ? t.loans.given : t.loans.taken}
          </button>
        ))}
      </div>

      {/* Loans list */}
      {visibleLoans.length === 0 ? (
        <div className="rounded-2xl border border-neutral-200 bg-white p-10 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:bg-[#121D18] dark:text-neutral-400">
          {t.loans.noLoans}
        </div>
      ) : (
        <div className="space-y-3">
          {visibleLoans.map((loan) => {
            const metrics = computeLoanMetrics(loan);
            const isExpanded = expandedId === loan.id;
            const StatusIcon =
              metrics.status === 'paid'
                ? CheckCircle2
                : metrics.status === 'overdue'
                  ? AlertCircle
                  : Clock;
            const statusColor =
              metrics.status === 'paid'
                ? 'text-emerald-700 dark:text-emerald-400'
                : metrics.status === 'overdue'
                  ? 'text-rose-600 dark:text-rose-400'
                  : metrics.status === 'partial'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-neutral-600 dark:text-neutral-300';

            return (
              <div
                key={loan.id}
                className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
                      <span>{loan.direction === 'given' ? t.loans.given : t.loans.taken}</span>
                      <span aria-hidden="true">·</span>
                      <span>{loan.currency}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDisplayDate(loan.date)}</span>
                      {loan.dueDate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Due {formatDisplayDate(loan.dueDate)}</span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-1 text-lg font-semibold text-neutral-900 dark:text-neutral-50">
                      {loan.counterparty}
                    </h3>
                    <div className={`mt-1 flex items-center gap-1.5 text-xs font-semibold ${statusColor}`}>
                      <StatusIcon className="h-3.5 w-3.5" />
                      <span>{t.loans.statuses[metrics.status]}</span>
                    </div>
                  </div>

                  <div className="text-right">
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {t.loans.remaining}
                    </p>
                    <p className="font-mono text-xl font-bold tabular-nums text-neutral-900 dark:text-neutral-50">
                      {formatMoney(metrics.remaining, loan.currency, currencyDisplay)}
                    </p>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between text-xs font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                    <span>
                      {t.loans.paidAmount}: {formatMoney(metrics.paid, loan.currency, currencyDisplay)}
                    </span>
                    <span>
                      {t.loans.loanAmount}: {formatMoney(loan.amount, loan.currency, currencyDisplay)} ({metrics.progressPct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                    <div
                      className="h-full rounded-full bg-emerald-600 transition-all dark:bg-emerald-500"
                      style={{ width: `${metrics.progressPct}%` }}
                    />
                  </div>
                </div>

                {/* Actions */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-3 dark:border-neutral-800">
                  <div className="flex flex-wrap items-center gap-2">
                    {metrics.remaining > 0 && (
                      <button
                        type="button"
                        onClick={() => openRepaymentForm(loan)}
                        className="min-h-[38px] rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600"
                      >
                        {t.actions.addRepayment}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : loan.id)}
                      className="flex min-h-[38px] items-center gap-1 rounded-xl px-2.5 text-xs font-medium text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                    >
                      <span>{t.loans.repaymentHistory} ({loan.repayments.length})</span>
                      {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDeleteLoan(loan)}
                    aria-label={t.actions.delete}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-neutral-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                {/* Repayment inline form */}
                {repLoanId === loan.id && (
                  <form
                    onSubmit={(e) => handleRepaymentSubmit(e, loan)}
                    className="mt-4 space-y-3 rounded-xl bg-neutral-50 p-4 dark:bg-[#0D1612]"
                  >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        max={metrics.remaining}
                        value={repAmount}
                        onChange={(e) => setRepAmount(e.target.value)}
                        placeholder={`Max ${metrics.remaining} ${loan.currency}`}
                        className={`${inputClass} font-mono tabular-nums`}
                        required
                      />
                      <input
                        type="date"
                        value={repDate}
                        onChange={(e) => setRepDate(e.target.value)}
                        className={`${inputClass} font-mono`}
                        required
                      />
                      <input
                        type="text"
                        value={repNotes}
                        onChange={(e) => setRepNotes(e.target.value)}
                        placeholder={t.form.notes}
                        className={inputClass}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <label className="flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300">
                        <input
                          type="checkbox"
                          checked={repLinkAccount}
                          onChange={(e) => setRepLinkAccount(e.target.checked)}
                          className="h-4 w-4 rounded border-neutral-300 accent-emerald-700"
                        />
                        <span>{t.loans.linkAccount}</span>
                      </label>

                      {repLinkAccount && (
                        <select
                          value={repAccountId}
                          onChange={(e) => setRepAccountId(e.target.value)}
                          className="min-h-[38px] rounded-lg border border-neutral-200 bg-white px-2.5 text-xs dark:border-neutral-700 dark:bg-neutral-900"
                        >
                          {accounts
                            .filter((a) => a.currency === loan.currency)
                            .map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name} ({a.currency})
                              </option>
                            ))}
                        </select>
                      )}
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
                        onClick={() => setRepLoanId(null)}
                        className="min-h-[40px] px-3 text-xs font-medium text-neutral-500"
                      >
                        {t.actions.cancel}
                      </button>
                    </div>
                  </form>
                )}

                {/* Repayment history */}
                {isExpanded && (
                  <div className="mt-3 divide-y divide-neutral-100 border-t border-neutral-100 pt-2 dark:divide-neutral-800 dark:border-neutral-800">
                    {loan.notes && (
                      <p className="py-2 text-xs text-neutral-500 dark:text-neutral-400">
                        {loan.notes}
                      </p>
                    )}
                    {loan.repayments.length === 0 ? (
                      <p className="py-3 text-xs text-neutral-500 dark:text-neutral-400">
                        {t.loans.noRepayments}
                      </p>
                    ) : (
                      loan.repayments.map((rep) => (
                        <div key={rep.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                          <div className="min-w-0">
                            <p className="font-mono text-xs text-neutral-500 dark:text-neutral-400">
                              {formatDisplayDate(rep.date)}
                            </p>
                            <p className="truncate text-xs text-neutral-700 dark:text-neutral-300">
                              {rep.notes || 'Repayment'}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                              {formatMoney(rep.amount, loan.currency, currencyDisplay)}
                            </span>
                            <button
                              type="button"
                              onClick={() => onDeleteRepayment(loan.id, rep.id)}
                              aria-label={t.actions.delete}
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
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
