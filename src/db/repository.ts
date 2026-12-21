import { FinanceDatabase } from '../types/finance';
import { createDefaultAccounts, createDefaultCategories, createEmptyDatabase, createSeedDatabase, SCHEMA_VERSION } from './seed';

const STORAGE_KEY = 'ruhul_finance_db_v1';

/**
 * Local storage repository structured after Android Room DAO patterns.
 * All reads/writes go through this single module so future cloud sync
 * (e.g. Firebase Firestore or REST API) can plug in cleanly without changing UI code.
 */
export function loadDatabase(): FinanceDatabase {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedDatabase();
      saveDatabase(seed);
      return seed;
    }
    const parsed = JSON.parse(raw) as Partial<FinanceDatabase>;
    if (!isValidDatabaseShape(parsed)) {
      const seed = createSeedDatabase();
      saveDatabase(seed);
      return seed;
    }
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
        defaultCurrency: parsed.settings?.defaultCurrency === 'BDT' ? 'BDT' : 'SAR',
      },
    };
  } catch {
    return createSeedDatabase();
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
        defaultCurrency: parsed.settings?.defaultCurrency === 'BDT' ? 'BDT' : 'SAR',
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
