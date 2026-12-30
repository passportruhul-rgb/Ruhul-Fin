import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  Account,
  Currency,
  CurrencyDisplay,
  Investment,
  Language,
  Transaction,
  UnifiedEntryMode,
} from '../types/finance';
import { Translations } from '../i18n/translations';
import {
  computeInvestmentMetrics,
  formatDisplayDate,
  formatMoney,
} from '../utils/finance';
import { ExportMediaButtons } from './ExportMediaButtons';
import { sanitizeFilenamePart } from '../utils/exportMedia';
import { getActiveCurrencies, getCurrencyName } from '../utils/currencies';
import { getEditLockMessage, isEditLockedForRecord } from '../utils/editLock';

type InvestmentFilterTab = 'all' | 'active' | 'completed' | 'loss';

interface InvestmentsViewProps {
  investments: Investment[];
  accounts: Account[];
  transactions: Transaction[];
  language: Language;
  isDark: boolean;
  currencyDisplay: CurrencyDisplay;
  t: Translations;
  onOpenUnifiedAdd: (mode: UnifiedEntryMode, refId?: string) => void;
  onUpdateInvestment: (
    updated: Omit<Investment, 'id' | 'entries' | 'createdAt' | 'updatedAt'>,
    invId: string
  ) => void;
  onDeleteInvestment: (inv: Investment) => void;
  onDeleteEntry: (invId: string, entryId: string) => void;
  editLockEnabled?: boolean;
  onNotify: (msg: string, tone: 'success' | 'error' | 'info') => void;
}

export const InvestmentsView: React.FC<InvestmentsViewProps> = ({
  investments,
  accounts,
  transactions,
  language,
  isDark,
  currencyDisplay,
  t,
  onOpenUnifiedAdd,
  onUpdateInvestment,
  onDeleteInvestment,
  onDeleteEntry,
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
      const raw = window.localStorage.getItem('rf_expanded_investments');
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
        window.localStorage.setItem('rf_expanded_investments', JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };
  const [filterTab, setFilterTab] = useState<InvestmentFilterTab>('all');
  const [search, setSearch] = useState('');

  // Edit Investment modal state
  const [editingInv, setEditingInv] = useState<Investment | null>(null);
  const [editName, setEditName] = useState('');
  const [editOrganization, setEditOrganization] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editCurrency, setEditCurrency] = useState<Currency>('SAR');
  const [editPrincipal, setEditPrincipal] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editAccountId, setEditAccountId] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState('');

  const allCurrencies = useMemo(
    () => getActiveCurrencies({ accounts, investments }),
    [accounts, investments]
  );

  const editMatchingAccounts = useMemo(
    () => accounts.filter((a) => a.currency === editCurrency),
    [accounts, editCurrency]
  );

  useEffect(() => {
    if (!editingInv) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setEditingInv(null);
        setEditError('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [editingInv]);

  const openEditInvestment = (inv: Investment) => {
    if (isEditLockedForRecord(inv.createdAt, inv.date, editLockEnabled)) {
      onNotify(getEditLockMessage(isBn), 'info');
      return;
    }
    setEditingInv(inv);
    setEditName(inv.name);
    setEditOrganization(inv.organization);
    setEditCategory(inv.category);
    setEditCurrency(inv.currency);
    setEditPrincipal(String(inv.principalAmount));
    setEditDate(inv.date);
    setEditAccountId(inv.accountId ?? accounts.find((a) => a.currency === inv.currency)?.id ?? '');
    setEditNotes(inv.notes ?? '');
    setEditError('');
  };

  const closeEditInvestment = () => {
    setEditingInv(null);
    setEditError('');
  };

  const handleSubmitEditInvestment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingInv) return;
    const trimmedName = editName.trim();
    if (!trimmedName) {
      setEditError(isBn ? 'বিনিয়োগের নাম লিখুন।' : 'Please enter an investment name.');
      return;
    }
    const parsedAmount = Number(editPrincipal);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setEditError(t.form.requiredAmountError);
      return;
    }
    const rounded = Math.round(parsedAmount * 100) / 100;
    const metrics = computeInvestmentMetrics(editingInv);
    const recoveredOrLost = metrics.returnedPrincipal + metrics.totalLoss;
    if (rounded < recoveredOrLost - 0.001) {
      setEditError(
        isBn
          ? `ফেরত ও লস মিলিয়ে (${formatMoney(recoveredOrLost, editCurrency, currencyDisplay)}) এর চেয়ে কম মূলধন দেওয়া যাবে না।`
          : `Principal cannot be less than returned + loss (${formatMoney(recoveredOrLost, editCurrency, currencyDisplay)}).`
      );
      return;
    }
    const validAccountId =
      editMatchingAccounts.some((a) => a.id === editAccountId)
        ? editAccountId
        : editMatchingAccounts[0]?.id || undefined;

    onUpdateInvestment(
      {
        name: trimmedName,
        organization: editOrganization.trim() || editingInv.organization,
        category: editCategory.trim() || editingInv.category,
        currency: editCurrency,
        principalAmount: rounded,
        date: editDate || editingInv.date,
        accountId: validAccountId,
        notes: editNotes.trim() || undefined,
      },
      editingInv.id
    );
    closeEditInvestment();
  };

  const accountNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const acc of accounts) map.set(acc.id, acc.name);
    return map;
  }, [accounts]);

  const linkedTxsByInv = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const tx of transactions) {
      if (tx.refType === 'investment' && tx.refId) {
        const list = map.get(tx.refId) ?? [];
        list.push(tx);
        map.set(tx.refId, list);
      }
    }
    return map;
  }, [transactions]);

  const summaries = useMemo(() => {
    const out: Record<
      string,
      {
        principal: number;
        returned: number;
        receivable: number;
        profit: number;
        loss: number;
        netProfit: number;
      }
    > = {};
    for (const inv of investments) {
      if (!out[inv.currency]) {
        out[inv.currency] = {
          principal: 0,
          returned: 0,
          receivable: 0,
          profit: 0,
          loss: 0,
          netProfit: 0,
        };
      }
      const m = computeInvestmentMetrics(inv);
      out[inv.currency].principal += inv.principalAmount;
      out[inv.currency].returned += m.returnedPrincipal;
      out[inv.currency].receivable += m.remainingReceivable;
      out[inv.currency].profit += m.totalProfit;
      out[inv.currency].loss += m.totalLoss;
      out[inv.currency].netProfit += m.netProfit;
    }
    return out;
  }, [investments]);

  const summaryCurrencies = useMemo(() => {
    const invCurrs = Object.keys(summaries);
    if (invCurrs.length > 0) return getActiveCurrencies({ investments });
    return getActiveCurrencies({ accounts }).slice(0, 2);
  }, [summaries, investments, accounts]);

  const visibleInvestments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return investments.filter((inv) => {
      const m = computeInvestmentMetrics(inv);
      if (filterTab === 'active' && m.remainingReceivable <= 0.001) return false;
      if (filterTab === 'completed' && m.remainingReceivable > 0.001) return false;
      if (filterTab === 'loss' && m.totalLoss <= 0.001) return false;
      if (!q) return true;
      const originAcc = inv.accountId ? accountNameById.get(inv.accountId) ?? '' : '';
      const entryText = inv.entries
        .map(
          (e) =>
            `${e.type} ${e.notes ?? ''} ${e.amount} ${e.date} ${e.accountId ? accountNameById.get(e.accountId) ?? '' : ''}`
        )
        .join(' ');
      const haystack = `${inv.name} ${inv.organization} ${inv.category} ${inv.notes ?? ''} ${inv.currency} ${inv.date} ${inv.principalAmount} ${originAcc} ${entryText}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [investments, filterTab, search, accountNameById]);

  const filterLabels: Array<{ id: InvestmentFilterTab; label: string }> = [
    { id: 'all', label: t.transactions.all },
    { id: 'active', label: isBn ? 'চলমান' : 'Active' },
    { id: 'completed', label: isBn ? 'সম্পন্ন' : 'Settled' },
    { id: 'loss', label: isBn ? 'লস' : 'With Loss' },
  ];

  return (
    <div ref={pageRef} className="animate-rf-in min-w-0 space-y-5 overflow-x-clip pb-8">
      {/* Header matching LoansView */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
            {t.investments.title}
          </h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            {isBn
              ? 'মূলধন, ফেরত, লাভ, লস ও নিট ফলাফলের অটো হিসাব ও বিস্তারিত'
              : 'Auto-synced principal, returns, profit, loss, and net P/L details'}
          </p>
        </div>

        <div data-export-ignore="true" className="flex flex-wrap items-center gap-2">
          <ExportMediaButtons
            targetRef={pageRef}
            filenameBase="ruhul-finance-investments-all"
            title={isBn ? 'সব বিনিয়োগের হিসাব' : 'All Investments Statement'}
            isDark={isDark}
            isBengali={isBn}
            onNotify={onNotify}
          />
          <button
            type="button"
            onClick={() => onOpenUnifiedAdd('inv_principal')}
            className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>{t.actions.addInvestment}</span>
          </button>
        </div>
      </div>

      {/* Concise rule strip */}
      <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200/70 bg-emerald-50/70 px-4 py-3 text-xs leading-relaxed text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <span className="min-w-0 break-words">
          {isBn
            ? 'মূলধন ফেরত ও লস প্রাপ্য মূলধন কমায়; লাভ ও লস আলাদা রেখে নিট লাভ/ক্ষতি হিসাব করা হয়।'
            : 'Principal returns and losses reduce receivable capital; profits and losses are tracked separately for Net P/L.'}
        </span>
      </div>

      {/* Separated per-currency summaries matching LoansView */}
      <div ref={summaryRef} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
            {isBn ? 'বিনিয়োগ সারসংক্ষেপ (শুধু এই অংশ সেভ/প্রিন্ট)' : 'Portfolio Summary'}
          </p>
          <ExportMediaButtons
            targetRef={summaryRef}
            filenameBase="ruhul-finance-investments-summary"
            title={isBn ? 'বিনিয়োগ সারসংক্ষেপ' : 'Investments Summary'}
            isDark={isDark}
            isBengali={isBn}
            compact
            onNotify={onNotify}
          />
        </div>
        <div
          className={`grid grid-cols-1 gap-4 ${
            summaryCurrencies.length > 1 ? 'md:grid-cols-2' : ''
          }`}
        >
          {summaryCurrencies.map((curr) => {
            const item = summaries[curr] ?? {
              principal: 0,
              returned: 0,
              receivable: 0,
              profit: 0,
              loss: 0,
              netProfit: 0,
            };
            return (
              <div
                key={curr}
                className="min-w-0 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]"
              >
                <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                  {curr} {isBn ? 'বিনিয়োগ সারসংক্ষেপ' : 'Portfolio Summary'}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                  <div className="min-w-0">
                    <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">
                      {t.investments.principal}
                    </p>
                    <p className="mt-1 break-words font-mono text-sm font-semibold leading-snug tabular-nums text-neutral-900 dark:text-neutral-100">
                      {formatMoney(item.principal, curr, currencyDisplay)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">
                      {t.investments.returned}
                    </p>
                    <p className="mt-1 break-words font-mono text-sm font-semibold leading-snug tabular-nums text-sky-700 dark:text-sky-400">
                      {formatMoney(item.returned, curr, currencyDisplay)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">
                      {t.investments.receivable}
                    </p>
                    <p className="mt-1 break-words font-mono text-sm font-semibold leading-snug tabular-nums text-neutral-800 dark:text-neutral-200">
                      {formatMoney(item.receivable, curr, currencyDisplay)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">
                      {t.investments.profit}
                    </p>
                    <p className="mt-1 break-words font-mono text-sm font-semibold leading-snug tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatMoney(item.profit, curr, currencyDisplay)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">
                      {isBn ? 'মোট লস' : 'Total Loss'}
                    </p>
                    <p className="mt-1 break-words font-mono text-sm font-semibold leading-snug tabular-nums text-rose-600 dark:text-rose-400">
                      {formatMoney(item.loss, curr, currencyDisplay)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">
                      {isBn ? 'নিট লাভ/লস' : 'Net P/L'}
                    </p>
                    <p
                      className={`mt-1 break-words font-mono text-sm font-semibold leading-snug tabular-nums ${
                        item.netProfit >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatMoney(item.netProfit, curr, currencyDisplay)}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Search + Filter tabs + quick action matching LoansView */}
      <div data-export-ignore="true" className="space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isBn
                ? 'নাম, প্রতিষ্ঠান, ধরন, নোট বা টাকা দিয়ে বিনিয়োগ খুঁজুন...'
                : 'Search investment by name, partner, category, notes, amount...'
            }
            className="min-h-[42px] w-full rounded-xl border border-neutral-200 bg-white pl-10 pr-4 text-sm text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#121D18] dark:text-neutral-100"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex max-w-full flex-wrap items-center gap-1 rounded-xl bg-neutral-200/70 p-1 dark:bg-neutral-800/80">
            {filterLabels.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={`min-h-[36px] rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  filterTab === tab.id
                    ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-700 dark:text-white'
                    : 'text-neutral-600 dark:text-neutral-300'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onOpenUnifiedAdd('inv_profit')}
            className="min-h-[36px] rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300 whitespace-nowrap"
          >
            {isBn ? '+ লাভ যোগ' : '+ Record Profit'}
          </button>
        </div>
      </div>

      {/* Investments list */}
      {visibleInvestments.length === 0 ? (
        <div className="rounded-2xl border border-neutral-200 bg-white p-10 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:bg-[#121D18] dark:text-neutral-400">
          <p>{search.trim() || filterTab !== 'all' ? t.transactions.noMatches : t.investments.noInvestments}</p>
          {!search.trim() && filterTab === 'all' && (
            <button
              data-export-ignore="true"
              type="button"
              onClick={() => onOpenUnifiedAdd('inv_principal')}
              className="mt-4 min-h-[42px] rounded-xl bg-emerald-700 px-5 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              {isBn ? 'লেনদেন ফর্ম থেকে বিনিয়োগ যোগ করুন' : 'Add Investment in Unified Form'}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {visibleInvestments.map((inv) => {
            const m = computeInvestmentMetrics(inv);
            const isExpanded = expandedIds.includes(inv.id) || captureForceIds.includes(inv.id);
            const originAcc = inv.accountId ? accountNameById.get(inv.accountId) : undefined;
            const linkedTxs = linkedTxsByInv.get(inv.id) ?? [];
            const principalTxs = linkedTxs.filter((tx) => tx.refAction === 'inv_principal');
            const totalHistoryCount = inv.entries.length + principalTxs.length;
            const isInvLocked = isEditLockedForRecord(inv.createdAt, inv.date, editLockEnabled);

            const recoveredTotal = m.returnedPrincipal + m.totalLoss;
            const recoveryPct =
              inv.principalAmount > 0
                ? Math.min(100, Math.round((m.returnedPrincipal / inv.principalAmount) * 100))
                : 0;
            const closedPct =
              inv.principalAmount > 0
                ? Math.min(100, Math.round((recoveredTotal / inv.principalAmount) * 100))
                : 0;
            const isCompleted = m.remainingReceivable <= 0.001;

            const StatusIcon = isCompleted
              ? CheckCircle2
              : m.totalLoss > 0 && m.netProfit < 0
                ? TrendingDown
                : m.netProfit > 0
                  ? TrendingUp
                  : Clock;

            const statusColor = isCompleted
              ? 'text-emerald-700 dark:text-emerald-400'
              : m.totalLoss > 0 && m.netProfit < 0
                ? 'text-rose-600 dark:text-rose-400'
                : m.netProfit > 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-neutral-600 dark:text-neutral-300';

            const statusText = isCompleted
              ? isBn
                ? 'মূলধন নিষ্পত্তি সম্পন্ন'
                : 'Settled'
              : m.totalLoss > 0 && m.netProfit < 0
                ? isBn
                  ? 'চলমান · লস আছে'
                  : 'Active · Net Loss'
                : m.netProfit > 0
                  ? isBn
                    ? 'চলমান · লাভজনক'
                    : 'Active · Profitable'
                  : isBn
                    ? 'চলমান বিনিয়োগ'
                    : 'Active';

            const barColor =
              m.totalLoss > 0 && m.returnedPrincipal === 0
                ? 'bg-rose-500 dark:bg-rose-400'
                : isCompleted
                  ? 'bg-emerald-600 dark:bg-emerald-500'
                  : 'bg-sky-600 dark:bg-sky-500';

            return (
              <div
                key={inv.id}
                ref={(el) => {
                  cardRefs.current[inv.id] = el;
                }}
                className="min-w-0 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]"
              >
                {/* Card Header matching LoansView */}
                <div data-export-keep-together="true" className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-snug text-neutral-500 dark:text-neutral-400">
                      <span className="break-words">{inv.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="break-words">{inv.organization}</span>
                      <span aria-hidden="true">·</span>
                      <span>{inv.currency}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDisplayDate(inv.date)}</span>
                      {originAcc && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="break-words font-medium text-neutral-700 dark:text-neutral-300">
                            {originAcc} →
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-2 break-words text-lg font-semibold leading-snug text-neutral-900 dark:text-neutral-50">
                      {inv.name}
                    </h3>
                    <div className={`mt-1.5 flex items-center gap-1.5 text-xs font-semibold ${statusColor}`}>
                      <StatusIcon className="h-3.5 w-3.5 shrink-0" />
                      <span className="min-w-0 break-words">{statusText}</span>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">
                      {t.investments.receivable}
                    </p>
                    <p className="mt-0.5 font-mono text-xl font-bold leading-snug tabular-nums text-neutral-900 dark:text-neutral-50">
                      {formatMoney(m.remainingReceivable, inv.currency, currencyDisplay)}
                    </p>
                  </div>
                </div>

                {/* Capital Recovery Progress Bar matching LoansView */}
                <div className="mt-5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 font-mono text-xs leading-snug tabular-nums text-neutral-500 dark:text-neutral-400">
                    <span>
                      {t.investments.returned}: {formatMoney(m.returnedPrincipal, inv.currency, currencyDisplay)} ({recoveryPct}%)
                    </span>
                    <span>
                      {t.investments.principal}: {formatMoney(inv.principalAmount, inv.currency, currencyDisplay)}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                    <div
                      className={`h-full rounded-full transition-all ${barColor}`}
                      style={{ width: `${closedPct}%` }}
                    />
                  </div>
                </div>

                {/* Separated 5-metric strip */}
                <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-neutral-100 pt-3.5 dark:border-neutral-800 sm:grid-cols-5">
                  <div className="min-w-0">
                    <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">
                      {t.investments.principal}
                    </p>
                    <p className="mt-0.5 break-words font-mono text-xs font-semibold leading-snug tabular-nums text-neutral-900 dark:text-neutral-100 sm:text-sm">
                      {formatMoney(inv.principalAmount, inv.currency, currencyDisplay)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">
                      {t.investments.returned}
                    </p>
                    <p className="mt-0.5 break-words font-mono text-xs font-semibold leading-snug tabular-nums text-sky-700 dark:text-sky-400 sm:text-sm">
                      {formatMoney(m.returnedPrincipal, inv.currency, currencyDisplay)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">
                      {t.investments.profit}
                    </p>
                    <p className="mt-0.5 break-words font-mono text-xs font-semibold leading-snug tabular-nums text-emerald-700 dark:text-emerald-400 sm:text-sm">
                      {formatMoney(m.totalProfit, inv.currency, currencyDisplay)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">
                      {isBn ? 'লস' : 'Loss'}
                    </p>
                    <p className="mt-0.5 break-words font-mono text-xs font-semibold leading-snug tabular-nums text-rose-600 dark:text-rose-400 sm:text-sm">
                      {formatMoney(m.totalLoss, inv.currency, currencyDisplay)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">
                      {isBn ? 'নিট লাভ/লস' : 'Net P/L'}
                    </p>
                    <p
                      className={`mt-0.5 break-words font-mono text-xs font-semibold leading-snug tabular-nums sm:text-sm ${
                        m.netProfit >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatMoney(m.netProfit, inv.currency, currencyDisplay)}
                    </p>
                  </div>
                </div>

                {/* Actions row matching LoansView */}
                <div
                  data-export-ignore="true"
                  className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-3 dark:border-neutral-800"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    {!isCompleted && (
                      <button
                        type="button"
                        onClick={() => onOpenUnifiedAdd('inv_return', inv.id)}
                        className="min-h-[38px] rounded-xl border border-sky-200 bg-sky-50 px-3 text-xs font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-300"
                      >
                        {t.actions.addReturn}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenUnifiedAdd('inv_profit', inv.id)}
                      className="min-h-[38px] rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600"
                    >
                      {t.actions.addProfit}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenUnifiedAdd('inv_loss', inv.id)}
                      className="min-h-[38px] rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
                    >
                      {isBn ? 'লস যোগ' : 'Record Loss'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenUnifiedAdd('inv_principal', inv.id)}
                      className="min-h-[38px] rounded-xl border border-neutral-200 px-3 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
                    >
                      {isBn ? '+ মূলধন' : '+ Capital'}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleExpanded(inv.id)}
                      aria-expanded={isExpanded}
                      className="flex min-h-[38px] items-center gap-1 rounded-xl px-2.5 text-xs font-medium text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                    >
                      <span>
                        {t.investments.history} ({totalHistoryCount})
                      </span>
                      {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <ExportMediaButtons
                      getTargetElement={() => cardRefs.current[inv.id] ?? null}
                      filenameBase={`investment-${sanitizeFilenamePart(inv.name)}-${inv.currency}`}
                      title={`${isBn ? 'বিনিয়োগ হিসাব' : 'Investment Statement'} · ${inv.name} (${inv.currency})`}
                      isDark={isDark}
                      isBengali={isBn}
                      compact
                      onBeforeCapture={async () => {
                        if (!expandedIds.includes(inv.id)) {
                          setCaptureForceIds((prev) =>
                            prev.includes(inv.id) ? prev : [...prev, inv.id]
                          );
                          await new Promise((r) => window.setTimeout(r, 100));
                        }
                      }}
                      onAfterCapture={() => {
                        setCaptureForceIds((prev) => prev.filter((id) => id !== inv.id));
                      }}
                      onNotify={onNotify}
                    />
                    {isInvLocked ? (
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
                          onClick={() => openEditInvestment(inv)}
                          aria-label={t.actions.edit}
                          title={t.actions.edit}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-400"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteInvestment(inv)}
                          aria-label={t.actions.delete}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Auto-generated History Ledger */}
                {isExpanded && (
                  <div className="mt-3 divide-y divide-neutral-100 border-t border-neutral-100 pt-2 dark:divide-neutral-800 dark:border-neutral-800">
                    {inv.notes && (
                      <p className="break-words py-2 text-xs text-neutral-500 dark:text-neutral-400">
                        {inv.notes}
                      </p>
                    )}

                    {/* Linked principal additions */}
                    {principalTxs
                      .sort((a, b) => b.date.localeCompare(a.date))
                      .map((tx) => {
                        const accName = accountNameById.get(tx.accountId) ?? 'Account';
                        return (
                          <div key={tx.id} data-export-row="true" className="flex items-start justify-between gap-3 py-3">
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold leading-snug text-neutral-800 dark:text-neutral-200">
                                {isBn ? 'মূলধন বিনিয়োগ' : 'Capital Invested'} ·{' '}
                                <span className="font-mono font-normal text-neutral-500 dark:text-neutral-400">
                                  {formatDisplayDate(tx.date)} · {accName}
                                </span>
                              </p>
                              <p className="mt-0.5 break-words text-xs leading-snug text-neutral-500 dark:text-neutral-400">
                                {tx.description}
                              </p>
                            </div>
                            <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-neutral-800 dark:text-neutral-100">
                              {formatMoney(tx.amount, inv.currency, currencyDisplay)}
                            </span>
                          </div>
                        );
                      })}

                    {inv.entries.length === 0 ? (
                      <p className="py-3 text-xs text-neutral-500 dark:text-neutral-400">
                        {t.investments.noEntries}
                      </p>
                    ) : (
                      [...inv.entries]
                        .sort((a, b) => b.date.localeCompare(a.date))
                        .map((entry) => {
                          const isProfit = entry.type === 'profit';
                          const isLoss = entry.type === 'loss';
                          const accName = entry.accountId ? accountNameById.get(entry.accountId) : undefined;
                          const label = isProfit
                            ? t.investments.profitLabel
                            : isLoss
                              ? isBn
                                ? 'বিনিয়োগ লস'
                                : 'Loss'
                              : t.investments.principalReturnLabel;
                          const color = isProfit
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : isLoss
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-sky-700 dark:text-sky-400';

                          return (
                            <div key={entry.id} data-export-row="true" className="flex items-start justify-between gap-3 py-3">
                              <div className="min-w-0 flex-1">
                                <p className={`text-xs font-semibold leading-snug ${color}`}>
                                  {label} ·{' '}
                                  <span className="font-mono font-normal text-neutral-500 dark:text-neutral-400">
                                    {formatDisplayDate(entry.date)}
                                    {accName ? ` · ${accName}` : ''}
                                  </span>
                                </p>
                                {entry.notes && (
                                  <p className="mt-0.5 break-words text-xs leading-snug text-neutral-500 dark:text-neutral-400">
                                    {entry.notes}
                                  </p>
                                )}
                              </div>
                              <div className="flex shrink-0 items-center gap-2">
                                <span className={`font-mono text-sm font-semibold tabular-nums ${color}`}>
                                  {isLoss ? '-' : ''}
                                  {formatMoney(entry.amount, inv.currency, currencyDisplay)}
                                </span>
                                {isEditLockedForRecord(entry.createdAt, entry.date, editLockEnabled) ? (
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
                                    onClick={() => onDeleteEntry(inv.id, entry.id)}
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

      {/* Edit Investment Modal (portaled to body for reliable viewport centering) */}
      {editingInv &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-export-ignore="true"
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
            onClick={closeEditInvestment}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-inv-title"
              className="max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-5 shadow-xl dark:border-neutral-800 dark:bg-[#121D18] sm:p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2
                    id="edit-inv-title"
                    className="text-lg font-bold text-neutral-900 dark:text-neutral-50"
                  >
                    {isBn ? 'বিনিয়োগ এডিট করুন' : 'Edit Investment'}
                  </h2>
                  <p className="mt-0.5 break-words text-xs text-neutral-500 dark:text-neutral-400">
                    {editingInv.name} ·{' '}
                    {formatMoney(editingInv.principalAmount, editingInv.currency, currencyDisplay)} ·{' '}
                    {formatDisplayDate(editingInv.date)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeEditInvestment}
                  aria-label={t.actions.cancel}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSubmitEditInvestment} className="space-y-4">
                <div>
                  <label
                    htmlFor="edit-inv-name"
                    className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300"
                  >
                    {isBn ? 'বিনিয়োগের নাম' : 'Investment Name'}
                  </label>
                  <input
                    id="edit-inv-name"
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="edit-inv-org"
                      className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300"
                    >
                      {isBn ? 'প্রতিষ্ঠান / পার্টনার' : 'Organization / Partner'}
                    </label>
                    <input
                      id="edit-inv-org"
                      type="text"
                      value={editOrganization}
                      onChange={(e) => setEditOrganization(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-inv-cat"
                      className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300"
                    >
                      {isBn ? 'ধরন / ক্যাটাগরি' : 'Category'}
                    </label>
                    <input
                      id="edit-inv-cat"
                      type="text"
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="edit-inv-currency"
                      className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300"
                    >
                      {t.form.currency}
                    </label>
                    <select
                      id="edit-inv-currency"
                      value={editCurrency}
                      disabled={editingInv.entries.length > 0}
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
                      htmlFor="edit-inv-principal"
                      className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300"
                    >
                      {t.investments.principal} ({editCurrency})
                    </label>
                    <input
                      id="edit-inv-principal"
                      type="number"
                      step="0.01"
                      min="0.01"
                      inputMode="decimal"
                      value={editPrincipal}
                      onChange={(e) => setEditPrincipal(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-neutral-200 bg-white px-3.5 font-mono text-sm font-semibold tabular-nums text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="edit-inv-date"
                      className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300"
                    >
                      {t.form.date}
                    </label>
                    <input
                      id="edit-inv-date"
                      type="date"
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-neutral-200 bg-white px-3 font-mono text-sm text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
                      required
                    />
                  </div>
                  {editMatchingAccounts.length > 0 && (
                    <div>
                      <label
                        htmlFor="edit-inv-account"
                        className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300"
                      >
                        {isBn ? `একাউন্ট (${editCurrency})` : `Account (${editCurrency})`}
                      </label>
                      <select
                        id="edit-inv-account"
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
                </div>

                <div>
                  <label
                    htmlFor="edit-inv-notes"
                    className="mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300"
                  >
                    {t.form.notes}
                  </label>
                  <textarea
                    id="edit-inv-notes"
                    rows={2}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
                    placeholder={isBn ? 'ঐচ্ছিক নোট বা শর্ত' : 'Optional notes'}
                  />
                </div>

                {(linkedTxsByInv.get(editingInv.id) ?? []).filter(
                  (tx) => tx.refAction === 'inv_principal'
                ).length > 1 && (
                  <p className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                    {isBn
                      ? 'এই বিনিয়োগে একাধিকবার মূলধন যোগ করা হয়েছে। নাম ও তথ্য আপডেট হবে, তবে নির্দিষ্ট কোনো এন্ট্রির টাকা বদলাতে হলে তালিকা পেজ থেকে এডিট করুন।'
                      : 'This investment has multiple principal entries. Name and details update here; to change an individual entry amount, edit it from History.'}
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
                    onClick={closeEditInvestment}
                    className="min-h-[44px] rounded-xl border border-neutral-200 px-4 text-sm font-medium text-neutral-600 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                  >
                    {t.actions.cancel}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
