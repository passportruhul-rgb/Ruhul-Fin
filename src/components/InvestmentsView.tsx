import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Info,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  Account,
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
import { getActiveCurrencies } from '../utils/currencies';

interface InvestmentsViewProps {
  investments: Investment[];
  accounts: Account[];
  transactions: Transaction[];
  language: Language;
  isDark: boolean;
  currencyDisplay: CurrencyDisplay;
  t: Translations;
  onOpenUnifiedAdd: (mode: UnifiedEntryMode, refId?: string) => void;
  onDeleteInvestment: (inv: Investment) => void;
  onDeleteEntry: (invId: string, entryId: string) => void;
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
  onDeleteInvestment,
  onDeleteEntry,
  onNotify,
}) => {
  const isBn = language === 'bn';
  const pageRef = useRef<HTMLDivElement | null>(null);
  const summaryRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [expandedId, setExpandedId] = useState<string | null>(investments[0]?.id ?? null);
  const [search, setSearch] = useState('');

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
      { principal: number; returned: number; receivable: number; profit: number; loss: number; netProfit: number }
    > = {};
    for (const inv of investments) {
      if (!out[inv.currency]) {
        out[inv.currency] = { principal: 0, returned: 0, receivable: 0, profit: 0, loss: 0, netProfit: 0 };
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
    if (!q) return investments;
    return investments.filter((inv) => {
      const originAcc = inv.accountId ? accountNameById.get(inv.accountId) ?? '' : '';
      const entryText = inv.entries
        .map((e) => `${e.type} ${e.notes ?? ''} ${e.amount} ${e.date} ${e.accountId ? accountNameById.get(e.accountId) ?? '' : ''}`)
        .join(' ');
      const haystack = `${inv.name} ${inv.organization} ${inv.category} ${inv.notes ?? ''} ${inv.currency} ${inv.date} ${inv.principalAmount} ${originAcc} ${entryText}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [investments, search, accountNameById]);

  return (
    <div ref={pageRef} className="animate-rf-in space-y-5 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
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
            className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>{t.actions.addInvestment}</span>
          </button>
        </div>
      </div>

      {/* Clear rule note */}
      <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200/70 bg-emerald-50/70 px-4 py-3 text-xs leading-relaxed text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          {isBn
            ? 'মূলধন ফেরত ও লস প্রাপ্য মূলধন কমায়; লাভ ও লস আলাদা রেখে নিট লাভ/ক্ষতি হিসাব করা হয়।'
            : 'Principal returns and losses reduce receivable capital; profits and losses are tracked separately for Net P/L.'}
        </span>
      </div>

      {/* Separated SAR & BDT summaries */}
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
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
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
              className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]"
            >
              <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                {curr} {isBn ? 'বিনিয়োগ সারসংক্ষেপ' : 'Portfolio Summary'}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                <div className="min-w-0">
                  <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">{t.investments.principal}</p>
                  <p className="mt-1 break-words font-mono text-xs font-semibold leading-snug tabular-nums text-neutral-900 dark:text-neutral-100 sm:text-sm">
                    {formatMoney(item.principal, curr, currencyDisplay)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">{t.investments.returned}</p>
                  <p className="mt-1 break-words font-mono text-xs font-semibold leading-snug tabular-nums text-sky-700 dark:text-sky-400 sm:text-sm">
                    {formatMoney(item.returned, curr, currencyDisplay)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">{t.investments.receivable}</p>
                  <p className="mt-1 break-words font-mono text-xs font-semibold leading-snug tabular-nums text-neutral-800 dark:text-neutral-200 sm:text-sm">
                    {formatMoney(item.receivable, curr, currencyDisplay)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">{t.investments.profit}</p>
                  <p className="mt-1 break-words font-mono text-xs font-semibold leading-snug tabular-nums text-emerald-700 dark:text-emerald-400 sm:text-sm">
                    {formatMoney(item.profit, curr, currencyDisplay)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">
                    {isBn ? 'মোট লস' : 'Total Loss'}
                  </p>
                  <p className="mt-1 break-words font-mono text-xs font-semibold leading-snug tabular-nums text-rose-600 dark:text-rose-400 sm:text-sm">
                    {formatMoney(item.loss, curr, currencyDisplay)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">
                    {isBn ? 'নিট লাভ/লস' : 'Net P/L'}
                  </p>
                  <p
                    className={`mt-1 break-words font-mono text-xs font-semibold leading-snug tabular-nums sm:text-sm ${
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

      {/* Search bar */}
      <div data-export-ignore="true" className="relative">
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

      {/* List */}
      {visibleInvestments.length === 0 ? (
        <div className="rounded-2xl border border-neutral-200 bg-white p-10 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:bg-[#121D18] dark:text-neutral-400">
          <p>{search.trim() ? t.transactions.noMatches : t.investments.noInvestments}</p>
          {!search.trim() && (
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
        <div className="space-y-4">
          {visibleInvestments.map((inv) => {
            const m = computeInvestmentMetrics(inv);
            const isExpanded = expandedId === inv.id;
            const originAcc = inv.accountId ? accountNameById.get(inv.accountId) : undefined;
            const linkedTxs = linkedTxsByInv.get(inv.id) ?? [];

            return (
              <div
                key={inv.id}
                ref={(el) => {
                  cardRefs.current[inv.id] = el;
                }}
                className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-snug text-neutral-500 dark:text-neutral-400">
                      <span className="whitespace-nowrap">{inv.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="whitespace-nowrap">{inv.organization}</span>
                      <span aria-hidden="true">·</span>
                      <span className="whitespace-nowrap">{inv.currency}</span>
                      <span aria-hidden="true">·</span>
                      <span className="whitespace-nowrap">{formatDisplayDate(inv.date)}</span>
                      {originAcc && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="whitespace-nowrap font-medium text-neutral-700 dark:text-neutral-300">
                            {originAcc} →
                          </span>
                        </>
                      )}
                    </p>
                    <h3 className="mt-2 break-words text-lg font-semibold leading-snug text-neutral-900 dark:text-neutral-50">
                      {inv.name}
                    </h3>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="whitespace-nowrap text-xs leading-snug text-neutral-500 dark:text-neutral-400">
                      {t.investments.receivable}
                    </p>
                    <p className="mt-0.5 whitespace-nowrap font-mono text-xl font-bold leading-snug tabular-nums text-neutral-900 dark:text-neutral-50">
                      {formatMoney(m.remainingReceivable, inv.currency, currencyDisplay)}
                    </p>
                  </div>
                </div>

                {/* Separated figures including Loss & Net P/L */}
                <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-y border-neutral-100 py-3.5 dark:border-neutral-800 sm:grid-cols-5">
                  <div className="min-w-0">
                    <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">{t.investments.principal}</p>
                    <p className="mt-0.5 break-words font-mono text-xs font-semibold leading-snug tabular-nums text-neutral-900 dark:text-neutral-100 sm:text-sm">
                      {formatMoney(inv.principalAmount, inv.currency, currencyDisplay)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">{t.investments.returned}</p>
                    <p className="mt-0.5 break-words font-mono text-xs font-semibold leading-snug tabular-nums text-sky-700 dark:text-sky-400 sm:text-sm">
                      {formatMoney(m.returnedPrincipal, inv.currency, currencyDisplay)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">{t.investments.profit}</p>
                    <p className="mt-0.5 break-words font-mono text-xs font-semibold leading-snug tabular-nums text-emerald-700 dark:text-emerald-400 sm:text-sm">
                      {formatMoney(m.totalProfit, inv.currency, currencyDisplay)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">{isBn ? 'লস' : 'Loss'}</p>
                    <p className="mt-0.5 break-words font-mono text-xs font-semibold leading-snug tabular-nums text-rose-600 dark:text-rose-400 sm:text-sm">
                      {formatMoney(m.totalLoss, inv.currency, currencyDisplay)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs leading-snug text-neutral-500 dark:text-neutral-400">{isBn ? 'নিট লাভ/লস' : 'Net P/L'}</p>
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

                {/* Actions (route to unified Add form with reference pre-selected!) */}
                <div data-export-ignore="true" className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenUnifiedAdd('inv_return', inv.id)}
                      className="min-h-[36px] rounded-xl border border-sky-200 bg-sky-50 px-3 text-xs font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-300"
                    >
                      {t.actions.addReturn}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenUnifiedAdd('inv_profit', inv.id)}
                      className="min-h-[36px] rounded-xl bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600"
                    >
                      {t.actions.addProfit}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenUnifiedAdd('inv_loss', inv.id)}
                      className="min-h-[36px] rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
                    >
                      {isBn ? 'লস যোগ' : 'Record Loss'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenUnifiedAdd('inv_principal', inv.id)}
                      className="min-h-[36px] rounded-xl border border-neutral-200 px-3 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
                    >
                      {isBn ? '+ মূলধন' : '+ Capital'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : inv.id)}
                      className="flex min-h-[36px] items-center gap-1 rounded-xl px-2.5 text-xs font-medium text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                    >
                      <span>{t.investments.history} ({inv.entries.length})</span>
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
                        if (expandedId !== inv.id) {
                          setExpandedId(inv.id);
                          await new Promise((r) => window.setTimeout(r, 40));
                        }
                      }}
                      onNotify={onNotify}
                    />
                    <button
                      type="button"
                      onClick={() => onDeleteInvestment(inv)}
                      aria-label={t.actions.delete}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Auto-generated History Ledger */}
                {isExpanded && (
                  <div className="mt-3 divide-y divide-neutral-100 border-t border-neutral-100 pt-2 dark:divide-neutral-800 dark:border-neutral-800">
                    {inv.notes && (
                      <p className="py-2 text-xs text-neutral-500 dark:text-neutral-400">
                        {inv.notes}
                      </p>
                    )}

                    {/* Linked principal additions */}
                    {linkedTxs
                      .filter((tx) => tx.refAction === 'inv_principal')
                      .sort((a, b) => b.date.localeCompare(a.date))
                      .map((tx) => {
                        const accName = accountNameById.get(tx.accountId) ?? 'Account';
                        return (
                          <div key={tx.id} className="flex items-start justify-between gap-3 py-3">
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
                            <span className="shrink-0 whitespace-nowrap font-mono text-sm font-semibold tabular-nums text-neutral-800 dark:text-neutral-100">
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
                            <div key={entry.id} className="flex items-start justify-between gap-3 py-3">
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
                                <span className={`whitespace-nowrap font-mono text-sm font-semibold tabular-nums ${color}`}>
                                  {isLoss ? '-' : ''}
                                  {formatMoney(entry.amount, inv.currency, currencyDisplay)}
                                </span>
                                <button
                                  data-export-ignore="true"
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
