import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Filter, Search, X } from 'lucide-react';
import { Category, Language, Transaction } from '../types/finance';
import {
  isRemittanceCategoryName,
  isRemittanceTx,
  isVatFeeTx,
} from '../utils/finance';

export const SPECIAL_CAT_REMITTANCE = '__remittance__';
export const SPECIAL_CAT_VAT_FEE = '__vat_fee__';
export const SPECIAL_CAT_UNCATEGORIZED = 'uncategorized';

export function getTransactionCategoryKey(
  tx: Transaction,
  categoryMap: Map<string, string>
): string {
  if (isRemittanceTx(tx, categoryMap)) return SPECIAL_CAT_REMITTANCE;
  if (tx.categoryId) return tx.categoryId;
  if (isVatFeeTx(tx, categoryMap)) return SPECIAL_CAT_VAT_FEE;
  return SPECIAL_CAT_UNCATEGORIZED;
}

export function txMatchesSelectedCategories(
  tx: Transaction,
  selectedIds: string[],
  categoryMap: Map<string, string>
): boolean {
  if (selectedIds.length === 0) return true;
  if (tx.type === 'transfer') return false;
  const key = getTransactionCategoryKey(tx, categoryMap);
  if (selectedIds.includes(key)) return true;
  // Also match raw categoryId if a user specifically picked a legacy/remittance categoryId
  if (tx.categoryId && selectedIds.includes(tx.categoryId)) return true;
  return false;
}

export function getCategoryDisplayName(
  key: string,
  categories: Category[],
  language: Language
): string {
  if (key === SPECIAL_CAT_REMITTANCE) {
    return language === 'bn' ? 'রেমিট্যান্স' : 'Remittance';
  }
  if (key === SPECIAL_CAT_VAT_FEE) {
    return language === 'bn' ? 'ভ্যাট / ট্যাক্স ও ফি' : 'VAT / Transfer Fee';
  }
  if (key === SPECIAL_CAT_UNCATEGORIZED) {
    return language === 'bn' ? 'অন্যান্য' : 'Other';
  }
  return (
    categories.find((c) => c.id === key)?.name ??
    (language === 'bn' ? 'অন্যান্য' : 'Other')
  );
}

interface CategoryMultiPickerProps {
  categories: Category[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  language: Language;
  typeHint?: 'all' | 'income' | 'expense' | 'transfer';
  includeSpecial?: boolean;
  includeUncategorized?: boolean;
}

export const CategoryMultiPicker: React.FC<CategoryMultiPickerProps> = ({
  categories,
  selectedIds,
  onChange,
  language,
  typeHint = 'all',
  includeSpecial = true,
  includeUncategorized = true,
}) => {
  const isBn = language === 'bn';
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const expenseCats = useMemo(
    () =>
      categories.filter(
        (c) => c.type === 'expense' && !isRemittanceCategoryName(c.name)
      ),
    [categories]
  );

  const incomeCats = useMemo(
    () =>
      categories.filter(
        (c) => c.type === 'income' && !isRemittanceCategoryName(c.name)
      ),
    [categories]
  );

  const specialItems = useMemo(() => {
    if (!includeSpecial) return [];
    const list: Array<{ id: string; label: string; badge: string }> = [
      {
        id: SPECIAL_CAT_REMITTANCE,
        label: isBn ? 'রেমিট্যান্স' : 'Remittance',
        badge: isBn ? 'আয় / ব্যয়' : 'In / Out',
      },
      {
        id: SPECIAL_CAT_VAT_FEE,
        label: isBn ? 'ভ্যাট / ট্যাক্স ও ফি' : 'VAT / Transfer Fee',
        badge: isBn ? 'ব্যয়' : 'Expense',
      },
    ];
    if (includeUncategorized) {
      list.push({
        id: SPECIAL_CAT_UNCATEGORIZED,
        label: isBn ? 'অন্যান্য (ক্যাটাগরিবিহীন)' : 'Other (Uncategorized)',
        badge: isBn ? 'বিশেষ' : 'Misc',
      });
    }
    return list;
  }, [includeSpecial, includeUncategorized, isBn]);

  const q = query.trim().toLowerCase();
  const filteredExpense = useMemo(
    () =>
      q
        ? expenseCats.filter((c) => c.name.toLowerCase().includes(q))
        : expenseCats,
    [expenseCats, q]
  );
  const filteredIncome = useMemo(
    () =>
      q
        ? incomeCats.filter((c) => c.name.toLowerCase().includes(q))
        : incomeCats,
    [incomeCats, q]
  );
  const filteredSpecial = useMemo(
    () =>
      q
        ? specialItems.filter((item) => item.label.toLowerCase().includes(q))
        : specialItems,
    [specialItems, q]
  );

  const toggleId = (id: string) => {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((item) => item !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const buttonLabel =
    selectedIds.length === 0
      ? isBn
        ? 'ক্যাটাগরি'
        : 'Category'
      : selectedIds.length === 1
        ? getCategoryDisplayName(selectedIds[0], categories, language)
        : isBn
          ? `ক্যাটাগরি (${selectedIds.length})`
          : `Categories (${selectedIds.length})`;

  const renderSection = (
    title: string,
    items: Array<{ id: string; label: string; badge?: string }>,
    tone: 'expense' | 'income' | 'special'
  ) => {
    if (items.length === 0) return null;
    const headingClass =
      tone === 'expense'
        ? 'text-rose-700 dark:text-rose-400'
        : tone === 'income'
          ? 'text-emerald-700 dark:text-emerald-400'
          : 'text-sky-700 dark:text-sky-400';
    return (
      <div className="space-y-1.5">
        <p className={`px-1 text-[11px] font-bold uppercase tracking-wide ${headingClass}`}>
          {title}
        </p>
        <div className="space-y-1">
          {items.map((item) => {
            const active = selectedIds.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleId(item.id)}
                className={`flex min-h-[42px] w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors ${
                  active
                    ? tone === 'income'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-100'
                      : tone === 'expense'
                        ? 'border-rose-500 bg-rose-50 text-rose-900 dark:border-rose-500/80 dark:bg-rose-950/40 dark:text-rose-100'
                        : 'border-sky-500 bg-sky-50 text-sky-900 dark:border-sky-500/80 dark:bg-sky-950/40 dark:text-sky-100'
                    : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-[#0D1612] dark:text-neutral-200 dark:hover:bg-neutral-800/80'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                      active
                        ? 'border-emerald-700 bg-emerald-700 text-white dark:border-emerald-500 dark:bg-emerald-500'
                        : 'border-neutral-300 bg-white dark:border-neutral-600 dark:bg-neutral-900'
                    }`}
                  >
                    {active && <Check className="h-3 w-3" />}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge && (
                  <span className="shrink-0 text-[10px] font-medium text-neutral-400">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const expenseSection = renderSection(
    isBn ? 'ব্যয়ের ক্যাটাগরি' : 'Expense Categories',
    filteredExpense.map((c) => ({ id: c.id, label: c.name })),
    'expense'
  );
  const incomeSection = renderSection(
    isBn ? 'আয়ের ক্যাটাগরি' : 'Income Categories',
    filteredIncome.map((c) => ({ id: c.id, label: c.name })),
    'income'
  );
  const specialSection = renderSection(
    isBn ? 'বিশেষ ধরন' : 'Special Groups',
    filteredSpecial,
    'special'
  );

  const hasAnyMatches =
    filteredExpense.length > 0 ||
    filteredIncome.length > 0 ||
    filteredSpecial.length > 0;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setQuery('');
          setOpen(true);
        }}
        className={`flex min-h-[40px] max-w-[190px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
          selectedIds.length > 0
            ? 'border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800 dark:border-emerald-600 dark:bg-emerald-600'
            : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-200 dark:hover:bg-neutral-800'
        }`}
      >
        <Filter className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{buttonLabel}</span>
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-export-ignore="true"
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4"
            onClick={() => setOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="category-picker-title"
              className="flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-xl dark:border-neutral-800 dark:bg-[#121D18]"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3 border-b border-neutral-100 px-5 py-4 dark:border-neutral-800">
                <div className="min-w-0">
                  <h2
                    id="category-picker-title"
                    className="text-base font-bold text-neutral-900 dark:text-neutral-50"
                  >
                    {isBn ? 'ক্যাটাগরি বাছাই করুন' : 'Select Categories'}
                  </h2>
                  <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                    {isBn
                      ? 'একটা, দুইটা বা একাধিক ক্যাটাগরি বেছে নিন'
                      : 'Choose one, two, or multiple categories to filter'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Search */}
              <div className="border-b border-neutral-100 px-5 py-3 dark:border-neutral-800">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={
                      isBn ? 'ক্যাটাগরি খুঁজুন...' : 'Search category...'
                    }
                    className="min-h-[38px] w-full rounded-xl border border-neutral-200 bg-neutral-50 pl-9 pr-3 text-xs text-neutral-900 outline-none focus:border-emerald-600 focus:bg-white dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
                  />
                </div>
              </div>

              {/* Options */}
              <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
                {!hasAnyMatches ? (
                  <p className="py-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                    {isBn ? 'কোনো ক্যাটাগরি পাওয়া যায়নি।' : 'No matching categories.'}
                  </p>
                ) : typeHint === 'income' ? (
                  <>
                    {incomeSection}
                    {specialSection}
                    {expenseSection}
                  </>
                ) : (
                  <>
                    {expenseSection}
                    {incomeSection}
                    {specialSection}
                  </>
                )}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between gap-2 border-t border-neutral-100 px-5 py-3.5 dark:border-neutral-800">
                <button
                  type="button"
                  disabled={selectedIds.length === 0}
                  onClick={() => onChange([])}
                  className="min-h-[38px] rounded-xl px-3 text-xs font-semibold text-neutral-600 hover:bg-neutral-100 disabled:opacity-40 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  {isBn ? 'সব মুছুন' : 'Clear all'}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="min-h-[38px] rounded-xl bg-emerald-700 px-5 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600"
                >
                  {selectedIds.length > 0
                    ? isBn
                      ? `দেখুন (${selectedIds.length} টি)`
                      : `Apply (${selectedIds.length})`
                    : isBn
                      ? 'বন্ধ করুন'
                      : 'Done'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

interface SelectedCategoryChipsProps {
  categories: Category[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  language: Language;
}

export const SelectedCategoryChips: React.FC<SelectedCategoryChipsProps> = ({
  categories,
  selectedIds,
  onChange,
  language,
}) => {
  if (selectedIds.length === 0) return null;
  const isBn = language === 'bn';
  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-1">
      {selectedIds.map((id) => {
        const cat = categories.find((c) => c.id === id);
        const label = getCategoryDisplayName(id, categories, language);
        const chipTone =
          cat?.type === 'income'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
            : cat?.type === 'expense'
              ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
              : 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200';
        return (
          <button
            key={id}
            type="button"
            onClick={() => onChange(selectedIds.filter((item) => item !== id))}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-opacity hover:opacity-80 ${chipTone}`}
            title={isBn ? 'ফিল্টার থেকে সরান' : 'Remove filter'}
          >
            <span>{label}</span>
            <X className="h-3 w-3" />
          </button>
        );
      })}
      {selectedIds.length > 1 && (
        <button
          type="button"
          onClick={() => onChange([])}
          className="px-2 py-1 text-[11px] font-semibold text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
        >
          {isBn ? 'সব সরান' : 'Clear all'}
        </button>
      )}
    </div>
  );
};
