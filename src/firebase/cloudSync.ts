import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Account,
  AppSettings,
  Category,
  FinanceDatabase,
  Investment,
  Loan,
  Transaction,
} from '../types/finance';
import { createDefaultAccounts, createDefaultCategories, SCHEMA_VERSION } from '../db/seed';
import { isValidCurrencyCode, normalizeCurrency } from '../utils/currencies';
import { db, handleFirestoreError, OperationType } from './config';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function stripUndefinedValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedValue(item)).filter((item) => item !== undefined);
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        const cleaned = stripUndefinedValue(v);
        if (cleaned !== undefined) {
          out[k] = cleaned;
        }
      }
    }
    return out;
  }
  return value;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  return stripUndefinedValue(obj) as Record<string, unknown>;
}

export interface UserProfileRecord {
  uid: string;
  username: string;
  email: string;
}

export async function ensureUserProfile(
  uid: string,
  username: string,
  email: string
): Promise<UserProfileRecord> {
  const profilePath = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, profilePath);
  }
  if (snap.exists()) {
    const data = snap.data();
    return {
      uid,
      username: String(data.username || username || email.split('@')[0]),
      email: String(data.email || email),
    };
  }
  const cleanName = (username || email.split('@')[0] || 'User').trim().slice(0, 60);
  const safeName = cleanName.length >= 2 ? cleanName : 'User';
  if (snap.metadata.fromCache) {
    return { uid, username: safeName, email };
  }
  try {
    await setDoc(ref, {
      uid,
      username: safeName,
      email: email.trim().slice(0, 160),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { uid, username: safeName, email };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }
}

export async function loadUserDatabase(
  uid: string,
  defaultTheme: 'light' | 'dark' = 'light'
): Promise<FinanceDatabase> {
  const basePath = `users/${uid}`;
  try {
    const [settingsSnap, accountsSnap, categoriesSnap, transactionsSnap, loansSnap, investmentsSnap] =
      await Promise.all([
        getDoc(doc(db, 'users', uid, 'settings', 'preferences')),
        getDocs(query(collection(db, 'users', uid, 'accounts'), where('ownerId', '==', uid), limit(100))),
        getDocs(query(collection(db, 'users', uid, 'categories'), where('ownerId', '==', uid), limit(150))),
        getDocs(query(collection(db, 'users', uid, 'transactions'), where('ownerId', '==', uid), limit(500))),
        getDocs(query(collection(db, 'users', uid, 'loans'), where('ownerId', '==', uid), limit(100))),
        getDocs(query(collection(db, 'users', uid, 'investments'), where('ownerId', '==', uid), limit(100))),
      ]);

    if (
      settingsSnap.metadata.fromCache &&
      !settingsSnap.exists() &&
      accountsSnap.empty &&
      categoriesSnap.empty &&
      transactionsSnap.empty
    ) {
      throw new Error('Could not reach Cloud Firestore backend (client is offline)');
    }

    const rawSettings = settingsSnap.exists() ? settingsSnap.data() : null;
    const settings: AppSettings = rawSettings
      ? {
          language: rawSettings.language === 'bn' ? 'bn' : 'en',
          theme: rawSettings.theme === 'dark' ? 'dark' : 'light',
          currencyDisplay: rawSettings.currencyDisplay === 'symbol' ? 'symbol' : 'code',
          defaultCurrency: normalizeCurrency(rawSettings.defaultCurrency, 'SAR'),
          overviewCurrencies: Array.isArray(rawSettings.overviewCurrencies)
            ? rawSettings.overviewCurrencies.filter(isValidCurrencyCode)
            : undefined,
          overviewMaxCurrencies:
            typeof rawSettings.overviewMaxCurrencies === 'number' && rawSettings.overviewMaxCurrencies >= 0
              ? rawSettings.overviewMaxCurrencies
              : undefined,
          overviewHiddenAccountIds: Array.isArray(rawSettings.overviewHiddenAccountIds)
            ? rawSettings.overviewHiddenAccountIds.filter((id: unknown): id is string => typeof id === 'string')
            : undefined,
          overviewSummaryCurrency: isValidCurrencyCode(rawSettings.overviewSummaryCurrency)
            ? rawSettings.overviewSummaryCurrency
            : undefined,
          editLockEnabled: Boolean(rawSettings.editLockEnabled),
          editLockPinHash:
            typeof rawSettings.editLockPinHash === 'string' && rawSettings.editLockPinHash.length > 0
              ? rawSettings.editLockPinHash
              : undefined,
          editLockPinSalt:
            typeof rawSettings.editLockPinSalt === 'string' && rawSettings.editLockPinSalt.length > 0
              ? rawSettings.editLockPinSalt
              : undefined,
          accountOrderIds: Array.isArray(rawSettings.accountOrderIds)
            ? rawSettings.accountOrderIds.filter((id: unknown): id is string => typeof id === 'string').slice(0, 100)
            : undefined,
          categoryOrderIds: Array.isArray(rawSettings.categoryOrderIds)
            ? rawSettings.categoryOrderIds.filter((id: unknown): id is string => typeof id === 'string').slice(0, 200)
            : undefined,
          notesLockPinHash:
            typeof rawSettings.notesLockPinHash === 'string' && rawSettings.notesLockPinHash.length > 0
              ? rawSettings.notesLockPinHash
              : undefined,
          notesLockPinSalt:
            typeof rawSettings.notesLockPinSalt === 'string' && rawSettings.notesLockPinSalt.length > 0
              ? rawSettings.notesLockPinSalt
              : undefined,
          notesRecoveryEmail:
            typeof rawSettings.notesRecoveryEmail === 'string' && rawSettings.notesRecoveryEmail.trim().length > 0
              ? rawSettings.notesRecoveryEmail.trim().slice(0, 160)
              : undefined,
          secureNotes: Array.isArray(rawSettings.secureNotes)
            ? rawSettings.secureNotes
                .filter(
                  (n: unknown): n is NonNullable<AppSettings['secureNotes']>[number] =>
                    Boolean(
                      n &&
                        typeof n === 'object' &&
                        typeof (n as { id?: unknown }).id === 'string' &&
                        typeof (n as { title?: unknown }).title === 'string'
                    )
                )
                .slice(0, 100)
            : undefined,
          backupLockPinHash:
            typeof rawSettings.backupLockPinHash === 'string' && rawSettings.backupLockPinHash.length > 0
              ? rawSettings.backupLockPinHash
              : undefined,
          backupLockPinSalt:
            typeof rawSettings.backupLockPinSalt === 'string' && rawSettings.backupLockPinSalt.length > 0
              ? rawSettings.backupLockPinSalt
              : undefined,
          otpWebhookUrl:
            typeof rawSettings.otpWebhookUrl === 'string' && rawSettings.otpWebhookUrl.trim().length > 0
              ? rawSettings.otpWebhookUrl.trim().slice(0, 400)
              : undefined,
        }
      : {
          language: 'en',
          theme: defaultTheme,
          currencyDisplay: 'code',
          defaultCurrency: 'SAR',
        };

    const accounts: Account[] = accountsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name),
        currency: normalizeCurrency(data.currency, 'SAR'),
        type: data.type === 'wallet' || data.type === 'cash' ? data.type : 'bank',
        openingBalance: Number(data.openingBalance) || 0,
        notes: typeof data.notes === 'string' ? data.notes : undefined,
        createdAt: String(data.createdAt || new Date().toISOString()),
      };
    });

    const categories: Category[] = categoriesSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name),
        type: data.type === 'income' ? 'income' : 'expense',
        isDefault: Boolean(data.isDefault),
      };
    });

    // Provision default accounts and categories on a brand-new account once (never from empty offline cache)
    if (
      !settingsSnap.metadata.fromCache &&
      accounts.length === 0 &&
      categories.length === 0 &&
      !settingsSnap.exists()
    ) {
      const defaultAccs = createDefaultAccounts();
      const defaultCats = createDefaultCategories();
      const batch = writeBatch(db);

      batch.set(doc(db, 'users', uid, 'settings', 'preferences'), {
        ownerId: uid,
        language: settings.language,
        theme: settings.theme,
        currencyDisplay: settings.currencyDisplay,
        defaultCurrency: settings.defaultCurrency,
        updatedAt: serverTimestamp(),
      });

      for (const acc of defaultAccs) {
        batch.set(
          doc(db, 'users', uid, 'accounts', acc.id),
          stripUndefined({
            ownerId: uid,
            name: acc.name.slice(0, 80),
            currency: acc.currency,
            type: acc.type,
            openingBalance: acc.openingBalance,
            notes: acc.notes?.slice(0, 300),
            createdAt: acc.createdAt,
          })
        );
      }

      for (const cat of defaultCats) {
        batch.set(
          doc(db, 'users', uid, 'categories', cat.id),
          stripUndefined({
            ownerId: uid,
            name: cat.name.slice(0, 80),
            type: cat.type,
            isDefault: Boolean(cat.isDefault),
          })
        );
      }

      await batch.commit();
      return {
        schemaVersion: SCHEMA_VERSION,
        lastUpdatedAt: new Date().toISOString(),
        accounts: defaultAccs,
        categories: defaultCats,
        transactions: [],
        loans: [],
        investments: [],
        settings,
      };
    }

    const transactions: Transaction[] = transactionsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        type: data.type === 'income' || data.type === 'transfer' ? data.type : 'expense',
        date: String(data.date),
        currency: normalizeCurrency(data.currency, 'SAR'),
        accountId: String(data.accountId),
        toAccountId: typeof data.toAccountId === 'string' ? data.toAccountId : undefined,
        categoryId: typeof data.categoryId === 'string' ? data.categoryId : undefined,
        amount: Number(data.amount) || 0,
        description: String(data.description),
        notes: typeof data.notes === 'string' ? data.notes : undefined,
        refType: data.refType === 'loan' || data.refType === 'investment' ? data.refType : undefined,
        refId: typeof data.refId === 'string' ? data.refId : undefined,
        refAction: typeof data.refAction === 'string' ? (data.refAction as Transaction['refAction']) : undefined,
        refName: typeof data.refName === 'string' ? data.refName : undefined,
        noAccountImpact: Boolean(data.noAccountImpact) || undefined,
        exchangeRate:
          typeof data.exchangeRate === 'number' && data.exchangeRate > 0 ? data.exchangeRate : undefined,
        linkedPairTxId: typeof data.linkedPairTxId === 'string' ? data.linkedPairTxId : undefined,
        counterpartCurrency: isValidCurrencyCode(data.counterpartCurrency)
          ? data.counterpartCurrency
          : undefined,
        counterpartAmount:
          typeof data.counterpartAmount === 'number' && data.counterpartAmount > 0
            ? data.counterpartAmount
            : undefined,
        createdAt: String(data.createdAt || new Date().toISOString()),
        updatedAt: String(data.updatedAt || new Date().toISOString()),
      };
    });

    const loans: Loan[] = loansSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        counterparty: String(data.counterparty),
        direction: data.direction === 'taken' ? 'taken' : 'given',
        currency: normalizeCurrency(data.currency, 'SAR'),
        amount: Number(data.amount) || 0,
        date: String(data.date),
        dueDate: typeof data.dueDate === 'string' ? data.dueDate : undefined,
        accountId: typeof data.accountId === 'string' ? data.accountId : undefined,
        notes: typeof data.notes === 'string' ? data.notes : undefined,
        repayments: Array.isArray(data.repayments) ? data.repayments : [],
        createdAt: String(data.createdAt || new Date().toISOString()),
        updatedAt: String(data.updatedAt || new Date().toISOString()),
      };
    });

    const investments: Investment[] = investmentsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name),
        organization: String(data.organization || ''),
        category: String(data.category || 'Other'),
        currency: normalizeCurrency(data.currency, 'SAR'),
        principalAmount: Number(data.principalAmount) || 0,
        date: String(data.date),
        accountId: typeof data.accountId === 'string' ? data.accountId : undefined,
        notes: typeof data.notes === 'string' ? data.notes : undefined,
        entries: Array.isArray(data.entries) ? data.entries : [],
        createdAt: String(data.createdAt || new Date().toISOString()),
        updatedAt: String(data.updatedAt || new Date().toISOString()),
      };
    });

    return {
      schemaVersion: SCHEMA_VERSION,
      lastUpdatedAt: new Date().toISOString(),
      accounts,
      categories,
      transactions,
      loans,
      investments,
      settings,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, basePath);
  }
}

export async function saveSettingsToCloud(uid: string, settings: AppSettings): Promise<void> {
  const path = `users/${uid}/settings/preferences`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'settings', 'preferences'),
      stripUndefined({
        ownerId: uid,
        language: settings.language,
        theme: settings.theme,
        currencyDisplay: settings.currencyDisplay,
        defaultCurrency: normalizeCurrency(settings.defaultCurrency, 'SAR'),
        overviewCurrencies: settings.overviewCurrencies?.filter(isValidCurrencyCode).slice(0, 45),
        overviewMaxCurrencies:
          typeof settings.overviewMaxCurrencies === 'number'
            ? settings.overviewMaxCurrencies
            : undefined,
        overviewHiddenAccountIds: settings.overviewHiddenAccountIds?.slice(0, 100),
        overviewSummaryCurrency: isValidCurrencyCode(settings.overviewSummaryCurrency)
          ? settings.overviewSummaryCurrency
          : undefined,
        editLockEnabled: Boolean(settings.editLockEnabled),
        editLockPinHash:
          typeof settings.editLockPinHash === 'string' && settings.editLockPinHash.length > 0
            ? settings.editLockPinHash.slice(0, 128)
            : undefined,
        editLockPinSalt:
          typeof settings.editLockPinSalt === 'string' && settings.editLockPinSalt.length > 0
            ? settings.editLockPinSalt.slice(0, 64)
            : undefined,
        accountOrderIds: settings.accountOrderIds?.filter((id) => typeof id === 'string').slice(0, 100),
        categoryOrderIds: settings.categoryOrderIds?.filter((id) => typeof id === 'string').slice(0, 200),
        notesLockPinHash:
          typeof settings.notesLockPinHash === 'string' && settings.notesLockPinHash.length > 0
            ? settings.notesLockPinHash.slice(0, 128)
            : undefined,
        notesLockPinSalt:
          typeof settings.notesLockPinSalt === 'string' && settings.notesLockPinSalt.length > 0
            ? settings.notesLockPinSalt.slice(0, 64)
            : undefined,
        notesRecoveryEmail:
          typeof settings.notesRecoveryEmail === 'string' && settings.notesRecoveryEmail.trim().length > 0
            ? settings.notesRecoveryEmail.trim().slice(0, 160)
            : undefined,
        secureNotes: settings.secureNotes?.slice(0, 100).map((n) =>
          stripUndefined({
            id: String(n.id).slice(0, 64),
            title: String(n.title).trim().slice(0, 120),
            category:
              n.category === 'password' ||
              n.category === 'bank' ||
              n.category === 'email' ||
              n.category === 'link' ||
              n.category === 'media'
                ? n.category
                : 'note',
            username: typeof n.username === 'string' ? n.username.slice(0, 200) : undefined,
            secret: typeof n.secret === 'string' ? n.secret.slice(0, 300) : undefined,
            url: typeof n.url === 'string' ? n.url.slice(0, 500) : undefined,
            accountNumber: typeof n.accountNumber === 'string' ? n.accountNumber.slice(0, 120) : undefined,
            routingInfo: typeof n.routingInfo === 'string' ? n.routingInfo.slice(0, 200) : undefined,
            recoveryInfo: typeof n.recoveryInfo === 'string' ? n.recoveryInfo.slice(0, 200) : undefined,
            details: typeof n.details === 'string' ? n.details.slice(0, 1200) : undefined,
            updatedAt: String(n.updatedAt || new Date().toISOString()).slice(0, 40),
          })
        ),
        backupLockPinHash:
          typeof settings.backupLockPinHash === 'string' && settings.backupLockPinHash.length > 0
            ? settings.backupLockPinHash.slice(0, 128)
            : undefined,
        backupLockPinSalt:
          typeof settings.backupLockPinSalt === 'string' && settings.backupLockPinSalt.length > 0
            ? settings.backupLockPinSalt.slice(0, 64)
            : undefined,
        otpWebhookUrl:
          typeof settings.otpWebhookUrl === 'string' && settings.otpWebhookUrl.trim().length > 0
            ? settings.otpWebhookUrl.trim().slice(0, 400)
            : undefined,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveAccountToCloud(uid: string, acc: Account): Promise<void> {
  const path = `users/${uid}/accounts/${acc.id}`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'accounts', acc.id),
      stripUndefined({
        ownerId: uid,
        name: acc.name.trim().slice(0, 80),
        currency: acc.currency,
        type: acc.type,
        openingBalance: acc.openingBalance,
        notes: acc.notes?.trim().slice(0, 300),
        createdAt: acc.createdAt,
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAccountFromCloud(uid: string, accountId: string): Promise<void> {
  const path = `users/${uid}/accounts/${accountId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'accounts', accountId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCategoryToCloud(uid: string, cat: Category): Promise<void> {
  const path = `users/${uid}/categories/${cat.id}`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'categories', cat.id),
      stripUndefined({
        ownerId: uid,
        name: cat.name.trim().slice(0, 80),
        type: cat.type,
        isDefault: Boolean(cat.isDefault),
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCategoryFromCloud(uid: string, categoryId: string): Promise<void> {
  const path = `users/${uid}/categories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'categories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveTransactionToCloud(uid: string, tx: Transaction): Promise<void> {
  const path = `users/${uid}/transactions/${tx.id}`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'transactions', tx.id),
      stripUndefined({
        ownerId: uid,
        type: tx.type,
        date: tx.date,
        currency: tx.currency,
        accountId: tx.accountId,
        toAccountId: tx.toAccountId,
        categoryId: tx.categoryId,
        amount: tx.amount,
        description: tx.description.trim().slice(0, 160) || 'Transaction',
        notes: tx.notes?.trim().slice(0, 400),
        refType: tx.refType,
        refId: tx.refId,
        refAction: tx.refAction,
        refName: tx.refName?.trim().slice(0, 120),
        noAccountImpact: tx.noAccountImpact === true ? true : undefined,
        exchangeRate:
          typeof tx.exchangeRate === 'number' && tx.exchangeRate > 0 ? tx.exchangeRate : undefined,
        linkedPairTxId: tx.linkedPairTxId,
        counterpartCurrency: isValidCurrencyCode(tx.counterpartCurrency)
          ? tx.counterpartCurrency
          : undefined,
        counterpartAmount:
          typeof tx.counterpartAmount === 'number' && tx.counterpartAmount > 0
            ? tx.counterpartAmount
            : undefined,
        createdAt: tx.createdAt,
        updatedAt: tx.updatedAt,
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteTransactionFromCloud(uid: string, txId: string): Promise<void> {
  const path = `users/${uid}/transactions/${txId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'transactions', txId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveLoanToCloud(uid: string, loan: Loan): Promise<void> {
  const path = `users/${uid}/loans/${loan.id}`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'loans', loan.id),
      stripUndefined({
        ownerId: uid,
        counterparty: loan.counterparty.trim().slice(0, 100),
        direction: loan.direction,
        currency: loan.currency,
        amount: loan.amount,
        date: loan.date,
        dueDate: loan.dueDate,
        accountId: loan.accountId,
        notes: loan.notes?.trim().slice(0, 400),
        repayments: loan.repayments.slice(0, 100),
        createdAt: loan.createdAt,
        updatedAt: loan.updatedAt,
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteLoanFromCloud(uid: string, loanId: string): Promise<void> {
  const path = `users/${uid}/loans/${loanId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'loans', loanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveInvestmentToCloud(uid: string, inv: Investment): Promise<void> {
  const path = `users/${uid}/investments/${inv.id}`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'investments', inv.id),
      stripUndefined({
        ownerId: uid,
        name: inv.name.trim().slice(0, 100),
        organization: inv.organization.trim().slice(0, 100),
        category: inv.category.trim().slice(0, 60),
        currency: inv.currency,
        principalAmount: inv.principalAmount,
        date: inv.date,
        accountId: inv.accountId,
        notes: inv.notes?.trim().slice(0, 400),
        entries: inv.entries.slice(0, 100),
        createdAt: inv.createdAt,
        updatedAt: inv.updatedAt,
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteInvestmentFromCloud(uid: string, invId: string): Promise<void> {
  const path = `users/${uid}/investments/${invId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'investments', invId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function replaceUserDatabaseInCloud(
  uid: string,
  oldDb: FinanceDatabase,
  nextDb: FinanceDatabase
): Promise<void> {
  const basePath = `users/${uid}`;
  try {
    // Delete old docs in bounded chunks (Firestore batch max 500 ops)
    const deletes: Array<ReturnType<typeof doc>> = [];
    for (const a of oldDb.accounts) deletes.push(doc(db, 'users', uid, 'accounts', a.id));
    for (const c of oldDb.categories) deletes.push(doc(db, 'users', uid, 'categories', c.id));
    for (const t of oldDb.transactions) deletes.push(doc(db, 'users', uid, 'transactions', t.id));
    for (const l of oldDb.loans) deletes.push(doc(db, 'users', uid, 'loans', l.id));
    for (const i of oldDb.investments) deletes.push(doc(db, 'users', uid, 'investments', i.id));

    for (let i = 0; i < deletes.length; i += 400) {
      const batch = writeBatch(db);
      for (const ref of deletes.slice(i, i + 400)) {
        batch.delete(ref);
      }
      await batch.commit();
    }

    const writes: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [
      {
        ref: doc(db, 'users', uid, 'settings', 'preferences'),
        data: stripUndefined({
          ownerId: uid,
          language: nextDb.settings.language,
          theme: nextDb.settings.theme,
          currencyDisplay: nextDb.settings.currencyDisplay,
          defaultCurrency: normalizeCurrency(nextDb.settings.defaultCurrency, 'SAR'),
          overviewCurrencies: nextDb.settings.overviewCurrencies?.filter(isValidCurrencyCode).slice(0, 45),
          overviewMaxCurrencies:
            typeof nextDb.settings.overviewMaxCurrencies === 'number'
              ? nextDb.settings.overviewMaxCurrencies
              : undefined,
          overviewHiddenAccountIds: nextDb.settings.overviewHiddenAccountIds?.slice(0, 100),
          overviewSummaryCurrency: isValidCurrencyCode(nextDb.settings.overviewSummaryCurrency)
            ? nextDb.settings.overviewSummaryCurrency
            : undefined,
          editLockEnabled: Boolean(nextDb.settings.editLockEnabled),
          editLockPinHash:
            typeof nextDb.settings.editLockPinHash === 'string' &&
            nextDb.settings.editLockPinHash.length > 0
              ? nextDb.settings.editLockPinHash.slice(0, 128)
              : undefined,
          editLockPinSalt:
            typeof nextDb.settings.editLockPinSalt === 'string' &&
            nextDb.settings.editLockPinSalt.length > 0
              ? nextDb.settings.editLockPinSalt.slice(0, 64)
              : undefined,
          accountOrderIds: nextDb.settings.accountOrderIds?.filter((id) => typeof id === 'string').slice(0, 100),
          categoryOrderIds: nextDb.settings.categoryOrderIds?.filter((id) => typeof id === 'string').slice(0, 200),
          notesLockPinHash:
            typeof nextDb.settings.notesLockPinHash === 'string' &&
            nextDb.settings.notesLockPinHash.length > 0
              ? nextDb.settings.notesLockPinHash.slice(0, 128)
              : undefined,
          notesLockPinSalt:
            typeof nextDb.settings.notesLockPinSalt === 'string' &&
            nextDb.settings.notesLockPinSalt.length > 0
              ? nextDb.settings.notesLockPinSalt.slice(0, 64)
              : undefined,
          notesRecoveryEmail:
            typeof nextDb.settings.notesRecoveryEmail === 'string' &&
            nextDb.settings.notesRecoveryEmail.trim().length > 0
              ? nextDb.settings.notesRecoveryEmail.trim().slice(0, 160)
              : undefined,
          secureNotes: nextDb.settings.secureNotes?.slice(0, 100).map((n) =>
            stripUndefined({
              id: String(n.id).slice(0, 64),
              title: String(n.title).trim().slice(0, 120),
              category:
                n.category === 'password' ||
                n.category === 'bank' ||
                n.category === 'email' ||
                n.category === 'link' ||
                n.category === 'media'
                  ? n.category
                  : 'note',
              username: typeof n.username === 'string' ? n.username.slice(0, 200) : undefined,
              secret: typeof n.secret === 'string' ? n.secret.slice(0, 300) : undefined,
              url: typeof n.url === 'string' ? n.url.slice(0, 500) : undefined,
              accountNumber: typeof n.accountNumber === 'string' ? n.accountNumber.slice(0, 120) : undefined,
              routingInfo: typeof n.routingInfo === 'string' ? n.routingInfo.slice(0, 200) : undefined,
              recoveryInfo: typeof n.recoveryInfo === 'string' ? n.recoveryInfo.slice(0, 200) : undefined,
              details: typeof n.details === 'string' ? n.details.slice(0, 1200) : undefined,
              updatedAt: String(n.updatedAt || new Date().toISOString()).slice(0, 40),
            })
          ),
          backupLockPinHash:
            typeof nextDb.settings.backupLockPinHash === 'string' &&
            nextDb.settings.backupLockPinHash.length > 0
              ? nextDb.settings.backupLockPinHash.slice(0, 128)
              : undefined,
          backupLockPinSalt:
            typeof nextDb.settings.backupLockPinSalt === 'string' &&
            nextDb.settings.backupLockPinSalt.length > 0
              ? nextDb.settings.backupLockPinSalt.slice(0, 64)
              : undefined,
          otpWebhookUrl:
            typeof nextDb.settings.otpWebhookUrl === 'string' &&
            nextDb.settings.otpWebhookUrl.trim().length > 0
              ? nextDb.settings.otpWebhookUrl.trim().slice(0, 400)
              : undefined,
          updatedAt: serverTimestamp(),
        }),
      },
      ...nextDb.accounts.map((acc) => ({
        ref: doc(db, 'users', uid, 'accounts', acc.id),
        data: stripUndefined({
          ownerId: uid,
          name: acc.name.trim().slice(0, 80),
          currency: acc.currency,
          type: acc.type,
          openingBalance: acc.openingBalance,
          notes: acc.notes?.trim().slice(0, 300),
          createdAt: acc.createdAt,
        }),
      })),
      ...nextDb.categories.map((cat) => ({
        ref: doc(db, 'users', uid, 'categories', cat.id),
        data: stripUndefined({
          ownerId: uid,
          name: cat.name.trim().slice(0, 80),
          type: cat.type,
          isDefault: Boolean(cat.isDefault),
        }),
      })),
      ...nextDb.transactions.map((tx) => ({
        ref: doc(db, 'users', uid, 'transactions', tx.id),
        data: stripUndefined({
          ownerId: uid,
          type: tx.type,
          date: tx.date,
          currency: tx.currency,
          accountId: tx.accountId,
          toAccountId: tx.toAccountId,
          categoryId: tx.categoryId,
          amount: tx.amount,
          description: tx.description.trim().slice(0, 160) || 'Transaction',
          notes: tx.notes?.trim().slice(0, 400),
          refType: tx.refType,
          refId: tx.refId,
          refAction: tx.refAction,
          refName: tx.refName?.trim().slice(0, 120),
          noAccountImpact: tx.noAccountImpact === true ? true : undefined,
          exchangeRate:
            typeof tx.exchangeRate === 'number' && tx.exchangeRate > 0 ? tx.exchangeRate : undefined,
          linkedPairTxId: tx.linkedPairTxId,
          counterpartCurrency: isValidCurrencyCode(tx.counterpartCurrency)
            ? tx.counterpartCurrency
            : undefined,
          counterpartAmount:
            typeof tx.counterpartAmount === 'number' && tx.counterpartAmount > 0
              ? tx.counterpartAmount
              : undefined,
          createdAt: tx.createdAt,
          updatedAt: tx.updatedAt,
        }),
      })),
      ...nextDb.loans.map((loan) => ({
        ref: doc(db, 'users', uid, 'loans', loan.id),
        data: stripUndefined({
          ownerId: uid,
          counterparty: loan.counterparty.trim().slice(0, 100),
          direction: loan.direction,
          currency: loan.currency,
          amount: loan.amount,
          date: loan.date,
          dueDate: loan.dueDate,
          accountId: loan.accountId,
          notes: loan.notes?.trim().slice(0, 400),
          repayments: loan.repayments.slice(0, 100),
          createdAt: loan.createdAt,
          updatedAt: loan.updatedAt,
        }),
      })),
      ...nextDb.investments.map((inv) => ({
        ref: doc(db, 'users', uid, 'investments', inv.id),
        data: stripUndefined({
          ownerId: uid,
          name: inv.name.trim().slice(0, 100),
          organization: inv.organization.trim().slice(0, 100),
          category: inv.category.trim().slice(0, 60),
          currency: inv.currency,
          principalAmount: inv.principalAmount,
          date: inv.date,
          accountId: inv.accountId,
          notes: inv.notes?.trim().slice(0, 400),
          entries: inv.entries.slice(0, 100),
          createdAt: inv.createdAt,
          updatedAt: inv.updatedAt,
        }),
      })),
    ];

    for (let i = 0; i < writes.length; i += 400) {
      const batch = writeBatch(db);
      for (const item of writes.slice(i, i + 400)) {
        batch.set(item.ref, item.data);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, basePath);
  }
}
