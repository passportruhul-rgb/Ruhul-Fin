import React from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  HandCoins,
  Lock,
  Pencil,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Account,
  Category,
  CurrencyDisplay,
  Transaction,
  TransactionRefAction,
} from '../types/finance';
import { formatDisplayDate, formatMoney } from '../utils/finance';
import { isEditLockedForRecord } from '../utils/editLock';

interface TransactionRowProps {
  transaction: Transaction;
  accounts: Account[];
  categories: Category[];
  currencyDisplay: CurrencyDisplay;
  onEdit?: (tx: Transaction) => void;
  onDelete?: (tx: Transaction) => void;
  editLockEnabled?: boolean;
  editLabel: string;
  deleteLabel: string;
}

const REF_BADGE_LABELS: Record<TransactionRefAction, string> = {
  loan_given: 'Loan Given',
  loan_taken: 'Loan Taken',
  loan_repay_received: 'Loan Repaid In',
  loan_repay_paid: 'Loan Paid Out',
  inv_principal: 'Investment',
  inv_return: 'Principal Return',
  inv_profit: 'Invest Profit',
  inv_loss: 'Invest Loss',
};

export const TransactionRow: React.FC<TransactionRowProps> = React.memo(({
  transaction,
  accounts,
  categories,
  currencyDisplay,
  onEdit,
  onDelete,
  editLockEnabled = false,
  editLabel,
  deleteLabel,
}) => {
  const isLocked = isEditLockedForRecord(
    transaction.createdAt,
    transaction.date,
    editLockEnabled
  );
  const fromAccount = accounts.find((a) => a.id === transaction.accountId);
  const toAccount = transaction.toAccountId
    ? accounts.find((a) => a.id === transaction.toAccountId)
    : undefined;
  const category = transaction.categoryId
    ? categories.find((c) => c.id === transaction.categoryId)
    : undefined;

  const isIncome = transaction.type === 'income';
  const isTransfer = transaction.type === 'transfer';
  const refAction = transaction.refAction;
  const isLoanRef = transaction.refType === 'loan';
  const isInvProfit = refAction === 'inv_profit';
  const isInvLoss = refAction === 'inv_loss';
  const isInvReturn = refAction === 'inv_return';
  const isInvPrincipal = refAction === 'inv_principal';

  let iconWrap = isIncome
    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300'
    : isTransfer
      ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300'
      : 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300';

  if (isLoanRef) {
    iconWrap = 'bg-amber-50 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300';
  } else if (isInvLoss) {
    iconWrap = 'bg-rose-50 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300';
  } else if (isInvProfit) {
    iconWrap = 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300';
  } else if (isInvReturn || isInvPrincipal) {
    iconWrap = 'bg-sky-50 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300';
  }

  let amountColor = isIncome
    ? 'text-emerald-700 dark:text-emerald-400'
    : isTransfer
      ? 'text-sky-700 dark:text-sky-400'
      : 'text-neutral-900 dark:text-neutral-100';

  if (isInvLoss) {
    amountColor = 'text-rose-600 dark:text-rose-400';
  } else if (isLoanRef && !isIncome) {
    amountColor = 'text-amber-700 dark:text-amber-400';
  }

  const signPrefix = transaction.noAccountImpact
    ? ''
    : isIncome
      ? '+'
      : isTransfer
        ? ''
        : '-';

  const metaParts: string[] = [];
  if (isTransfer) {
    metaParts.push(`${fromAccount?.name ?? 'Account'} → ${toAccount?.name ?? 'Account'}`);
    metaParts.push('Transfer');
  } else if (refAction) {
    const label = REF_BADGE_LABELS[refAction];
    if (isIncome) {
      metaParts.push(`${transaction.refName || label} → ${fromAccount?.name ?? 'Account'}`);
    } else if (transaction.noAccountImpact) {
      metaParts.push(`${transaction.refName || label} (Balance Only)`);
    } else {
      metaParts.push(`${fromAccount?.name ?? 'Account'} → ${transaction.refName || label}`);
    }
    metaParts.push(label);
  } else {
    if (category?.name) metaParts.push(category.name);
    if (fromAccount?.name) metaParts.push(fromAccount.name);
  }
  metaParts.push(formatDisplayDate(transaction.date));

  const typeLabel = refAction
    ? REF_BADGE_LABELS[refAction]
    : isIncome
      ? 'Income'
      : isTransfer
        ? 'Internal'
        : 'Expense';

  return (
    <div
      data-export-row="true"
      className="group flex min-h-[64px] items-start justify-between gap-3 border-b border-neutral-100 py-3.5 last:border-b-0 sm:items-center dark:border-neutral-800/80"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center sm:gap-3.5">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconWrap}`}
          aria-hidden="true"
        >
          {isLoanRef ? (
            <HandCoins className="h-4.5 w-4.5" />
          ) : isInvLoss ? (
            <TrendingDown className="h-4.5 w-4.5" />
          ) : isInvProfit || isInvPrincipal || isInvReturn ? (
            <TrendingUp className="h-4.5 w-4.5" />
          ) : isIncome ? (
            <ArrowDownLeft className="h-4.5 w-4.5" />
          ) : isTransfer ? (
            <ArrowLeftRight className="h-4.5 w-4.5" />
          ) : (
            <ArrowUpRight className="h-4.5 w-4.5" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-medium leading-snug text-neutral-900 dark:text-neutral-100">
            {transaction.description || category?.name || (isTransfer ? 'Transfer' : 'Transaction')}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs leading-snug text-neutral-500 dark:text-neutral-400">
            {metaParts.map((part, idx) => (
              <React.Fragment key={idx}>
                {idx > 0 && <span aria-hidden="true">·</span>}
                <span className="break-words">{part}</span>
              </React.Fragment>
            ))}
          </p>
          {transaction.notes && (
            <p className="mt-0.5 break-words text-xs leading-snug text-neutral-400 dark:text-neutral-500">
              {transaction.notes}
            </p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 pl-1 sm:gap-2.5 sm:pl-2">
        <div className="text-right">
          <p className={`whitespace-nowrap font-mono text-sm font-semibold leading-snug tabular-nums ${amountColor}`}>
            {signPrefix}
            {formatMoney(transaction.amount, transaction.currency, currencyDisplay)}
          </p>
          {typeof transaction.exchangeRate === 'number' && transaction.exchangeRate > 0 && (
            <p className="mt-0.5 whitespace-nowrap font-mono text-[10px] font-medium leading-snug tabular-nums text-emerald-700/90 dark:text-emerald-400/90">
              {transaction.type === 'income'
                ? `@ ${Number(transaction.exchangeRate.toFixed(4))}${
                    transaction.counterpartAmount && transaction.counterpartCurrency
                      ? ` · ${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(transaction.counterpartAmount)} ${transaction.counterpartCurrency}`
                      : ''
                  }`
                : `${
                    transaction.counterpartAmount && transaction.counterpartCurrency
                      ? `→ ${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(transaction.counterpartAmount)} ${transaction.counterpartCurrency} · `
                      : ''
                  }@ ${Number(transaction.exchangeRate.toFixed(4))}`}
            </p>
          )}
          <p className="mt-0.5 whitespace-nowrap text-[11px] font-medium leading-snug text-neutral-400 dark:text-neutral-500">
            {typeLabel}
          </p>
        </div>

        {(onEdit || onDelete) && (
          <div data-export-ignore="true" className="flex items-center">
            {isLocked ? (
              <button
                type="button"
                onClick={() => (onEdit ? onEdit(transaction) : onDelete?.(transaction))}
                title="Locked (2+ days)"
                aria-label="Locked"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-amber-600/85 transition-colors hover:bg-amber-50 dark:text-amber-400/85 dark:hover:bg-amber-950/40"
              >
                <Lock className="h-4 w-4" />
              </button>
            ) : (
              <>
                {onEdit && !transaction.refAction && (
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
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
});
