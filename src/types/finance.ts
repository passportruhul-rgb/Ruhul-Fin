export type Currency = 'SAR' | 'BDT';

export type AccountType = 'bank' | 'wallet' | 'cash';

export type TransactionType = 'income' | 'expense' | 'transfer';

export type Language = 'en' | 'bn';

export type ThemeMode = 'light' | 'dark';

export type CurrencyDisplay = 'code' | 'symbol';

export type NavTab =
  | 'home'
  | 'add'
  | 'transactions'
  | 'loans'
  | 'investments'
  | 'reports'
  | 'settings';

export type LoanDirection = 'given' | 'taken';

export type LoanStatus = 'active' | 'partial' | 'paid' | 'overdue';

export type InvestmentEntryType = 'principal_return' | 'profit';

export interface Account {
  id: string;
  name: string;
  currency: Currency;
  type: AccountType;
  openingBalance: number;
  notes?: string;
  createdAt: string;
}

export interface Category {
  id: string;
  name: string;
  type: 'income' | 'expense';
  isDefault?: boolean;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  date: string; // YYYY-MM-DD
  currency: Currency;
  accountId: string; // source account for transfer, main account for income/expense
  toAccountId?: string; // destination account (only for transfer, same currency)
  categoryId?: string; // for income / expense
  amount: number;
  description: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LoanRepayment {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number;
  notes?: string;
  linkedTransactionId?: string;
  createdAt: string;
}

export interface Loan {
  id: string;
  counterparty: string;
  direction: LoanDirection;
  currency: Currency;
  amount: number;
  date: string; // YYYY-MM-DD
  dueDate?: string; // YYYY-MM-DD
  notes?: string;
  repayments: LoanRepayment[];
  createdAt: string;
  updatedAt: string;
}

export interface InvestmentEntry {
  id: string;
  type: InvestmentEntryType;
  date: string; // YYYY-MM-DD
  amount: number;
  notes?: string;
  linkedTransactionId?: string;
  createdAt: string;
}

export interface Investment {
  id: string;
  name: string;
  organization: string;
  category: string;
  currency: Currency;
  principalAmount: number;
  date: string; // YYYY-MM-DD
  notes?: string;
  entries: InvestmentEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  language: Language;
  theme: ThemeMode;
  currencyDisplay: CurrencyDisplay;
  defaultCurrency: Currency;
}

export interface FinanceDatabase {
  schemaVersion: number;
  lastUpdatedAt: string;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  loans: Loan[];
  investments: Investment[];
  settings: AppSettings;
}

export interface CurrencySummary {
  currency: Currency;
  balance: number;
  income: number;
  expenses: number;
  savings: number;
}

export interface ToastNotice {
  id: string;
  message: string;
  tone: 'success' | 'error' | 'info';
}
