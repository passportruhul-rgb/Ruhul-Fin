import React from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Pencil,
  Trash2,
} from 'lucide-react';
import {
  Account,
  Category,
  CurrencyDisplay,
  Transaction,
} from '../types/finance';
import { formatDisplayDate, formatMoney } from '../utils/finance';

interface TransactionRowProps {
  transaction: Transaction;
  accounts: Account[];
  categories: Category[];
  currencyDisplay: CurrencyDisplay;
  onEdit?: (tx: Transaction) => void;
  onDelete?: (tx: Transaction) => void;
  editLabel: string;
  deleteLabel: string;
}

export const TransactionRow: React.FC<TransactionRowProps> = ({
  transaction,
  accounts,
  categories,
  currencyDisplay,
  onEdit,
  onDelete,
  editLabel,
  deleteLabel,
}) => {
  const fromAccount = accounts.find((a) => a.id === transaction.accountId);
  const toAccount = transaction.toAccountId
    ? accounts.find((a) => a.id === transaction.toAccountId)
    : undefined;
  const category = transaction.categoryId
    ? categories.find((c) => c.id === transaction.categoryId)
    : undefined;

  const isIncome = transaction.type === 'income';
  const isTransfer = transaction.type === 'transfer';

  const iconWrap = isIncome
    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300'
    : isTransfer
      ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300'
      : 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300';

  const amountColor = isIncome
    ? 'text-emerald-700 dark:text-emerald-400'
    : isTransfer
      ? 'text-sky-700 dark:text-sky-400'
      : 'text-neutral-900 dark:text-neutral-100';

  const signPrefix = isIncome ? '+' : isTransfer ? '' : '-';

  const metaParts: string[] = [];
  if (isTransfer) {
    metaParts.push(
      `${fromAccount?.name ?? 'Account'} → ${toAccount?.name ?? 'Account'}`
    );
    metaParts.push('Transfer');
  } else {
    if (category?.name) metaParts.push(category.name);
    if (fromAccount?.name) metaParts.push(fromAccount.name);
  }
  metaParts.push(formatDisplayDate(transaction.date));

  return (
    <div className="group flex min-h-[64px] items-center justify-between gap-3 border-b border-neutral-100 py-3.5 last:border-b-0 dark:border-neutral-800/80">
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconWrap}`}
          aria-hidden="true"
        >
          {isIncome ? (
            <ArrowDownLeft className="h-4.5 w-4.5" />
          ) : isTransfer ? (
            <ArrowLeftRight className="h-4.5 w-4.5" />
          ) : (
            <ArrowUpRight className="h-4.5 w-4.5" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">
            {transaction.description || category?.name || (isTransfer ? 'Transfer' : 'Transaction')}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
            {metaParts.map((part, idx) => (
              <React.Fragment key={idx}>
                {idx > 0 && <span aria-hidden="true">·</span>}
                <span className="truncate">{part}</span>
              </React.Fragment>
            ))}
          </p>
          {transaction.notes && (
            <p className="mt-0.5 truncate text-xs text-neutral-400 dark:text-neutral-500">
              {transaction.notes}
            </p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
        <div className="text-right">
          <p className={`font-mono text-sm font-semibold tabular-nums whitespace-nowrap ${amountColor}`}>
            {signPrefix}
            {formatMoney(transaction.amount, transaction.currency, currencyDisplay)}
          </p>
          <p className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500">
            {isIncome ? 'Income' : isTransfer ? 'Internal' : 'Expense'}
          </p>
        </div>

        {(onEdit || onDelete) && (
          <div className="flex items-center">
            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(transaction)}
                title={editLabel}
                aria-label={editLabel}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-emerald-700 dark:text-neutral-500 dark:hover:bg-neutral-800 dark:hover:text-emerald-400"
              >
                <Pencil className="h-4 w-4" />
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={() => onDelete(transaction)}
                title={deleteLabel}
                aria-label={deleteLabel}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:text-neutral-500 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
