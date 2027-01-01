export type Currency = string; // ISO 4217 3-letter uppercase code (e.g. 'SAR', 'BDT', 'USD', 'IQD', 'EUR', 'SGD')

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

export type InvestmentEntryType = 'principal_return' | 'profit' | 'loss';

export type TransactionRefType = 'loan' | 'investment';

export type TransactionRefAction =
  | 'loan_given'
  | 'loan_taken'
  | 'loan_repay_received'
  | 'loan_repay_paid'
  | 'inv_principal'
  | 'inv_return'
  | 'inv_profit'
  | 'inv_loss';

export type UnifiedEntryMode =
  | 'income'
  | 'expense'
  | 'transfer'
  | 'remittance'
  | 'loan_given'
  | 'loan_taken'
  | 'loan_repay'
  | 'inv_principal'
  | 'inv_return'
  | 'inv_profit'
  | 'inv_loss';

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
  accountId: string; // source account for transfer/expense, destination for income
  toAccountId?: string; // destination account (only for transfer, same currency)
  categoryId?: string; // for income / expense
  amount: number;
  description: string;
  notes?: string;
  refType?: TransactionRefType;
  refId?: string;
  refAction?: TransactionRefAction;
  refName?: string;
  noAccountImpact?: boolean;
  exchangeRate?: number; // e.g. 32.45 BDT per 1 SAR for remittance pairs
  linkedPairTxId?: string; // links SAR remittance expense <-> BDT remittance income
  counterpartCurrency?: Currency;
  counterpartAmount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface LoanRepayment {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number;
  accountId?: string;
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
  accountId?: string;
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
  accountId?: string;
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
  accountId?: string;
  notes?: string;
  entries: InvestmentEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface SecureNote {
  id: string;
  title: string;
  category: 'password' | 'bank' | 'email' | 'link' | 'note' | 'media';
  username?: string;
  secret?: string;
  url?: string;
  accountNumber?: string;
  routingInfo?: string;
  recoveryInfo?: string;
  details?: string;
  updatedAt: string;
}

export interface AppSettings {
  language: Language;
  theme: ThemeMode;
  currencyDisplay: CurrencyDisplay;
  defaultCurrency: Currency;
  overviewCurrencies?: Currency[]; // Ordered currencies shown on Financial Overview
  overviewMaxCurrencies?: number; // Max cards shown at once (0 or undefined = all selected)
  overviewHiddenAccountIds?: string[]; // Accounts hidden from Dashboard "Accounts & Wallets" card
  overviewSummaryCurrency?: Currency; // Primary currency for the 6 compact summary boxes
  editLockEnabled?: boolean; // true = records older than 2 days cannot be edited/deleted
  editLockPinHash?: string; // SHA-256 salted hash of edit-lock PIN/password
  editLockPinSalt?: string; // Random hex salt for edit-lock PIN hash
  accountOrderIds?: string[]; // Persisted drag-and-drop order of accounts
  categoryOrderIds?: string[]; // Persisted drag-and-drop order of categories
  notesLockPinHash?: string; // SHA-256 salted hash of Secure Notes vault password
  notesLockPinSalt?: string; // Random hex salt for Secure Notes vault password
  notesRecoveryEmail?: string; // Optional recovery email shown for password reset
  secureNotes?: SecureNote[]; // Protected Notes vault entries
  backupLockPinHash?: string; // SHA-256 salted hash of separate Cloud Backup password
  backupLockPinSalt?: string; // Random hex salt for Cloud Backup password
  otpWebhookUrl?: string; // Optional user-owned Google Apps Script Web App URL for free 6-digit email OTP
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
