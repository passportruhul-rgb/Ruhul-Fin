import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { FinanceDatabase, Language, ThemeMode } from '../types/finance';
import { createDefaultAccounts, createDefaultCategories, createEmptyDatabase, createSeedDatabase, SCHEMA_VERSION } from './seed';
import { isValidCurrencyCode, normalizeCurrency } from '../utils/currencies';

export type StorageMode = 'cloud' | 'offline';
export type AutoBackupInterval = 'off' | 'daily' | 'weekly' | 'monthly';

export interface BackupExportResult {
  filename: string;
  location: string;
  folder: string;
  target: 'phone' | 'auto' | 'drive';
  nativeUri?: string;
  blob?: Blob;
  isNative: boolean;
  shared?: boolean;
}

export interface BackupMeta {
  location: string;
  folder: string;
  filename: string;
  target: 'phone' | 'auto' | 'drive';
  savedToDrive?: boolean;
  driveEmail?: string;
  driveFolder?: string;
}

const STORAGE_KEY = 'ruhul_finance_db_v1';
const MODE_KEY = 'ruhul_finance_mode_v1';
const OFFLINE_DB_KEY = 'ruhul_finance_offline_db_v1';
const LAST_BACKUP_KEY = 'ruhul_finance_last_backup_v1';
const LAST_BACKUP_META_KEY = 'ruhul_finance_last_backup_meta_v1';
const AUTO_BACKUP_INTERVAL_KEY = 'ruhul_finance_auto_backup_interval_v1';
const AUTO_BACKUP_SNAPSHOT_KEY = 'ruhul_finance_auto_backup_snapshot_v1';
const HOME_REMIT_CURRENCY_KEY = 'ruhul_finance_home_remit_currencies_v1';
export const AUTO_BACKUP_FILENAME = 'ruhul-finance-auto-backup.json';

export function getHomeRemittanceCurrency(): string | null {
  try {
    const raw = window.localStorage.getItem(HOME_REMIT_CURRENCY_KEY);
    if (!raw) return null;
    if (/^[A-Z]{3}$/.test(raw)) return raw;
    const parsed = JSON.parse(raw);
    if (typeof parsed === 'string' && /^[A-Z]{3}$/.test(parsed)) return parsed;
    if (Array.isArray(parsed) && typeof parsed[0] === 'string' && /^[A-Z]{3}$/.test(parsed[0])) {
      return parsed[0];
    }
    return null;
  } catch {
    return null;
  }
}

export function setHomeRemittanceCurrency(currency: string): void {
  try {
    window.localStorage.setItem(HOME_REMIT_CURRENCY_KEY, currency);
  } catch {
    // Ignore storage quota errors
  }
}

const HIDDEN_CATEGORY_IDS_KEY = 'ruhul_finance_hidden_category_ids_v1';

export function getHiddenCategoryIds(): string[] {
  try {
    const raw = window.localStorage.getItem(HIDDEN_CATEGORY_IDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function setHiddenCategoryIds(ids: string[]): void {
  try {
    window.localStorage.setItem(HIDDEN_CATEGORY_IDS_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors
  }
}

export interface SettingsHiddenSections {
  overviewCustomize: boolean;
  overviewAccounts: boolean;
  bankList: boolean;
  expenseCategories: boolean;
  incomeCategories: boolean;
}

const SETTINGS_HIDDEN_SECTIONS_KEY = 'ruhul_finance_settings_hidden_sections_v1';

const DEFAULT_HIDDEN_SECTIONS: SettingsHiddenSections = {
  overviewCustomize: false,
  overviewAccounts: false,
  bankList: false,
  expenseCategories: false,
  incomeCategories: false,
};

export function getSettingsHiddenSections(): SettingsHiddenSections {
  try {
    const raw = window.localStorage.getItem(SETTINGS_HIDDEN_SECTIONS_KEY);
    if (!raw) return { ...DEFAULT_HIDDEN_SECTIONS };
    const parsed = JSON.parse(raw) as Partial<SettingsHiddenSections>;
    return {
      overviewCustomize: Boolean(parsed.overviewCustomize),
      overviewAccounts: Boolean(parsed.overviewAccounts),
      bankList: Boolean(parsed.bankList),
      expenseCategories: Boolean(parsed.expenseCategories),
      incomeCategories: Boolean(parsed.incomeCategories),
    };
  } catch {
    return { ...DEFAULT_HIDDEN_SECTIONS };
  }
}

export function setSettingsHiddenSections(sections: SettingsHiddenSections): void {
  try {
    window.localStorage.setItem(SETTINGS_HIDDEN_SECTIONS_KEY, JSON.stringify(sections));
  } catch {
    // Ignore storage quota errors
  }
}

const ACCOUNT_ORDER_IDS_KEY = 'ruhul_finance_account_order_ids_v1';
const CATEGORY_ORDER_IDS_KEY = 'ruhul_finance_category_order_ids_v1';

function readStringArray(key: string): string[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function writeStringArray(key: string, ids: string[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors
  }
}

export function getAccountOrderIds(): string[] {
  return readStringArray(ACCOUNT_ORDER_IDS_KEY);
}

export function setAccountOrderIds(ids: string[]): void {
  writeStringArray(ACCOUNT_ORDER_IDS_KEY, ids);
}

export function getCategoryOrderIds(): string[] {
  return readStringArray(CATEGORY_ORDER_IDS_KEY);
}

export function setCategoryOrderIds(ids: string[]): void {
  writeStringArray(CATEGORY_ORDER_IDS_KEY, ids);
}

export function applyOrderByIds<T extends { id: string }>(items: T[], orderIds: string[]): T[] {
  if (!orderIds || orderIds.length === 0) return items;
  const indexMap = new Map<string, number>();
  orderIds.forEach((id, idx) => indexMap.set(id, idx));
  return [...items].sort((a, b) => {
    const idxA = indexMap.get(a.id);
    const idxB = indexMap.get(b.id);
    if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
    if (idxA !== undefined) return -1;
    if (idxB !== undefined) return 1;
    return 0;
  });
}

export type TransactionSubFilter =
  | 'all'
  | 'actual_expense'
  | 'actual_income'
  | 'vat_fee'
  | 'transfer'
  | 'remittance'
  | 'remittance_out'
  | 'remittance_in'
  | 'loan'
  | 'loan_taken'
  | 'loan_given'
  | 'loan_repay_paid'
  | 'loan_repay_received'
  | 'investment'
  | 'inv_principal'
  | 'inv_return'
  | 'inv_profit'
  | 'inv_loss';

const VALID_SUB_FILTERS = new Set<TransactionSubFilter>([
  'all',
  'actual_expense',
  'actual_income',
  'vat_fee',
  'transfer',
  'remittance',
  'remittance_out',
  'remittance_in',
  'loan',
  'loan_taken',
  'loan_given',
  'loan_repay_paid',
  'loan_repay_received',
  'investment',
  'inv_principal',
  'inv_return',
  'inv_profit',
  'inv_loss',
]);

export interface TransactionsListFilterState {
  search: string;
  typeFilter: 'all' | 'income' | 'expense' | 'transfer';
  subFilter?: TransactionSubFilter;
  categoryIds?: string[];
  currencyFilter: string;
  accountFilter: string;
  dateMode: 'all' | 'month' | 'year';
  selectedMonth: string;
  selectedYear: string;
}

const TX_LIST_FILTERS_KEY = 'ruhul_finance_tx_list_filters_v1';

export function getTransactionsListFilters(): Partial<TransactionsListFilterState> | null {
  try {
    const raw = window.localStorage.getItem(TX_LIST_FILTERS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TransactionsListFilterState>;
    if (!parsed || typeof parsed !== 'object') return null;
    const subFilter =
      typeof parsed.subFilter === 'string' &&
      VALID_SUB_FILTERS.has(parsed.subFilter as TransactionSubFilter)
        ? (parsed.subFilter as TransactionSubFilter)
        : 'all';
    const categoryIds = Array.isArray(parsed.categoryIds)
      ? Array.from(
          new Set(parsed.categoryIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0))
        )
      : [];
    return {
      search: typeof parsed.search === 'string' ? parsed.search : '',
      typeFilter:
        parsed.typeFilter === 'income' ||
        parsed.typeFilter === 'expense' ||
        parsed.typeFilter === 'transfer'
          ? parsed.typeFilter
          : 'all',
      subFilter,
      categoryIds,
      currencyFilter: typeof parsed.currencyFilter === 'string' ? parsed.currencyFilter : 'all',
      accountFilter: typeof parsed.accountFilter === 'string' ? parsed.accountFilter : 'all',
      dateMode:
        parsed.dateMode === 'month' || parsed.dateMode === 'year' ? parsed.dateMode : 'all',
      selectedMonth:
        typeof parsed.selectedMonth === 'string' ? parsed.selectedMonth : undefined,
      selectedYear: typeof parsed.selectedYear === 'string' ? parsed.selectedYear : undefined,
    };
  } catch {
    return null;
  }
}

export function setTransactionsListFilters(filters: TransactionsListFilterState): void {
  try {
    window.localStorage.setItem(TX_LIST_FILTERS_KEY, JSON.stringify(filters));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearTransactionsListFilters(): void {
  try {
    window.localStorage.removeItem(TX_LIST_FILTERS_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getAutoBackupInterval(): AutoBackupInterval {
  try {
    const val = window.localStorage.getItem(AUTO_BACKUP_INTERVAL_KEY);
    if (val === 'daily' || val === 'weekly' || val === 'monthly') return val;
    return 'off';
  } catch {
    return 'off';
  }
}

export function setAutoBackupInterval(interval: AutoBackupInterval): void {
  try {
    window.localStorage.setItem(AUTO_BACKUP_INTERVAL_KEY, interval);
  } catch {
    // Ignore storage quota errors
  }
}

export function getAutoBackupIntervalMs(interval: AutoBackupInterval): number {
  switch (interval) {
    case 'daily':
      return 24 * 60 * 60 * 1000;
    case 'weekly':
      return 7 * 24 * 60 * 60 * 1000;
    case 'monthly':
      return 30 * 24 * 60 * 60 * 1000;
    default:
      return 0;
  }
}

export function isAutoBackupDue(
  interval: AutoBackupInterval,
  lastBackupAt: string | null
): boolean {
  const ms = getAutoBackupIntervalMs(interval);
  if (ms <= 0) return false;
  if (!lastBackupAt) return true;
  const parsed = new Date(lastBackupAt).getTime();
  if (!Number.isFinite(parsed)) return true;
  return Date.now() - parsed >= ms;
}

export function getNextAutoBackupAt(
  interval: AutoBackupInterval,
  lastBackupAt: string | null
): string | null {
  const ms = getAutoBackupIntervalMs(interval);
  if (ms <= 0) return null;
  const base = lastBackupAt ? new Date(lastBackupAt).getTime() : Date.now();
  if (!Number.isFinite(base)) return null;
  return new Date(base + ms).toISOString();
}

export async function saveAutoBackupRewrite(jsonText: string): Promise<BackupExportResult> {
  if (Capacitor.isNativePlatform()) {
    const relativePath = `RuhulFinance/${AUTO_BACKUP_FILENAME}`;
    const writeRes = await Filesystem.writeFile({
      path: relativePath,
      data: jsonText,
      directory: Directory.Documents,
      encoding: Encoding.UTF8,
      recursive: true,
    });
    return {
      filename: AUTO_BACKUP_FILENAME,
      folder: 'Internal Storage › Documents › RuhulFinance',
      location: `Internal Storage › Documents › RuhulFinance › ${AUTO_BACKUP_FILENAME}`,
      target: 'auto',
      nativeUri: writeRes.uri,
      isNative: true,
      shared: false,
    };
  }

  try {
    window.localStorage.setItem(AUTO_BACKUP_SNAPSHOT_KEY, jsonText);
  } catch {
    // Ignore storage quota errors
  }

  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  return {
    filename: AUTO_BACKUP_FILENAME,
    folder: 'Browser Memory (Chrome App Data) › Ruhul Finance',
    location: `Browser Memory (Chrome App Data) › Ruhul Finance › ${AUTO_BACKUP_FILENAME}`,
    target: 'auto',
    blob,
    isNative: false,
    shared: false,
  };
}

export function getStorageMode(): StorageMode {
  try {
    return window.localStorage.getItem(MODE_KEY) === 'offline' ? 'offline' : 'cloud';
  } catch {
    return 'cloud';
  }
}

export function setStorageMode(mode: StorageMode): void {
  try {
    window.localStorage.setItem(MODE_KEY, mode);
  } catch {
    // Ignore storage quota errors
  }
}

export function getLastBackupAt(): string | null {
  try {
    return window.localStorage.getItem(LAST_BACKUP_KEY);
  } catch {
    return null;
  }
}

export function setLastBackupAt(iso: string): void {
  try {
    window.localStorage.setItem(LAST_BACKUP_KEY, iso);
  } catch {
    // Ignore storage quota errors
  }
}

export function getLastBackupMeta(): BackupMeta | null {
  try {
    const raw = window.localStorage.getItem(LAST_BACKUP_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BackupMeta>;
    if (typeof parsed.folder !== 'string' && typeof parsed.location !== 'string') return null;
    return {
      location: typeof parsed.location === 'string' ? parsed.location : '',
      folder: typeof parsed.folder === 'string' ? parsed.folder : '',
      filename: typeof parsed.filename === 'string' ? parsed.filename : '',
      target:
        parsed.target === 'drive' || parsed.target === 'auto' ? parsed.target : 'phone',
      savedToDrive: Boolean(parsed.savedToDrive),
      driveEmail: typeof parsed.driveEmail === 'string' ? parsed.driveEmail : undefined,
      driveFolder: typeof parsed.driveFolder === 'string' ? parsed.driveFolder : undefined,
    };
  } catch {
    return null;
  }
}

export function saveLastBackupMeta(meta: BackupMeta): void {
  try {
    window.localStorage.setItem(LAST_BACKUP_META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors
  }
}

function hydrateDatabase(parsed: Partial<FinanceDatabase>): FinanceDatabase {
  return {
    schemaVersion: parsed.schemaVersion ?? SCHEMA_VERSION,
    lastUpdatedAt: parsed.lastUpdatedAt ?? new Date().toISOString(),
    accounts: parsed.accounts ?? createDefaultAccounts(),
    categories: parsed.categories ?? createDefaultCategories(),
    transactions: parsed.transactions ?? [],
    loans: parsed.loans ?? [],
    investments: parsed.investments ?? [],
    settings: {
      language: parsed.settings?.language === 'bn' ? 'bn' : 'en',
      theme: parsed.settings?.theme === 'dark' ? 'dark' : 'light',
      currencyDisplay: parsed.settings?.currencyDisplay === 'symbol' ? 'symbol' : 'code',
      defaultCurrency: normalizeCurrency(parsed.settings?.defaultCurrency, 'SAR'),
      overviewCurrencies: Array.isArray(parsed.settings?.overviewCurrencies)
        ? parsed.settings.overviewCurrencies.filter(isValidCurrencyCode)
        : undefined,
      overviewMaxCurrencies:
        typeof parsed.settings?.overviewMaxCurrencies === 'number' && parsed.settings.overviewMaxCurrencies >= 0
          ? parsed.settings.overviewMaxCurrencies
          : undefined,
      overviewHiddenAccountIds: Array.isArray(parsed.settings?.overviewHiddenAccountIds)
        ? parsed.settings.overviewHiddenAccountIds.filter((id): id is string => typeof id === 'string')
        : undefined,
      overviewSummaryCurrency: isValidCurrencyCode(parsed.settings?.overviewSummaryCurrency)
        ? parsed.settings.overviewSummaryCurrency
        : undefined,
      editLockEnabled: Boolean(parsed.settings?.editLockEnabled),
      editLockPinHash:
        typeof parsed.settings?.editLockPinHash === 'string' &&
        parsed.settings.editLockPinHash.length > 0
          ? parsed.settings.editLockPinHash
          : undefined,
      editLockPinSalt:
        typeof parsed.settings?.editLockPinSalt === 'string' &&
        parsed.settings.editLockPinSalt.length > 0
          ? parsed.settings.editLockPinSalt
          : undefined,
      accountOrderIds: Array.isArray(parsed.settings?.accountOrderIds)
        ? parsed.settings.accountOrderIds.filter((id): id is string => typeof id === 'string').slice(0, 100)
        : undefined,
      categoryOrderIds: Array.isArray(parsed.settings?.categoryOrderIds)
        ? parsed.settings.categoryOrderIds.filter((id): id is string => typeof id === 'string').slice(0, 200)
        : undefined,
      notesLockPinHash:
        typeof parsed.settings?.notesLockPinHash === 'string' &&
        parsed.settings.notesLockPinHash.length > 0
          ? parsed.settings.notesLockPinHash
          : undefined,
      notesLockPinSalt:
        typeof parsed.settings?.notesLockPinSalt === 'string' &&
        parsed.settings.notesLockPinSalt.length > 0
          ? parsed.settings.notesLockPinSalt
          : undefined,
      notesRecoveryEmail:
        typeof parsed.settings?.notesRecoveryEmail === 'string' &&
        parsed.settings.notesRecoveryEmail.trim().length > 0
          ? parsed.settings.notesRecoveryEmail.trim().slice(0, 160)
          : undefined,
      secureNotes: Array.isArray(parsed.settings?.secureNotes)
        ? parsed.settings.secureNotes
            .filter(
              (n): n is NonNullable<typeof parsed.settings>['secureNotes'] extends Array<infer T> | undefined ? T : never =>
                Boolean(n && typeof n === 'object' && typeof n.id === 'string' && typeof n.title === 'string')
            )
            .slice(0, 100)
        : undefined,
      backupLockPinHash:
        typeof parsed.settings?.backupLockPinHash === 'string' &&
        parsed.settings.backupLockPinHash.length > 0
          ? parsed.settings.backupLockPinHash
          : undefined,
      backupLockPinSalt:
        typeof parsed.settings?.backupLockPinSalt === 'string' &&
        parsed.settings.backupLockPinSalt.length > 0
          ? parsed.settings.backupLockPinSalt
          : undefined,
      otpWebhookUrl:
        typeof parsed.settings?.otpWebhookUrl === 'string' &&
        parsed.settings.otpWebhookUrl.trim().length > 0
          ? parsed.settings.otpWebhookUrl.trim().slice(0, 400)
          : undefined,
    },
  };
}

/**
 * Local storage repository structured after Android Room DAO patterns.
 * All reads/writes go through this single module so future cloud sync
 * (e.g. Firebase Firestore or REST API) can plug in cleanly without changing UI code.
 */
export function loadDatabase(): FinanceDatabase {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const empty = createEmptyDatabase();
      saveDatabase(empty);
      return empty;
    }
    const parsed = JSON.parse(raw) as Partial<FinanceDatabase>;
    if (!isValidDatabaseShape(parsed)) {
      const empty = createEmptyDatabase();
      saveDatabase(empty);
      return empty;
    }
    return hydrateDatabase(parsed);
  } catch {
    return createEmptyDatabase();
  }
}

export function saveDatabase(db: FinanceDatabase): boolean {
  try {
    const payload: FinanceDatabase = {
      ...db,
      schemaVersion: SCHEMA_VERSION,
      lastUpdatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads previously cached Cloud Mode data without injecting sample records.
 * Allows instant first paint while Firestore syncs silently in the background.
 */
export function readCachedCloudDatabase(): FinanceDatabase | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FinanceDatabase>;
    if (!isValidDatabaseShape(parsed)) return null;
    return hydrateDatabase(parsed);
  } catch {
    return null;
  }
}

export function clearCachedCloudDatabase(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Dedicated Offline / Local Mode storage so offline records never collide
 * with the cloud cache mirror. Initializes clean (zero balances, no sample data).
 */
export function loadOfflineDatabase(
  defaultTheme: ThemeMode = 'light',
  defaultLanguage: Language = 'en'
): FinanceDatabase {
  try {
    const raw = window.localStorage.getItem(OFFLINE_DB_KEY);
    if (!raw) {
      const empty = createEmptyDatabase(defaultTheme);
      empty.settings.language = defaultLanguage;
      saveOfflineDatabase(empty);
      return empty;
    }
    const parsed = JSON.parse(raw) as Partial<FinanceDatabase>;
    if (!isValidDatabaseShape(parsed)) {
      const empty = createEmptyDatabase(defaultTheme);
      empty.settings.language = defaultLanguage;
      saveOfflineDatabase(empty);
      return empty;
    }
    return hydrateDatabase(parsed);
  } catch {
    const empty = createEmptyDatabase(defaultTheme);
    empty.settings.language = defaultLanguage;
    return empty;
  }
}

export function saveOfflineDatabase(db: FinanceDatabase): boolean {
  try {
    const payload: FinanceDatabase = {
      ...db,
      schemaVersion: SCHEMA_VERSION,
      lastUpdatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(OFFLINE_DB_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export async function exportBackupFile(
  jsonText: string,
  filename: string
): Promise<BackupExportResult> {
  if (Capacitor.isNativePlatform()) {
    const relativePath = `RuhulFinance/${filename}`;
    const writeRes = await Filesystem.writeFile({
      path: relativePath,
      data: jsonText,
      directory: Directory.Documents,
      encoding: Encoding.UTF8,
      recursive: true,
    });

    let shared = false;
    try {
      await Share.share({
        title: 'Ruhul Finance Backup',
        text: 'Save this Ruhul Finance backup file to Google Drive or another safe place.',
        url: writeRes.uri,
        dialogTitle: 'Save Backup to Google Drive / Files',
      });
      shared = true;
    } catch {
      // User dismissed share sheet; file is still safely saved in Documents/RuhulFinance/
    }

    return {
      filename,
      folder: 'Internal Storage › Documents › RuhulFinance',
      location: `Internal Storage › Documents › RuhulFinance › ${filename}`,
      target: shared ? 'drive' : 'phone',
      nativeUri: writeRes.uri,
      isNative: true,
      shared,
    };
  }

  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return {
    filename,
    folder: 'Internal Storage › Download',
    location: `Internal Storage › Download › ${filename}`,
    target: 'phone',
    blob,
    isNative: false,
    shared: false,
  };
}

export async function shareBackupFile(result: BackupExportResult): Promise<boolean> {
  if (result.isNative && result.nativeUri) {
    try {
      await Share.share({
        title: 'Ruhul Finance Backup',
        text: 'Save this Ruhul Finance backup file to Google Drive or another safe place.',
        url: result.nativeUri,
        dialogTitle: 'Save Backup to Google Drive / Files',
      });
      return true;
    } catch {
      return false;
    }
  }

  if (result.blob && typeof navigator !== 'undefined' && typeof File !== 'undefined') {
    const file = new File([result.blob], result.filename, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          title: 'Ruhul Finance Backup',
          text: 'Save this backup to Google Drive.',
          files: [file],
        });
        return true;
      } catch {
        return false;
      }
    }
  }

  return false;
}

export function isValidDatabaseShape(value: unknown): value is Partial<FinanceDatabase> {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    Array.isArray(candidate.accounts) &&
    Array.isArray(candidate.categories) &&
    Array.isArray(candidate.transactions) &&
    Array.isArray(candidate.loans) &&
    Array.isArray(candidate.investments)
  );
}

export function exportDatabaseToJson(db: FinanceDatabase): string {
  return JSON.stringify(
    {
      ...db,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      application: 'Ruhul Finance',
    },
    null,
    2
  );
}

export function parseAndValidateBackup(jsonText: string): {
  valid: boolean;
  data?: FinanceDatabase;
  error?: string;
} {
  try {
    const parsed = JSON.parse(jsonText) as Partial<FinanceDatabase>;
    if (!isValidDatabaseShape(parsed)) {
      return {
        valid: false,
        error: 'Invalid backup structure. Expected accounts, categories, transactions, loans, and investments.',
      };
    }

    const sanitized: FinanceDatabase = {
      schemaVersion: SCHEMA_VERSION,
      lastUpdatedAt: new Date().toISOString(),
      accounts: parsed.accounts!,
      categories: parsed.categories!,
      transactions: parsed.transactions!,
      loans: parsed.loans!,
      investments: parsed.investments!,
      settings: {
        language: parsed.settings?.language === 'bn' ? 'bn' : 'en',
        theme: parsed.settings?.theme === 'dark' ? 'dark' : 'light',
        currencyDisplay: parsed.settings?.currencyDisplay === 'symbol' ? 'symbol' : 'code',
        defaultCurrency: normalizeCurrency(parsed.settings?.defaultCurrency, 'SAR'),
        overviewCurrencies: Array.isArray(parsed.settings?.overviewCurrencies)
          ? parsed.settings.overviewCurrencies.filter(isValidCurrencyCode)
          : undefined,
        overviewMaxCurrencies:
          typeof parsed.settings?.overviewMaxCurrencies === 'number' && parsed.settings.overviewMaxCurrencies >= 0
            ? parsed.settings.overviewMaxCurrencies
            : undefined,
        overviewHiddenAccountIds: Array.isArray(parsed.settings?.overviewHiddenAccountIds)
          ? parsed.settings.overviewHiddenAccountIds.filter((id): id is string => typeof id === 'string')
          : undefined,
        overviewSummaryCurrency: isValidCurrencyCode(parsed.settings?.overviewSummaryCurrency)
          ? parsed.settings.overviewSummaryCurrency
          : undefined,
        editLockEnabled: Boolean(parsed.settings?.editLockEnabled),
        editLockPinHash:
          typeof parsed.settings?.editLockPinHash === 'string' &&
          parsed.settings.editLockPinHash.length > 0
            ? parsed.settings.editLockPinHash
            : undefined,
        editLockPinSalt:
          typeof parsed.settings?.editLockPinSalt === 'string' &&
          parsed.settings.editLockPinSalt.length > 0
            ? parsed.settings.editLockPinSalt
            : undefined,
        accountOrderIds: Array.isArray(parsed.settings?.accountOrderIds)
          ? parsed.settings.accountOrderIds.filter((id): id is string => typeof id === 'string').slice(0, 100)
          : undefined,
        categoryOrderIds: Array.isArray(parsed.settings?.categoryOrderIds)
          ? parsed.settings.categoryOrderIds.filter((id): id is string => typeof id === 'string').slice(0, 200)
          : undefined,
        notesLockPinHash:
          typeof parsed.settings?.notesLockPinHash === 'string' &&
          parsed.settings.notesLockPinHash.length > 0
            ? parsed.settings.notesLockPinHash
            : undefined,
        notesLockPinSalt:
          typeof parsed.settings?.notesLockPinSalt === 'string' &&
          parsed.settings.notesLockPinSalt.length > 0
            ? parsed.settings.notesLockPinSalt
            : undefined,
        notesRecoveryEmail:
          typeof parsed.settings?.notesRecoveryEmail === 'string' &&
          parsed.settings.notesRecoveryEmail.trim().length > 0
            ? parsed.settings.notesRecoveryEmail.trim().slice(0, 160)
            : undefined,
        secureNotes: Array.isArray(parsed.settings?.secureNotes)
          ? parsed.settings.secureNotes
              .filter(
                (n): n is NonNullable<typeof parsed.settings>['secureNotes'] extends Array<infer T> | undefined ? T : never =>
                  Boolean(n && typeof n === 'object' && typeof n.id === 'string' && typeof n.title === 'string')
              )
              .slice(0, 100)
          : undefined,
        backupLockPinHash:
          typeof parsed.settings?.backupLockPinHash === 'string' &&
          parsed.settings.backupLockPinHash.length > 0
            ? parsed.settings.backupLockPinHash
            : undefined,
        backupLockPinSalt:
          typeof parsed.settings?.backupLockPinSalt === 'string' &&
          parsed.settings.backupLockPinSalt.length > 0
            ? parsed.settings.backupLockPinSalt
            : undefined,
        otpWebhookUrl:
          typeof parsed.settings?.otpWebhookUrl === 'string' &&
          parsed.settings.otpWebhookUrl.trim().length > 0
            ? parsed.settings.otpWebhookUrl.trim().slice(0, 400)
            : undefined,
      },
    };
    return { valid: true, data: sanitized };
  } catch {
    return {
      valid: false,
      error: 'Could not read JSON file. Please select a valid Ruhul Finance backup file.',
    };
  }
}

export function resetToSampleData(): FinanceDatabase {
  const seed = createSeedDatabase();
  saveDatabase(seed);
  return seed;
}

export function resetToEmptyData(currentTheme: 'light' | 'dark' = 'light'): FinanceDatabase {
  const empty = createEmptyDatabase(currentTheme);
  saveDatabase(empty);
  return empty;
}

export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
