import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  Account,
  Currency,
  CurrencyDisplay,
  Language,
  Loan,
  LoanDirection,
  Transaction,
  UnifiedEntryMode,
} from '../types/finance';
import { Translations } from '../i18n/translations';
import {
  computeLoanMetrics,
  formatDisplayDate,
  formatMoney,
} from '../utils/finance';
import { ExportMediaButtons } from './ExportMediaButtons';
import { sanitizeFilenamePart } from '../utils/exportMedia';
import { getActiveCurrencies, getCurrencyName } from '../utils/currencies';
import { getEditLockMessage, isEditLockedForRecord } from '../utils/editLock';

interface LoansViewProps {
  loans: Loan[];
  accounts: Account[];
  transactions: Transaction[];
  language: Language;
  isDark: boolean;
  currencyDisplay: CurrencyDisplay;
  t: Translations;
  onOpenUnifiedAdd: (mode: UnifiedEntryMode, refId?: string) => void;
  onUpdateLoan: (
    updated: Omit<Loan, 'id' | 'repayments' | 'createdAt' | 'updatedAt'>,
    loanId: string
  ) => void;
  onDeleteLoan: (loan: Loan) => void;
  onDeleteRepayment: (loanId: string, repaymentId: string) => void;
  editLockEnabled?: boolean;
  onNotify: (msg: string, tone: 'success' | 'error' | 'info') => void;
}

export const LoansView: React.FC<LoansViewProps> = ({
  loans,
  accounts,
  transactions,
  language,
  isDark,
  currencyDisplay,
  t,
  onOpenUnifiedAdd,
  onUpdateLoan,
  onDeleteLoan,
  onDeleteRepayment,
  editLockEnabled = false,
  onNotify,
}) => {
  const isBn = language === 'bn';
  const pageRef = useRef<HTMLDivElement | null>(null);
  const summaryRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [expandedIds, setExpandedIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem('rf_expanded_loans');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
    } catch {
      return [];
    }
  });
  const [captureForceIds, setCaptureForceIds] = useState<string[]>([]);
  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      try {
        window.localStorage.setItem('rf_expanded_loans', JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };
  const [filterDir, setFilterDir] = useState<'all' | LoanDirection>('all');
  const [search, setSearch] = useState('');

  // Loan edit modal state
  const [editingLoan, setEditingLoan] = useState<Loan | null>(null);
  const [editCounterparty, setEditCounterparty] = useState('');
  const [editDirection, setEditDirection] = useState<LoanDirection>('given');
  const [editCurrency, setEditCurrency] = useState<Currency>('SAR');
  const [editAmount, setEditAmount] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editAccountId, setEditAccountId] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState('');

  const allCurrencies = useMemo(
    () => getActiveCurrencies({ accounts, loans }),
    [accounts, loans]
  );

  const editMatchingAccounts = useMemo(
    () => accounts.filter((a) => a.currency === editCurrency),
    [accounts, editCurrency]
  );

  const openEditLoan = (loan: Loan) => {
    if (isEditLockedForRecord(loan.createdAt, loan.date, editLockEnabled)) {
      onNotify(getEditLockMessage(isBn), 'info');
      return;
    }
    setEditingLoan(loan);
    setEditCounterparty(loan.counterparty);
    setEditDirection(loan.direction);
    setEditCurrency(loan.currency);
    setEditAmount(String(loan.amount));
    setEditDate(loan.date);
    setEditDueDate(loan.dueDate ?? '');
    setEditAccountId(loan.accountId ?? accounts.find((a) => a.currency === loan.currency)?.id ?? '');
    setEditNotes(loan.notes ?? '');
    setEditError('');
  };

  const closeEditLoan = () => {
    setEditingLoan(null);
    setEditError('');
  };

  const handleSubmitEditLoan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLoan) return;
    const trimmedName = editCounterparty.trim();
    if (!trimmedName) {
      setEditError(isBn ? 'ব্যক্তি বা প্রতিষ্ঠানের নাম লিখুন।' : 'Please enter a person or lender name.');
      return;
    }
    const parsedAmount = Number(editAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setEditError(t.form.requiredAmountError);
      return;
    }
    const rounded = Math.round(parsedAmount * 100) / 100;
    const paidTotal = editingLoan.repayments.reduce((sum, r) => sum + r.amount, 0);
    if (rounded < paidTotal - 0.001) {
      setEditError(
        isBn
          ? `মোট পরিশোধ (${formatMoney(paidTotal, editCurrency, currencyDisplay)}) এর চেয়ে কম পরিমাণ দেওয়া যাবে না।`
          : `Amount cannot be less than already repaid (${formatMoney(paidTotal, editCurrency, currencyDisplay)}).`
      );
      return;
    }
    const validAccountId =
      editMatchingAccounts.some((a) => a.id === editAccountId)
        ? editAccountId
        : editMatchingAccounts[0]?.id || undefined;

    onUpdateLoan(
      {
        counterparty: trimmedName,
        direction: editDirection,
        currency: editCurrency,
        amount: rounded,
        date: editDate || editingLoan.date,
        dueDate: editDueDate || undefined,
        accountId: validAccountId,
        notes: editNotes.trim() || undefined,
      },
      editingLoan.id
    );
    closeEditLoan();
  };

  const accountNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const acc of accounts) map.set(acc.id, acc.name);
    return map;
  }, [accounts]);

  // Independent per-currency totals
  const summary = useMemo(() => {
    const out: Record<string, { receivable: number; payable: number }> = {};
    for (const loan of loans) {
      if (!out[loan.currency]) out[loan.currency] = { receivable: 0, payable: 0 };
      const { remaining } = computeLoanMetrics(loan);
      if (loan.direction === 'given') out[loan.currency].receivable += remaining;
      else out[loan.currency].payable += remaining;
    }
    return out;
  }, [loans]);

  const summaryCurrencies = useMemo(() => {
    const loanCurrs = Object.keys(summary);
    if (loanCurrs.length > 0) return getActiveCurrencies({ loans });
    return getActiveCurrencies({ accounts }).slice(0, 2);
  }, [summary, loans, accounts]);

  const visibleLoans = useMemo(() => {
    const q = search.trim().toLowerCase();
    return loans.filter((l) => {
      if (filterDir !== 'all' && l.direction !== filterDir) return false;
      if (!q) return true;
      const originAcc = l.accountId ? accountNameById.get(l.accountId) ?? '' : '';
      const repText = l.repayments
        .map((r) => `${r.notes ?? ''} ${r.amount} ${r.date} ${r.accountId ? accountNameById.get(r.accountId) ?? '' : ''}`)
        .join(' ');
      const haystack = `${l.counterparty} ${l.notes ?? ''} ${l.currency} ${l.direction} ${l.date} ${l.dueDate ?? ''} ${l.amount} ${originAcc} ${repText}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [loans, filterDir, search, accountNameById]);

  // Pull linked transactions for each loan so user sees full automatic details
  const linkedTxsByLoan = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const tx of transactions) {
      if (tx.refType === 'loan' && tx.refId) {
        const list = map.get(tx.refId) ?? [];
        list.push(tx);
        map.set(tx.refId, list);
      }
    }
    return map;
  }, [transactions]);

  return (
    <div ref={pageRef} className="animate-rf-in space-y-5 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
            {t.loans.title}
          </h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            {isBn
              ? 'এক পেজ থেকে এড করা সব লোন ও পরিশোধের অটো হিসাব ও বিস্তারিত'
              : 'Auto-synced balances and full account details from the unified entry form'}
          </p>
        </div>

        <div data-export-ignore="true" className="flex flex-wrap items-center gap-2">
          <ExportMediaButtons
            targetRef={pageRef}
            filenameBase="ruhul-finance-loans-all"
            title={isBn ? 'সব লোনের হিসাব' : 'All Loans Statement'}
            isDark={isDark}
            isBengali={isBn}
            onNotify={onNotify}
          />
          <button
            type="button"
            onClick={() => onOpenUnifiedAdd('loan_given')}
            className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>{isBn ? 'লোন যোগ' : t.actions.addLoan}</span>
          </button>
        </div>
      </div>

      {/* Separated SAR & BDT Outstanding Summary */}
      <div ref={summaryRef} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
            {isBn ? 'বকেয়া সারসংক্ষেপ (শুধু এই অংশ সেভ/প্রিন্ট)' : 'Outstanding Summary'}
          </p>
          <ExportMediaButtons
            targetRef={summaryRef}
            filenameBase="ruhul-finance-loans-summary"
            title={isBn ? 'লোন বকেয়া সারসংক্ষেপ' : 'Loans Outstanding Summary'}
            isDark={isDark}
            isBengali={isBn}
            compact
            onNotify={onNotify}
          />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {summaryCurrencies.map((curr) => {
          const item = summary[curr] ?? { receivable: 0, payable: 0 };
          return (
            <div
              key={curr}
              className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]"
            >
              <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                {curr} {isBn ? 'বকেয়া সারসংক্ষেপ' : 'Outstanding'}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
                <div className="min-w-0">
                  <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">
                    {t.loans.given}
                  </p>
                  <p className="mt-1 break-words font-mono text-base font-semibold leading-snug tabular-nums text-emerald-700 dark:text-emerald-400 sm:text-lg">
                    {formatMoney(item.receivable, curr, currencyDisplay)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium leading-snug text-rose-600 dark:text-rose-400">
                    {t.loans.taken}
                  </p>
                  <p className="mt-1 inline-block max-w-full break-words rounded-lg border border-rose-200/90 bg-rose-50 px-2 py-0.5 font-mono text-base font-bold leading-snug tabular-nums text-rose-700 shadow-xs shadow-rose-200/80 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300 dark:shadow-rose-950/70 sm:text-lg">
                    {formatMoney(item.payable, curr, currencyDisplay)}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
        </div>
      </div>

      {/* Search + Filter tabs + quick mode links */}
      <div data-export-ignore="true" className="space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isBn
                ? 'নাম, নোট, একাউন্ট, তারিখ বা টাকা দিয়ে লোন খুঁজুন...'
                : 'Search loan by person, notes, account, date, amount...'
            }
            className="min-h-[42px] w-full rounded-xl border border-neutral-200 bg-white pl-10 pr-4 text-sm text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#121D18] dark:text-neutral-100"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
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

          <button
            type="button"
            onClick={() => onOpenUnifiedAdd('loan_taken')}
            className="min-h-[36px] rounded-xl border border-amber-200 bg-amber-50 px-3 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300 whitespace-nowrap"
          >
            {isBn ? '+ লোন নেয়া যোগ' : '+ Add Borrowed Loan'}
          </button>
        </div>
      </div>

      {/* Loans list */}
      {visibleLoans.length === 0 ? (
        <div className="rounded-2xl border border-neutral-200 bg-white p-10 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:bg-[#121D18] dark:text-neutral-400">
          <p>{t.loans.noLoans}</p>
          <button
            data-export-ignore="true"
            type="button"
            onClick={() => onOpenUnifiedAdd('loan_given')}
            className="mt-4 min-h-[42px] rounded-xl bg-emerald-700 px-5 text-xs font-semibold text-white hover:bg-emerald-800"
          >
            {isBn ? 'লেনদেন ফর্ম থেকে লোন যোগ করুন' : 'Add Loan in Unified Form'}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleLoans.map((loan) => {
            const metrics = computeLoanMetrics(loan);
            const isExpanded = expandedIds.includes(loan.id) || captureForceIds.includes(loan.id);
            const originAcc = loan.accountId ? accountNameById.get(loan.accountId) : undefined;
            const linkedTxs = linkedTxsByLoan.get(loan.id) ?? [];
            const isLoanLocked = isEditLockedForRecord(loan.createdAt, loan.date, editLockEnabled);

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
                ref={(el) => {
                  cardRefs.current[loan.id] = el;
                }}
                className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]"
              >
                <div data-export-keep-together="true" className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-snug text-neutral-500 dark:text-neutral-400">
                      <span
                        className={`whitespace-nowrap ${
                          loan.direction === 'taken'
                            ? 'font-semibold text-rose-600 dark:text-rose-400'
                            : ''
                        }`}
                      >
                        {loan.direction === 'given' ? t.loans.given : t.loans.taken}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="whitespace-nowrap">{loan.currency}</span>
                      <span aria-hidden="true">·</span>
                      <span className="whitespace-nowrap">{formatDisplayDate(loan.date)}</span>
                      {originAcc && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="whitespace-nowrap font-medium text-neutral-700 dark:text-neutral-300">
                            {loan.direction === 'given' ? `${originAcc} →` : `→ ${originAcc}`}
                          </span>
                        </>
                      )}
                      {loan.dueDate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="whitespace-nowrap">Due {formatDisplayDate(loan.dueDate)}</span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-2 break-words text-lg font-semibold leading-snug text-neutral-900 dark:text-neutral-50">
                      {loan.counterparty}
                    </h3>
                    <div className={`mt-1.5 flex items-center gap-1.5 text-xs font-semibold ${statusColor}`}>
                      <StatusIcon className="h-3.5 w-3.5 shrink-0" />
                      <span className="whitespace-nowrap">{t.loans.statuses[metrics.status]}</span>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <p
                      className={`whitespace-nowrap text-xs leading-snug ${
                        loan.direction === 'taken' && metrics.remaining > 0
                          ? 'font-medium text-rose-600 dark:text-rose-400'
                          : 'text-neutral-500 dark:text-neutral-400'
                      }`}
                    >
                      {t.loans.remaining}
                    </p>
                    <p
                      className={`mt-1 inline-block whitespace-nowrap font-mono text-xl font-bold leading-snug tabular-nums ${
                        loan.direction === 'taken' && metrics.remaining > 0
                          ? 'rounded-xl border border-rose-200/90 bg-rose-50 px-2.5 py-0.5 text-rose-700 shadow-sm shadow-rose-200/80 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300 dark:shadow-rose-950/70'
                          : 'text-neutral-900 dark:text-neutral-50'
                      }`}
                    >
                      {formatMoney(metrics.remaining, loan.currency, currencyDisplay)}
                    </p>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="mt-5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs font-mono leading-snug tabular-nums text-neutral-500 dark:text-neutral-400">
                    <span className="whitespace-nowrap">
                      {t.loans.paidAmount}: {formatMoney(metrics.paid, loan.currency, currencyDisplay)}
                    </span>
                    <span className="whitespace-nowrap">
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
                <div data-export-ignore="true" className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-3 dark:border-neutral-800">
                  <div className="flex flex-wrap items-center gap-2">
                    {metrics.remaining > 0 && (
                      <button
                        type="button"
                        onClick={() => onOpenUnifiedAdd('loan_repay', loan.id)}
                        className="min-h-[38px] rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600"
                      >
                        {t.actions.addRepayment}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onOpenUnifiedAdd(loan.direction === 'given' ? 'loan_given' : 'loan_taken', loan.id)
                      }
                      className="min-h-[38px] rounded-xl border border-neutral-200 px-3 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
                    >
                      {isBn ? '+ আরও যোগ' : '+ Add More'}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleExpanded(loan.id)}
                      aria-expanded={isExpanded}
                      className="flex min-h-[38px] items-center gap-1 rounded-xl px-2.5 text-xs font-medium text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                    >
                      <span>
                        {t.loans.repaymentHistory} ({loan.repayments.length + (linkedTxs.length > loan.repayments.length ? linkedTxs.length - loan.repayments.length : 0)})
                      </span>
                      {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <ExportMediaButtons
                      getTargetElement={() => cardRefs.current[loan.id] ?? null}
                      filenameBase={`loan-${sanitizeFilenamePart(loan.counterparty)}-${loan.currency}`}
                      title={`${isBn ? 'লোন হিসাব' : 'Loan Statement'} · ${loan.counterparty} (${loan.currency})`}
                      isDark={isDark}
                      isBengali={isBn}
                      compact
                      onBeforeCapture={async () => {
                        if (!expandedIds.includes(loan.id)) {
                          setCaptureForceIds((prev) =>
                            prev.includes(loan.id) ? prev : [...prev, loan.id]
                          );
                          await new Promise((r) => window.setTimeout(r, 100));
                        }
                      }}
                      onAfterCapture={() => {
                        setCaptureForceIds((prev) => prev.filter((id) => id !== loan.id));
                      }}
                      onNotify={onNotify}
                    />
                    {isLoanLocked ? (
                      <button
                        type="button"
                        onClick={() => onNotify(getEditLockMessage(isBn), 'info')}
                        aria-label={isBn ? 'এডিট লক করা' : 'Locked'}
                        title={getEditLockMessage(isBn)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-amber-600 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/60"
                      >
                        <Lock className="h-4 w-4" />
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditLoan(loan)}
                          aria-label={t.actions.edit}
                          title={t.actions.edit}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-400"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteLoan(loan)}
                          aria-label={t.actions.delete}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Auto-generated Repayment & Account Ledger */}
                {isExpanded && (
                  <div className="mt-3 divide-y divide-neutral-100 border-t border-neutral-100 pt-2 dark:divide-neutral-800 dark:border-neutral-800">
                    {loan.notes && (
                      <p className="py-2 text-xs text-neutral-500 dark:text-neutral-400">
                        {loan.notes}
                      </p>
                    )}

                    {/* Initial / added loan principal entries */}
                    {linkedTxs
                      .filter((tx) => tx.refAction === 'loan_given' || tx.refAction === 'loan_taken')
                      .sort((a, b) => b.date.localeCompare(a.date))
                      .map((tx) => {
                        const accLabel = accountNameById.get(tx.accountId) ?? 'Account';
                        const isTaken = tx.refAction === 'loan_taken';
                        return (
                          <div key={tx.id} data-export-row="true" className="flex items-start justify-between gap-3 py-3 text-sm">
                            <div className="min-w-0 flex-1">
                              <p
                                className={`text-xs font-semibold leading-snug ${
                                  isTaken
                                    ? 'text-rose-700 dark:text-rose-400'
                                    : 'text-amber-800 dark:text-amber-300'
                                }`}
                              >
                                {isTaken ? t.loans.taken : t.loans.given} ·{' '}
                                <span className="font-mono font-normal text-neutral-500 dark:text-neutral-400">
                                  {formatDisplayDate(tx.date)} · {accLabel}
                                </span>
                              </p>
                              <p className="mt-0.5 break-words text-xs leading-snug text-neutral-600 dark:text-neutral-400">
                                {tx.description}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 whitespace-nowrap font-mono text-sm font-semibold tabular-nums ${
                                isTaken
                                  ? 'rounded-lg border border-rose-200/80 bg-rose-50 px-2 py-0.5 text-rose-700 shadow-xs shadow-rose-200/70 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300 dark:shadow-rose-950/60'
                                  : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {formatMoney(tx.amount, loan.currency, currencyDisplay)}
                            </span>
                          </div>
                        );
                      })}

                    {loan.repayments.length === 0 ? (
                      <p className="py-3 text-xs text-neutral-500 dark:text-neutral-400">
                        {t.loans.noRepayments}
                      </p>
                    ) : (
                      [...loan.repayments]
                        .sort((a, b) => b.date.localeCompare(a.date))
                        .map((rep) => {
                          const accName = rep.accountId ? accountNameById.get(rep.accountId) : undefined;
                          return (
                            <div key={rep.id} data-export-row="true" className="flex items-start justify-between gap-3 py-3 text-sm">
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold leading-snug text-emerald-700 dark:text-emerald-400">
                                  {isBn ? 'পরিশোধ' : 'Repayment'} ·{' '}
                                  <span className="font-mono font-normal text-neutral-500 dark:text-neutral-400">
                                    {formatDisplayDate(rep.date)}
                                    {accName ? ` · ${accName}` : ''}
                                  </span>
                                </p>
                                <p className="mt-0.5 break-words text-xs leading-snug text-neutral-600 dark:text-neutral-300">
                                  {rep.notes || (loan.direction === 'given' ? 'Received back' : 'Paid back')}
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-2">
                                <span className="whitespace-nowrap font-mono text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                                  {formatMoney(rep.amount, loan.currency, currencyDisplay)}
                                </span>
                                {isEditLockedForRecord(rep.createdAt, rep.date, editLockEnabled) ? (
                                  <button
                                    data-export-ignore="true"
                                    type="button"
                                    onClick={() => onNotify(getEditLockMessage(isBn), 'info')}
                                    aria-label={isBn ? 'এডিট লক করা' : 'Locked'}
                                    title={getEditLockMessage(isBn)}
                                    className="flex h-8 w-8 items-center justify-center rounded-lg text-amber-600 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/60"
                                  >
                                    <Lock className="h-3.5 w-3.5" />
                                  </button>
                                ) : (
                                  <button
                                    data-export-ignore="true"
                                    type="button"
                                    onClick={() => onDeleteRepayment(loan.id, rep.id)}
                                    aria-label={t.actions.delete}
                                    className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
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

      {/* Edit Loan Modal */}
      {editingLoan && (
        <div
          data-export-ignore="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={closeEditLoan}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-loan-title"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-5 shadow-xl dark:border-neutral-800 dark:bg-[#121D18] sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2
                  id="edit-loan-title"
                  className="text-lg font-bold text-neutral-900 dark:text-neutral-50"
                >
                  {isBn ? 'লোন এডিট করুন' : 'Edit Loan'}
                </h2>
                <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                  {editingLoan.counterparty} · {formatMoney(editingLoan.amount, editingLoan.currency, currencyDisplay)} · {formatDisplayDate(editingLoan.date)}
                </p>
              </div>
              <button
                type="button"
                onClick={closeEditLoan}
                aria-label={t.actions.cancel}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitEditLoan} className="space-y-4">
              {/* Direction */}
              <div>
                <p className="mb-1.5 text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                  {isBn ? 'লোনের ধরন' : 'Loan Direction'}
                </p>
                <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800">
                  {(['given', 'taken'] as const).map((dir) => (
                    <button
                      key={dir}
                      type="button"
                      disabled={editingLoan.repayments.length > 0 && dir !== editingLoan.direction}
                      onClick={() => setEditDirection(dir)}
                      className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 ${
                        editDirection === dir
                          ? dir === 'given'
                            ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                            : 'bg-amber-600 text-white dark:bg-amber-500'
                          : 'text-neutral-600 dark:text-neutral-300'
                      }`}
                    >
                      {dir === 'given' ? t.loans.given : t.loans.taken}
                    </button>
                  ))}
                </div>
              </div>

              {/* Counterparty */}
              <div>
                <label
                  htmlFor="edit-loan-counterparty"
                  className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300"
                >
                  {t.loans.counterparty}
                </label>
                <input
                  id="edit-loan-counterparty"
                  type="text"
                  value={editCounterparty}
                  onChange={(e) => setEditCounterparty(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
                  required
                />
              </div>

              {/* Currency + Amount */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="edit-loan-currency"
                    className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300"
                  >
                    {t.form.currency}
                  </label>
                  <select
                    id="edit-loan-currency"
                    value={editCurrency}
                    disabled={editingLoan.repayments.length > 0}
                    onChange={(e) => {
                      const nextCurr = e.target.value as Currency;
                      setEditCurrency(nextCurr);
                      const firstAcc = accounts.find((a) => a.currency === nextCurr);
                      setEditAccountId(firstAcc?.id ?? '');
                    }}
                    className="min-h-[44px] w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm text-neutral-900 outline-none focus:border-emerald-600 disabled:opacity-60 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
                  >
                    {allCurrencies.map((curr) => (
                      <option key={curr} value={curr}>
                        {curr} — {getCurrencyName(curr, language)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="edit-loan-amount"
                    className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300"
                  >
                    {t.loans.loanAmount} ({editCurrency})
                  </label>
                  <input
                    id="edit-loan-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    inputMode="decimal"
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-neutral-200 bg-white px-3.5 font-mono text-sm font-semibold tabular-nums text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
                    required
                  />
                </div>
              </div>

              {/* Date + Due date */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="edit-loan-date"
                    className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300"
                  >
                    {t.form.date}
                  </label>
                  <input
                    id="edit-loan-date"
                    type="date"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-neutral-200 bg-white px-3 font-mono text-sm text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-loan-due"
                    className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300"
                  >
                    {t.loans.dueDate}
                  </label>
                  <input
                    id="edit-loan-due"
                    type="date"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-neutral-200 bg-white px-3 font-mono text-sm text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
                  />
                </div>
              </div>

              {/* Account */}
              {editMatchingAccounts.length > 0 && (
                <div>
                  <label
                    htmlFor="edit-loan-account"
                    className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300"
                  >
                    {isBn ? `একাউন্ট (${editCurrency})` : `Account (${editCurrency})`}
                  </label>
                  <select
                    id="edit-loan-account"
                    value={editAccountId}
                    onChange={(e) => setEditAccountId(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
                  >
                    {editMatchingAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.currency})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Notes */}
              <div>
                <label
                  htmlFor="edit-loan-notes"
                  className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300"
                >
                  {t.form.notes}
                </label>
                <textarea
                  id="edit-loan-notes"
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
                  placeholder={isBn ? 'ঐচ্ছিক নোট বা শর্ত' : 'Optional notes'}
                />
              </div>

              {(linkedTxsByLoan.get(editingLoan.id) ?? []).filter(
                (tx) => tx.refAction === 'loan_given' || tx.refAction === 'loan_taken'
              ).length > 1 && (
                <p className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  {isBn
                    ? 'এই লোনে একাধিকবার মূল টাকা যোগ করা হয়েছে। নাম ও তথ্য আপডেট হবে, তবে নির্দিষ্ট কোনো এন্ট্রির টাকা বদলাতে হলে হিস্টোরি পেজ থেকে এডিট করুন।'
                    : 'This loan has multiple principal entries. Name and details update here; to change an individual entry amount, edit it from History.'}
                </p>
              )}

              {editError && (
                <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                  {editError}
                </p>
              )}

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="submit"
                  className="min-h-[44px] flex-1 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600"
                >
                  {t.actions.update}
                </button>
                <button
                  type="button"
                  onClick={closeEditLoan}
                  className="min-h-[44px] rounded-xl border border-neutral-200 px-4 text-sm font-medium text-neutral-600 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  {t.actions.cancel}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
