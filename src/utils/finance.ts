import {
  Account,
  Category,
  Currency,
  CurrencyDisplay,
  CurrencySummary,
  Investment,
  Loan,
  LoanStatus,
  Transaction,
} from '../types/finance';

import { getCurrencyInfo } from './currencies';

export function formatMoney(
  amount: number,
  currency: Currency,
  display: CurrencyDisplay = 'code'
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const info = getCurrencyInfo(currency);
  const hasFraction = Math.abs(abs % 1) > 0.0001;
  const maxFrac = info.maxDecimals;
  const minFrac = hasFraction ? Math.min(2, maxFrac) : 0;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: minFrac,
    maximumFractionDigits: maxFrac,
  }).format(abs);

  const sign = safe < 0 ? '-' : '';
  if (display === 'symbol') {
    return info.symbolPosition === 'prefix'
      ? `${sign}${info.symbol}${formatted}`
      : `${sign}${formatted} ${info.symbol}`;
  }
  return `${sign}${formatted} ${info.code}`;
}

export function formatCompactMoney(amount: number, currency: Currency): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  let numStr = String(Math.round(abs));
  if (abs >= 1_000_000) numStr = `${(abs / 1_000_000).toFixed(1)}M`;
  else if (abs >= 1_000) numStr = `${(abs / 1_000).toFixed(1)}k`;
  const sign = safe < 0 ? '-' : '';
  return `${sign}${numStr} ${currency}`;
}

export function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getCurrentMonthKey(): string {
  return getTodayIso().slice(0, 7);
}

export function formatDisplayDate(isoDate: string): string {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const date = new Date(y, m - 1, 1);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
  });
}

export function isTxCountedAsIncome(tx: Transaction): boolean {
  if (tx.type !== 'income') return false;
  if (!tx.refAction) return true;
  return tx.refAction === 'inv_profit';
}

export function isTxCountedAsExpense(tx: Transaction): boolean {
  if (tx.type !== 'expense') return false;
  if (!tx.refAction) return true;
  return tx.refAction === 'inv_loss';
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round((value + Number.EPSILON) * 1_000_000) / 1_000_000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function computeAccountBalance(account: Account, transactions: Transaction[]): number {
  let balance = Number.isFinite(account.openingBalance) ? account.openingBalance : 0;
  for (const tx of transactions) {
    if (tx.currency !== account.currency || tx.noAccountImpact) continue;
    const amount = Number.isFinite(tx.amount) ? tx.amount : 0;
    if (amount === 0) continue;
    if (tx.type === 'income' && tx.accountId === account.id) {
      balance += amount;
    } else if (tx.type === 'expense' && tx.accountId === account.id) {
      balance -= amount;
    } else if (tx.type === 'transfer') {
      if (tx.toAccountId && tx.accountId === tx.toAccountId) continue;
      if (tx.accountId === account.id) balance -= amount;
      if (tx.toAccountId === account.id) balance += amount;
    }
  }
  return roundMoney(balance);
}

export function computeAllAccountBalances(
  accounts: Account[],
  transactions: Transaction[]
): Record<string, number> {
  const balances: Record<string, number> = {};
  const accountCurrencyById = new Map<string, Currency>();
  for (const acc of accounts) {
    balances[acc.id] = Number.isFinite(acc.openingBalance) ? acc.openingBalance : 0;
    accountCurrencyById.set(acc.id, acc.currency);
  }
  for (const tx of transactions) {
    if (tx.noAccountImpact) continue;
    const amount = Number.isFinite(tx.amount) ? tx.amount : 0;
    if (amount === 0) continue;
    const fromCurr = accountCurrencyById.get(tx.accountId);
    if (tx.type === 'income') {
      if (fromCurr === tx.currency) balances[tx.accountId] += amount;
    } else if (tx.type === 'expense') {
      if (fromCurr === tx.currency) balances[tx.accountId] -= amount;
    } else if (tx.type === 'transfer') {
      if (tx.toAccountId && tx.accountId === tx.toAccountId) continue;
      if (fromCurr === tx.currency) balances[tx.accountId] -= amount;
      if (tx.toAccountId && accountCurrencyById.get(tx.toAccountId) === tx.currency) {
        balances[tx.toAccountId] += amount;
      }
    }
  }
  for (const id of Object.keys(balances)) {
    balances[id] = roundMoney(balances[id]);
  }
  return balances;
}

/**
 * Strictly computes independent summaries for each currency.
 * Never combines different currencies.
 */
export function computeCurrencySummary(
  currency: Currency,
  accounts: Account[],
  transactions: Transaction[],
  periodPrefix?: string // e.g. '2026-12' for month, '2026' for year, or omit for all-time
): CurrencySummary {
  const balances = computeAllAccountBalances(accounts, transactions);
  const balance = roundMoney(
    accounts
      .filter((a) => a.currency === currency)
      .reduce((sum, a) => sum + (balances[a.id] ?? 0), 0)
  );

  let income = 0;
  let expenses = 0;
  for (const tx of transactions) {
    if (tx.currency !== currency) continue;
    if (periodPrefix && !tx.date.startsWith(periodPrefix)) continue;
    const amount = Number.isFinite(tx.amount) ? tx.amount : 0;
    if (isTxCountedAsIncome(tx)) income += amount;
    else if (isTxCountedAsExpense(tx)) expenses += amount;
    // Transfers, loan principals/repayments, and investment principals/returns are excluded from income/expense.
  }

  const safeIncome = roundMoney(income);
  const safeExpenses = roundMoney(expenses);
  return {
    currency,
    balance,
    income: safeIncome,
    expenses: safeExpenses,
    savings: roundMoney(safeIncome - safeExpenses),
  };
}

export interface CurrencyBreakdown {
  currency: Currency;
  balance: number;
  income: number;
  expense: number; // regular expense + inv_loss (excludes loan repay, inv principal, transfers)
  localExpense: number; // expense excluding remittance
  remittance: number; // remittance expenses sent out
  loanRepaid: number; // loan_repay_paid
  invested: number; // inv_principal
}

const REMITTANCE_KEYWORD_RE = /remit|রেমিট|hundi|হুন্ডি|দেশে পাঠ|bd send|sent to bd|send home/i;
const REMITTANCE_CATEGORY_RE = /remit|রেমিট|hundi|হুন্ডি/i;
const VAT_FEE_TX_RE = /vat|tax|transfer\s*fee|bank\s*fee|ভ্যাট|ট্যাক্স|ট্রান্সফার\s*ফি/i;

export function isRemittanceCategoryName(name: string): boolean {
  return REMITTANCE_CATEGORY_RE.test(name);
}

export function isRemittanceTx(tx: Transaction, categoryMap: Map<string, string>): boolean {
  if (tx.linkedPairTxId) return true;
  const catName = tx.categoryId ? categoryMap.get(tx.categoryId) ?? '' : '';
  return REMITTANCE_KEYWORD_RE.test(`${catName} ${tx.description} ${tx.notes ?? ''}`);
}

export function isVatFeeTx(tx: Transaction, categoryMap: Map<string, string>): boolean {
  if (tx.type !== 'expense' || tx.linkedPairTxId) return false;
  const catName = tx.categoryId ? categoryMap.get(tx.categoryId) ?? '' : '';
  return VAT_FEE_TX_RE.test(`${catName} ${tx.description}`);
}

export function computeCurrencyBreakdown(
  currency: Currency,
  accounts: Account[],
  categories: Category[],
  transactions: Transaction[],
  periodPrefix?: string,
  precomputedBalances?: Record<string, number>,
  categoryMap?: Map<string, string>
): CurrencyBreakdown {
  const balances = precomputedBalances ?? computeAllAccountBalances(accounts, transactions);
  const catMap = categoryMap ?? new Map(categories.map((c) => [c.id, c.name]));

  const balance = roundMoney(
    accounts
      .filter((a) => a.currency === currency)
      .reduce((sum, a) => sum + (balances[a.id] ?? 0), 0)
  );

  let income = 0;
  let expense = 0;
  let localExpense = 0;
  let remittance = 0;
  let loanRepaid = 0;
  let invested = 0;

  for (const tx of transactions) {
    if (tx.currency !== currency) continue;
    if (tx.type === 'transfer') continue; // Same-currency transfers never count in overview/reports
    if (periodPrefix && !tx.date.startsWith(periodPrefix)) continue;
    const amount = Number.isFinite(tx.amount) ? tx.amount : 0;

    if (isTxCountedAsIncome(tx)) {
      income += amount;
    } else if (tx.refAction === 'loan_repay_paid') {
      loanRepaid += amount;
    } else if (tx.refAction === 'inv_principal') {
      invested += amount;
    } else if (isTxCountedAsExpense(tx)) {
      expense += amount;
      if (isRemittanceTx(tx, catMap)) {
        remittance += amount;
      } else {
        localExpense += amount;
      }
    }
  }

  return {
    currency,
    balance,
    income: roundMoney(income),
    expense: roundMoney(expense),
    localExpense: roundMoney(localExpense),
    remittance: roundMoney(remittance),
    loanRepaid: roundMoney(loanRepaid),
    invested: roundMoney(invested),
  };
}

export function computeLoanMetrics(loan: Loan): {
  paid: number;
  remaining: number;
  status: LoanStatus;
  progressPct: number;
} {
  const paid = loan.repayments.reduce((sum, r) => sum + r.amount, 0);
  const remaining = Math.max(0, loan.amount - paid);
  const progressPct = loan.amount > 0 ? Math.min(100, Math.round((paid / loan.amount) * 100)) : 0;

  let status: LoanStatus = 'active';
  if (remaining <= 0.0001) {
    status = 'paid';
  } else if (loan.dueDate && loan.dueDate < getTodayIso()) {
    status = 'overdue';
  } else if (paid > 0) {
    status = 'partial';
  }
  return { paid, remaining, status, progressPct };
}

export function computeInvestmentMetrics(investment: Investment): {
  returnedPrincipal: number;
  remainingReceivable: number;
  totalProfit: number;
  totalLoss: number;
  netProfit: number;
  returnPct: number;
} {
  let returnedPrincipal = 0;
  let totalProfit = 0;
  let totalLoss = 0;
  for (const entry of investment.entries) {
    if (entry.type === 'principal_return') {
      returnedPrincipal += entry.amount;
    } else if (entry.type === 'profit') {
      totalProfit += entry.amount;
    } else if (entry.type === 'loss') {
      totalLoss += entry.amount;
    }
  }
  const remainingReceivable = Math.max(0, investment.principalAmount - returnedPrincipal - totalLoss);
  const netProfit = totalProfit - totalLoss;
  const returnPct =
    investment.principalAmount > 0
      ? Math.min(100, Math.round(((returnedPrincipal + totalLoss) / investment.principalAmount) * 100))
      : 0;

  return { returnedPrincipal, remainingReceivable, totalProfit, totalLoss, netProfit, returnPct };
}

export function getLastNMonthKeys(count: number, endMonthKey?: string): string[] {
  const base = endMonthKey ? endMonthKey.split('-').map(Number) : [new Date().getFullYear(), new Date().getMonth() + 1];
  const year = base[0];
  const month = base[1] - 1;
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(year, month - i, 1);
    keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return keys;
}

export function exportTransactionsCsv(
  transactions: Transaction[],
  accounts: Account[],
  categories: Category[]
): string {
  const accountMap = new Map(accounts.map((a) => [a.id, a.name]));
  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  const escapeCsv = (val: string) => {
    if (/[",\n]/.test(val)) return `"${val.replace(/"/g, '""')}"`;
    return val;
  };

  const header = ['Date', 'Type', 'Currency', 'Account', 'To Account', 'Category', 'Amount', 'Description', 'Notes'];
  const rows = transactions.map((tx) => [
    tx.date,
    tx.type,
    tx.currency,
    accountMap.get(tx.accountId) ?? '',
    tx.toAccountId ? accountMap.get(tx.toAccountId) ?? '' : '',
    tx.categoryId ? catMap.get(tx.categoryId) ?? '' : '',
    String(tx.amount),
    tx.description,
    tx.notes ?? '',
  ]);

  return [header, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n');
}

export function getDownloadTimestamp(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

export function getExportDateTimeStamp(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = pad(date.getDate());
  const month = pad(date.getMonth() + 1);
  const year = date.getFullYear();
  const hours24 = date.getHours();
  const ampm = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = pad(hours24 % 12 || 12);
  const minutes = pad(date.getMinutes());
  const seconds = pad(date.getSeconds());
  return `${day}-${month}-${year}_${hours12}-${minutes}-${seconds}-${ampm}`;
}

export function downloadTextFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
