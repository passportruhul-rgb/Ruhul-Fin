import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signOut,
  updatePassword,
  User,
} from 'firebase/auth';
import {
  BarChart3,
  Cloud,
  HandCoins,
  Home,
  LogOut,
  Moon,
  PlusCircle,
  ReceiptText,
  Settings,
  Smartphone,
  Sun,
  TrendingUp,
} from 'lucide-react';
import {
  Account,
  AppSettings,
  Category,
  Currency,
  FinanceDatabase,
  Investment,
  InvestmentEntry,
  Loan,
  LoanRepayment,
  NavTab,
  ToastNotice,
  Transaction,
  UnifiedEntryMode,
} from './types/finance';
import {
  applyOrderByIds,
  AutoBackupInterval,
  BackupExportResult,
  BackupMeta,
  clearCachedCloudDatabase,
  exportBackupFile,
  exportDatabaseToJson,
  generateId,
  getAccountOrderIds,
  getAutoBackupInterval,
  getCategoryOrderIds,
  getHiddenCategoryIds,
  getHomeRemittanceCurrency,
  getLastBackupAt,
  getLastBackupMeta,
  getStorageMode,
  isAutoBackupDue,
  loadOfflineDatabase,
  parseAndValidateBackup,
  readCachedCloudDatabase,
  saveAutoBackupRewrite,
  saveDatabase,
  saveLastBackupMeta,
  saveOfflineDatabase,
  setAccountOrderIds,
  setAutoBackupInterval,
  setCategoryOrderIds,
  setHiddenCategoryIds,
  setHomeRemittanceCurrency,
  setLastBackupAt,
  setStorageMode,
  shareBackupFile,
  StorageMode,
} from './db/repository';
import { createDefaultCategories, createEmptyDatabase, createSeedDatabase } from './db/seed';
import { auth, isOfflineFirestoreError } from './firebase/config';
import {
  deleteAccountFromCloud,
  deleteCategoryFromCloud,
  deleteInvestmentFromCloud,
  deleteLoanFromCloud,
  deleteTransactionFromCloud,
  ensureUserProfile,
  loadUserDatabase,
  replaceUserDatabaseInCloud,
  saveAccountToCloud,
  saveCategoryToCloud,
  saveInvestmentToCloud,
  saveLoanToCloud,
  saveSettingsToCloud,
  saveTransactionToCloud,
} from './firebase/cloudSync';
import {
  computeAllAccountBalances,
  computeCurrencySummary,
  formatMoney,
  getDownloadTimestamp,
  isRemittanceCategoryName,
  isVatFeeTx,
  roundMoney,
} from './utils/finance';
import { getEditLockMessage, isEditLockedForRecord } from './utils/editLock';
import { getActiveCurrencies, resolveVisibleOverviewCurrencies } from './utils/currencies';
import { translations } from './i18n/translations';
import { DashboardView } from './components/DashboardView';
import { PWAInstallButton } from './components/PWAInstallButton';
import type {
  RemittanceBridgePayload,
  UnifiedEntrySubmitPayload,
} from './components/TransactionFormView';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ToastStack } from './components/ToastStack';

function lazyWithRetry<T extends React.ComponentType<any>>(
  loader: () => Promise<{ default: T }>,
  key: string
) {
  return lazy(async () => {
    try {
      const mod = await loader();
      try {
        window.sessionStorage.removeItem(`rf_chunk_retry_${key}`);
      } catch {
        // Ignore storage errors
      }
      return mod;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isChunkError =
        msg.includes('Failed to fetch dynamically imported module') ||
        msg.includes('Importing a module script failed') ||
        msg.includes('Loading chunk');
      if (isChunkError) {
        try {
          const retried = window.sessionStorage.getItem(`rf_chunk_retry_${key}`);
          if (!retried) {
            window.sessionStorage.setItem(`rf_chunk_retry_${key}`, '1');
            window.location.reload();
            return new Promise<{ default: T }>(() => {});
          }
        } catch {
          // Ignore storage errors
        }
      }
      throw err;
    }
  });
}

const AuthScreen = lazyWithRetry(
  () => import('./components/AuthScreen').then((m) => ({ default: m.AuthScreen })),
  'auth'
);
const TransactionFormView = lazyWithRetry(
  () => import('./components/TransactionFormView').then((m) => ({ default: m.TransactionFormView })),
  'add'
);
const TransactionsListView = lazyWithRetry(
  () => import('./components/TransactionsListView').then((m) => ({ default: m.TransactionsListView })),
  'transactions'
);
const LoansView = lazyWithRetry(
  () => import('./components/LoansView').then((m) => ({ default: m.LoansView })),
  'loans'
);
const InvestmentsView = lazyWithRetry(
  () => import('./components/InvestmentsView').then((m) => ({ default: m.InvestmentsView })),
  'investments'
);
const ReportsView = lazyWithRetry(
  () => import('./components/ReportsView').then((m) => ({ default: m.ReportsView })),
  'reports'
);
const SettingsView = lazyWithRetry(
  () => import('./components/SettingsView').then((m) => ({ default: m.SettingsView })),
  'settings'
);

function ViewFallback({ label }: { label: string }) {
  return (
    <div className="flex min-h-[240px] items-center justify-center">
      <div className="flex flex-col items-center gap-2 text-neutral-400 dark:text-neutral-500">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
        <span className="text-xs font-medium">{label}</span>
      </div>
    </div>
  );
}

interface PendingConfirm {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
}

export default function App() {
  const [storageMode, setStorageModeState] = useState<StorageMode>(() => getStorageMode());
  const storageModeRef = useRef<StorageMode>(storageMode);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userDisplayName, setUserDisplayName] = useState('');
  const [cloudLoading, setCloudLoading] = useState(false);
  const [lastBackupAt, setLastBackupAtState] = useState<string | null>(() => getLastBackupAt());
  const [lastBackupMeta, setLastBackupMetaState] = useState<BackupMeta | null>(() =>
    getLastBackupMeta()
  );
  const [lastBackupExport, setLastBackupExport] = useState<BackupExportResult | null>(null);
  const [autoBackupInterval, setAutoBackupIntervalState] = useState<AutoBackupInterval>(() =>
    getAutoBackupInterval()
  );
  const [savedHomeRemitCurr, setSavedHomeRemitCurr] = useState<Currency | null>(() =>
    getHomeRemittanceCurrency()
  );
  const [hiddenCategoryIds, setHiddenCategoryIdsState] = useState<string[]>(() =>
    getHiddenCategoryIds()
  );
  const [accountOrderIds, setAccountOrderIdsState] = useState<string[]>(() =>
    getAccountOrderIds()
  );
  const [categoryOrderIds, setCategoryOrderIdsState] = useState<string[]>(() =>
    getCategoryOrderIds()
  );
  const autoBackupCheckedRef = useRef(false);

  const handleToggleHideCategory = (categoryId: string) => {
    setHiddenCategoryIdsState((prev) => {
      const next = prev.includes(categoryId)
        ? prev.filter((id) => id !== categoryId)
        : [...prev, categoryId];
      setHiddenCategoryIds(next);
      return next;
    });
  };

  const cachedCloudRef = useRef<FinanceDatabase | null>(null);
  if (cachedCloudRef.current === null && getStorageMode() === 'cloud') {
    cachedCloudRef.current = readCachedCloudDatabase();
  }
  const hasCachedCloud = Boolean(cachedCloudRef.current);

  const [db, setDb] = useState<FinanceDatabase>(() => {
    if (getStorageMode() === 'offline') {
      return loadOfflineDatabase('light', 'en');
    }
    return cachedCloudRef.current ?? createEmptyDatabase('light');
  });
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [formInitialMode, setFormInitialMode] = useState<UnifiedEntryMode>('expense');
  const [formInitialRefId, setFormInitialRefId] = useState<string | undefined>(undefined);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);

  const syncUser = storageMode === 'cloud' ? user : null;
  const canOperate = storageMode === 'offline' || Boolean(user);
  const t = translations[db.settings.language];

  const effectiveAccountOrderIds =
    db.settings.accountOrderIds && db.settings.accountOrderIds.length > 0
      ? db.settings.accountOrderIds
      : accountOrderIds;

  const effectiveCategoryOrderIds =
    db.settings.categoryOrderIds && db.settings.categoryOrderIds.length > 0
      ? db.settings.categoryOrderIds
      : categoryOrderIds;

  const orderedAccounts = useMemo(
    () => applyOrderByIds(db.accounts, effectiveAccountOrderIds),
    [db.accounts, effectiveAccountOrderIds]
  );

  const orderedCategories = useMemo(
    () => applyOrderByIds(db.categories, effectiveCategoryOrderIds),
    [db.categories, effectiveCategoryOrderIds]
  );

  const handleReorderAccounts = (nextIds: string[]) => {
    setAccountOrderIdsState(nextIds);
    setAccountOrderIds(nextIds);
    handleUpdateSettings({ accountOrderIds: nextIds });
  };

  const handleReorderCategories = (nextVisibleIds: string[], type: 'income' | 'expense') => {
    const otherIds = orderedCategories
      .filter((c) => !(c.type === type && !isRemittanceCategoryName(c.name)))
      .map((c) => c.id);
    const nextAllIds =
      type === 'expense'
        ? [...nextVisibleIds, ...otherIds]
        : [...otherIds, ...nextVisibleIds];
    setCategoryOrderIdsState(nextAllIds);
    setCategoryOrderIds(nextAllIds);
    handleUpdateSettings({ categoryOrderIds: nextAllIds });
  };

  const handleMoveAccount = (accountId: string, direction: 'up' | 'down') => {
    const ids = orderedAccounts.map((a) => a.id);
    const idx = ids.indexOf(accountId);
    if (idx === -1) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= ids.length) return;
    const next = [...ids];
    [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
    handleReorderAccounts(next);
  };

  const handleMoveCategory = (
    categoryId: string,
    type: 'income' | 'expense',
    direction: 'up' | 'down'
  ) => {
    const visibleTypeIds = orderedCategories
      .filter((c) => c.type === type && !isRemittanceCategoryName(c.name))
      .map((c) => c.id);
    const idx = visibleTypeIds.indexOf(categoryId);
    if (idx === -1) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= visibleTypeIds.length) return;
    const nextVisibleIds = [...visibleTypeIds];
    [nextVisibleIds[idx], nextVisibleIds[swapIdx]] = [nextVisibleIds[swapIdx], nextVisibleIds[idx]];
    handleReorderCategories(nextVisibleIds, type);
  };

  useEffect(() => {
    storageModeRef.current = storageMode;
  }, [storageMode]);

  const loadCloudWorkspace = async (nextUser: User, silent = false) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      if (!silent) {
        setCloudLoading(false);
        notify(
          db.settings.language === 'bn'
            ? 'ইন্টারনেট সংযোগ নেই — সংরক্ষিত লোকাল ডেটা দেখানো হচ্ছে।'
            : 'No internet connection — showing saved local data.',
          'info'
        );
      }
      return;
    }
    if (!silent) setCloudLoading(true);
    try {
      const profile = await ensureUserProfile(
        nextUser.uid,
        nextUser.displayName || nextUser.email?.split('@')[0] || 'User',
        nextUser.email || ''
      );
      setUserDisplayName(profile.username);
      const remoteDb = await loadUserDatabase(nextUser.uid, db.settings.theme);
      // Ensure new default loan/investment categories exist for older user accounts
      const existingCatNames = new Set(remoteDb.categories.map((c) => c.name.trim().toLowerCase()));
      const missingDefaults = createDefaultCategories().filter(
        (dc) => !existingCatNames.has(dc.name.trim().toLowerCase())
      );
      if (missingDefaults.length > 0) {
        remoteDb.categories = [...remoteDb.categories, ...missingDefaults];
        for (const cat of missingDefaults) {
          void saveCategoryToCloud(nextUser.uid, cat);
        }
      }
      if (storageModeRef.current === 'cloud') {
        if (remoteDb.settings.accountOrderIds?.length) {
          setAccountOrderIdsState(remoteDb.settings.accountOrderIds);
          setAccountOrderIds(remoteDb.settings.accountOrderIds);
        }
        if (remoteDb.settings.categoryOrderIds?.length) {
          setCategoryOrderIdsState(remoteDb.settings.categoryOrderIds);
          setCategoryOrderIds(remoteDb.settings.categoryOrderIds);
        }
        setDb(remoteDb);
      }
    } catch (err) {
      if (isOfflineFirestoreError(err)) {
        console.warn('Cloud backend temporarily unreachable; continuing with cached data.');
        if (hasCachedCloud || cachedCloudRef.current) {
          notify(
            db.settings.language === 'bn'
              ? 'ক্লাউড সার্ভারের সাথে সংযোগ হয়নি — সংরক্ষিত ডেটা দেখানো হচ্ছে।'
              : 'Cloud temporarily unreachable — showing saved local copy.',
            'info'
          );
        } else {
          notify(
            db.settings.language === 'bn'
              ? 'সার্ভারের সাথে সংযোগ হয়নি। ইন্টারনেট চেক করে আবার চেষ্টা করুন।'
              : 'Could not reach cloud server. Please check your connection and try again.',
            'error'
          );
        }
      } else {
        console.error('Failed to load user workspace:', err);
        notify('Could not sync cloud data. Please check connection and try again.', 'error');
      }
    } finally {
      setCloudLoading(false);
    }
  };

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setUserDisplayName('');
        if (storageModeRef.current === 'cloud') {
          clearCachedCloudDatabase();
          cachedCloudRef.current = null;
          setDb((prev) => createEmptyDatabase(prev.settings.theme));
        }
        setCloudLoading(false);
        return;
      }

      // Never overwrite Offline / Local Mode records with cloud data
      if (storageModeRef.current === 'offline') {
        setCloudLoading(false);
        return;
      }

      // Sync silently when local cache already rendered the UI immediately
      await loadCloudWorkspace(nextUser, hasCachedCloud);
    });
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Automatically re-sync cloud workspace when connectivity returns
  useEffect(() => {
    const handleOnline = () => {
      if (storageModeRef.current === 'cloud' && auth.currentUser) {
        void loadCloudWorkspace(auth.currentUser, true);
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced persist of Offline DB or Cloud cache mirror (keeps typing/taps snappy on large ledgers)
  const pendingPersistRef = useRef<{ db: FinanceDatabase; mode: StorageMode; hasUser: boolean } | null>(null);
  useEffect(() => {
    if (storageMode !== 'offline' && !user) return;
    pendingPersistRef.current = { db, mode: storageMode, hasUser: Boolean(user) };
    const timer = window.setTimeout(() => {
      const pending = pendingPersistRef.current;
      if (!pending) return;
      pendingPersistRef.current = null;
      if (pending.mode === 'offline') saveOfflineDatabase(pending.db);
      else if (pending.hasUser) saveDatabase(pending.db);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [db, user, storageMode]);

  useEffect(() => {
    const flush = () => {
      const pending = pendingPersistRef.current;
      if (!pending) return;
      pendingPersistRef.current = null;
      if (pending.mode === 'offline') saveOfflineDatabase(pending.db);
      else if (pending.hasUser) saveDatabase(pending.db);
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, []);

  // Sync Tailwind v4 dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (db.settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [db.settings.theme]);

  // Optional scheduled auto-backup rewrite (single fixed file, no surprise popup)
  useEffect(() => {
    if (autoBackupInterval === 'off') return;
    if (storageMode === 'cloud' && (!authReady || !user || cloudLoading)) return;
    if (autoBackupCheckedRef.current) return;
    if (!isAutoBackupDue(autoBackupInterval, lastBackupAt)) return;

    autoBackupCheckedRef.current = true;
    void (async () => {
      try {
        const json = exportDatabaseToJson(db);
        const result = await saveAutoBackupRewrite(json);
        const now = new Date().toISOString();
        setLastBackupAt(now);
        setLastBackupAtState(now);
        setLastBackupExport(result);
        const nextMeta: BackupMeta = {
          location: result.location,
          folder: result.folder,
          filename: result.filename,
          target: 'auto',
          savedToDrive: lastBackupMeta?.savedToDrive,
          driveEmail: lastBackupMeta?.driveEmail,
          driveFolder: lastBackupMeta?.driveFolder,
        };
        saveLastBackupMeta(nextMeta);
        setLastBackupMetaState(nextMeta);
        notify(
          db.settings.language === 'bn'
            ? `অটো ব্যাকাপ আপডেট হয়েছে: ${result.filename}`
            : `Auto-backup updated: ${result.filename}`,
          'info'
        );
      } catch {
        // Ignore background auto-backup write failures silently
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoBackupInterval, storageMode, authReady, user, cloudLoading]);

  const notify = (message: string, tone: ToastNotice['tone'] = 'success') => {
    const id = generateId('toast');
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  };

  const accountBalances = useMemo(
    () => computeAllAccountBalances(db.accounts, db.transactions),
    [db.accounts, db.transactions]
  );

  const activeCurrencies = useMemo(
    () =>
      getActiveCurrencies({
        accounts: db.accounts,
        transactions: db.transactions,
        loans: db.loans,
        investments: db.investments,
        defaultCurrency: db.settings.defaultCurrency,
        extraCurrencies: db.settings.overviewCurrencies,
      }),
    [db.accounts, db.transactions, db.loans, db.investments, db.settings.defaultCurrency, db.settings.overviewCurrencies]
  );

  const effectiveHomeRemitCurrency: Currency = useMemo(() => {
    if (savedHomeRemitCurr) return savedHomeRemitCurr;
    return activeCurrencies.find((c) => c !== 'BDT') ?? activeCurrencies[0] ?? 'SAR';
  }, [savedHomeRemitCurr, activeCurrencies]);

  const handleChangeHomeRemitCurrency = (curr: Currency) => {
    setSavedHomeRemitCurr(curr);
    setHomeRemittanceCurrency(curr);
  };

  const sidebarBalances = useMemo(() => {
    const visible = resolveVisibleOverviewCurrencies(
      activeCurrencies,
      db.settings.overviewCurrencies,
      db.settings.overviewMaxCurrencies
    );
    return visible.map((curr) => ({
      curr,
      balance: computeCurrencySummary(curr, db.accounts, db.transactions).balance,
    }));
  }, [activeCurrencies, db.settings.overviewCurrencies, db.settings.overviewMaxCurrencies, db.accounts, db.transactions]);

  const transactionCountByAccount = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const tx of db.transactions) {
      counts[tx.accountId] = (counts[tx.accountId] ?? 0) + 1;
      if (tx.toAccountId) {
        counts[tx.toAccountId] = (counts[tx.toAccountId] ?? 0) + 1;
      }
    }
    return counts;
  }, [db.transactions]);

  // Navigation helpers
  const navigateTo = (tab: NavTab) => {
    if (tab !== 'add') {
      setEditingTx(null);
      setFormInitialRefId(undefined);
    }
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleOpenUnifiedAdd = (mode: UnifiedEntryMode, refId?: string) => {
    setEditingTx(null);
    setFormInitialMode(mode);
    setFormInitialRefId(refId);
    setActiveTab('add');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const isLockedGuard = (createdAt: string | undefined, date: string | undefined): boolean => {
    if (isEditLockedForRecord(createdAt, date, db.settings.editLockEnabled)) {
      notify(getEditLockMessage(db.settings.language === 'bn'), 'info');
      return true;
    }
    return false;
  };

  const handleEditTransaction = (tx: Transaction) => {
    if (isLockedGuard(tx.createdAt, tx.date)) return;
    if (tx.linkedPairTxId) {
      const pairedTx = db.transactions.find((item) => item.id === tx.linkedPairTxId);
      if (pairedTx && isLockedGuard(pairedTx.createdAt, pairedTx.date)) return;
    }
    setEditingTx(tx);
    setFormInitialMode(tx.linkedPairTxId ? 'remittance' : tx.type);
    setFormInitialRefId(undefined);
    setActiveTab('add');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleVerifyAccountPassword = async (password: string): Promise<boolean> => {
    if (!user?.email) return false;
    try {
      const cred = EmailAuthProvider.credential(user.email, password);
      await reauthenticateWithCredential(user, cred);
      return true;
    } catch {
      return false;
    }
  };

  // Auth actions
  const handleSendPasswordReset = async () => {
    if (!user?.email) {
      notify('No email address found for this account.', 'error');
      return;
    }
    try {
      await sendPasswordResetEmail(auth, user.email);
      notify(
        db.settings.language === 'bn'
          ? `${user.email} ঠিকানায় পাসওয়ার্ড রিসেট লিংক পাঠানো হয়েছে।`
          : `Password reset email sent to ${user.email}. Check your Gmail Inbox or Spam.`,
        'success'
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Could not send password reset email.',
        'error'
      );
    }
  };

  const handleUpdateAccountPassword = async (newPassword: string): Promise<string | null> => {
    if (!auth.currentUser) {
      return db.settings.language === 'bn'
        ? 'প্রথমে মূল অ্যাকাউন্টে লগইন করুন।'
        : 'Please sign in to your main account first.';
    }
    try {
      await updatePassword(auth.currentUser, newPassword);
      notify(
        db.settings.language === 'bn'
          ? 'মূল আইডির পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে।'
          : 'Main ID login password updated successfully.',
        'success'
      );
      return null;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/requires-recent-login') {
        return db.settings.language === 'bn'
          ? 'নিরাপত্তার কারণে একবার লগআউট করে আবার লগইন করুন অথবা নিচের "Firebase রিসেট লিংক পাঠান" বাটন ব্যবহার করুন।'
          : 'For security, sign out and back in once, or use the Firebase Reset Link button below.';
      }
      return err instanceof Error
        ? err.message
        : db.settings.language === 'bn'
          ? 'পাসওয়ার্ড আপডেট করা যায়নি।'
          : 'Could not update password.';
    }
  };

  const handleSignOut = () => {
    setPendingConfirm({
      title: db.settings.language === 'bn' ? 'লগআউট' : 'Sign Out',
      description:
        db.settings.language === 'bn'
          ? 'আপনি কি নিশ্চিতভাবে লগআউট করতে চান?'
          : 'Sign out of Ruhul Finance? Your data stays safely saved in your account.',
      confirmLabel: db.settings.language === 'bn' ? 'লগআউট' : 'Sign Out',
      onConfirm: async () => {
        setPendingConfirm(null);
        pendingPersistRef.current = null;
        clearCachedCloudDatabase();
        cachedCloudRef.current = null;
        await signOut(auth);
        setDb(createEmptyDatabase(db.settings.theme));
        setActiveTab('home');
        setEditingTx(null);
      },
    });
  };

  // Mode switching (Offline / Cloud)
  const handleEnterOfflineMode = () => {
    storageModeRef.current = 'offline';
    setStorageMode('offline');
    setStorageModeState('offline');
    const localDb = loadOfflineDatabase(db.settings.theme, db.settings.language);
    setDb(localDb);
    setEditingTx(null);
    setActiveTab('home');
    notify(
      localDb.settings.language === 'bn'
        ? 'অফলাইন মোড চালু হয়েছে। সব ডাটা আপনার ফোনেই সেভ থাকবে।'
        : 'Offline Mode active. All data is saved safely on your phone.',
      'success'
    );
  };

  const handleSwitchToCloud = () => {
    storageModeRef.current = 'cloud';
    setStorageMode('cloud');
    setStorageModeState('cloud');
    setEditingTx(null);
    if (user) {
      void loadCloudWorkspace(user);
    }
  };

  // Transactions CRUD
  const handleSaveTransaction = (
    payload: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>,
    editingId?: string
  ) => {
    if (!canOperate) return;
    const now = new Date().toISOString();
    if (editingId) {
      const existing = db.transactions.find((tItem) => tItem.id === editingId);
      if (!existing) return;
      if (isLockedGuard(existing.createdAt, existing.date)) return;
      const updated: Transaction = { ...existing, ...payload, updatedAt: now };
      setDb((prev) => ({
        ...prev,
        transactions: prev.transactions.map((tx) => (tx.id === editingId ? updated : tx)),
      }));
      setEditingTx(null);
      if (syncUser) void saveTransactionToCloud(syncUser.uid, updated);
      notify(t.messages.txUpdated, 'success');
    } else {
      const next: Transaction = {
        ...payload,
        id: generateId('tx'),
        createdAt: now,
        updatedAt: now,
      };
      setDb((prev) => ({
        ...prev,
        transactions: [next, ...prev.transactions],
      }));
      if (syncUser) void saveTransactionToCloud(syncUser.uid, next);
      notify(t.messages.txSaved, 'success');
    }
  };

  // Same-currency transfer with optional standalone fee / VAT-Tax expense (no linkedPairTxId so it is never counted as remittance)
  const handleSaveTransferWithFee = (payload: {
    transfer: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>;
    feeExpense: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>;
  }) => {
    if (!canOperate) return;
    const now = new Date().toISOString();
    const transferTx: Transaction = {
      ...payload.transfer,
      id: generateId('tx'),
      createdAt: now,
      updatedAt: now,
    };
    const feeTx: Transaction = {
      ...payload.feeExpense,
      id: generateId('tx'),
      createdAt: now,
      updatedAt: now,
    };
    setDb((prev) => ({
      ...prev,
      transactions: [feeTx, transferTx, ...prev.transactions],
    }));
    if (syncUser) {
      void saveTransactionToCloud(syncUser.uid, transferTx);
      void saveTransactionToCloud(syncUser.uid, feeTx);
    }
    const isBn = db.settings.language === 'bn';
    notify(
      isBn
        ? `ট্রান্সফার (${transferTx.amount.toLocaleString()} ${transferTx.currency}) এবং ফি/ভ্যাট (${feeTx.amount.toLocaleString()} ${feeTx.currency}) সেভ হয়েছে।`
        : `Saved transfer (${transferTx.amount.toLocaleString()} ${transferTx.currency}) and fee/VAT (${feeTx.amount.toLocaleString()} ${feeTx.currency}).`,
      'success'
    );
  };

  // Linked Cross-Currency Remittance Pair (independent currencies, per-transaction rate)
  const handleSaveRemittancePair = (payload: RemittanceBridgePayload) => {
    if (!canOperate) return;
    if (payload.fromAmount <= 0 || payload.toAmount <= 0) return;

    const now = new Date().toISOString();
    const rate = Math.round((payload.toAmount / payload.fromAmount) * 10000) / 10000;
    const fromTxId = generateId('tx');
    const toTxId = generateId('tx');

    const fromAcc = db.accounts.find((a) => a.id === payload.fromAccountId);
    const toAcc = db.accounts.find((a) => a.id === payload.toAccountId);

    const baseDesc =
      payload.description.trim() ||
      (fromAcc ? `Remittance from ${fromAcc.name}` : 'Remittance');

    const fromTx: Transaction = {
      id: fromTxId,
      type: 'expense',
      date: payload.date,
      currency: payload.fromCurrency,
      accountId: payload.fromAccountId,
      categoryId: payload.fromCategoryId,
      amount: payload.fromAmount,
      description: baseDesc,
      notes: payload.notes,
      exchangeRate: rate,
      linkedPairTxId: toTxId,
      counterpartCurrency: payload.toCurrency,
      counterpartAmount: payload.toAmount,
      createdAt: now,
      updatedAt: now,
    };

    const toTx: Transaction = {
      id: toTxId,
      type: 'income',
      date: payload.date,
      currency: payload.toCurrency,
      accountId: payload.toAccountId,
      amount: payload.toAmount,
      description: baseDesc,
      notes: payload.notes,
      exchangeRate: rate,
      linkedPairTxId: fromTxId,
      counterpartCurrency: payload.fromCurrency,
      counterpartAmount: payload.fromAmount,
      createdAt: now,
      updatedAt: now,
    };

    setDb((prev) => ({
      ...prev,
      transactions: [toTx, fromTx, ...prev.transactions],
    }));
    if (syncUser) {
      void saveTransactionToCloud(syncUser.uid, fromTx);
      void saveTransactionToCloud(syncUser.uid, toTx);
    }
    notify(
      db.settings.language === 'bn'
        ? `${formatMoney(payload.fromAmount, payload.fromCurrency, db.settings.currencyDisplay)} → ${formatMoney(payload.toAmount, payload.toCurrency, db.settings.currencyDisplay)} (${toAcc?.name ?? payload.toCurrency}) · রেট: ${rate}`
        : `Saved! ${formatMoney(payload.fromAmount, payload.fromCurrency, db.settings.currencyDisplay)} → ${formatMoney(payload.toAmount, payload.toCurrency, db.settings.currencyDisplay)} (${toAcc?.name ?? payload.toCurrency}) · Rate: ${rate}`,
      'success'
    );
  };

  // Update BOTH legs of a linked Cross-Currency Remittance pair atomically
  const handleUpdateRemittancePair = (payload: {
    fromTxId: string;
    toTxId: string;
    date: string;
    fromCurrency: Currency;
    fromAccountId: string;
    fromAmount: number;
    toCurrency: Currency;
    toAccountId: string;
    toAmount: number;
    description: string;
    notes?: string;
  }) => {
    if (!canOperate) return;
    if (payload.fromAmount <= 0 || payload.toAmount <= 0) return;
    const existingFrom = db.transactions.find((item) => item.id === payload.fromTxId);
    const existingTo = db.transactions.find((item) => item.id === payload.toTxId);
    if (!existingFrom || !existingTo) return;
    if (
      isLockedGuard(existingFrom.createdAt, existingFrom.date) ||
      isLockedGuard(existingTo.createdAt, existingTo.date)
    ) {
      return;
    }

    const now = new Date().toISOString();
    const rate = Math.round((payload.toAmount / payload.fromAmount) * 10000) / 10000;
    const fromAcc = db.accounts.find((a) => a.id === payload.fromAccountId);
    const toAcc = db.accounts.find((a) => a.id === payload.toAccountId);
    const baseDesc =
      payload.description.trim() ||
      (fromAcc ? `Remittance (${fromAcc.name} → ${toAcc?.name ?? payload.toCurrency})` : 'Remittance');

    const updatedFrom: Transaction = {
      ...existingFrom,
      type: 'expense',
      date: payload.date,
      currency: payload.fromCurrency,
      accountId: payload.fromAccountId,
      amount: payload.fromAmount,
      description: baseDesc,
      notes: payload.notes,
      exchangeRate: rate,
      linkedPairTxId: existingTo.id,
      counterpartCurrency: payload.toCurrency,
      counterpartAmount: payload.toAmount,
      updatedAt: now,
    };

    const updatedTo: Transaction = {
      ...existingTo,
      type: 'income',
      date: payload.date,
      currency: payload.toCurrency,
      accountId: payload.toAccountId,
      amount: payload.toAmount,
      description: baseDesc,
      notes: payload.notes,
      exchangeRate: rate,
      linkedPairTxId: existingFrom.id,
      counterpartCurrency: payload.fromCurrency,
      counterpartAmount: payload.fromAmount,
      updatedAt: now,
    };

    setDb((prev) => ({
      ...prev,
      transactions: prev.transactions.map((item) =>
        item.id === updatedFrom.id
          ? updatedFrom
          : item.id === updatedTo.id
            ? updatedTo
            : item
      ),
    }));
    if (syncUser) {
      void saveTransactionToCloud(syncUser.uid, updatedFrom);
      void saveTransactionToCloud(syncUser.uid, updatedTo);
    }
    setEditingTx(null);
    notify(
      db.settings.language === 'bn'
        ? `রেমিট্যান্সের প্রেরক ও প্রাপক উভয় তথ্য আপডেট হয়েছে (রেট: ${rate})।`
        : `Updated both remittance sender & receiver entries (Rate: ${rate}).`,
      'success'
    );
  };

  // Update a Transfer and atomically update/create/remove its linked VAT/Fee expense
  const handleUpdateTransferWithFee = (payload: {
    transferId: string;
    existingFeeTxId?: string;
    transfer: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>;
    feeExpense?: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'> | null;
  }) => {
    if (!canOperate) return;
    const existingTransfer = db.transactions.find((item) => item.id === payload.transferId);
    if (!existingTransfer) return;
    if (isLockedGuard(existingTransfer.createdAt, existingTransfer.date)) return;

    const now = new Date().toISOString();
    const updatedTransfer: Transaction = {
      ...existingTransfer,
      ...payload.transfer,
      updatedAt: now,
    };

    const existingFee = payload.existingFeeTxId
      ? db.transactions.find((item) => item.id === payload.existingFeeTxId)
      : undefined;

    let feeToSave: Transaction | null = null;
    let feeToDeleteId: string | null = null;

    if (payload.feeExpense && payload.feeExpense.amount > 0) {
      if (existingFee) {
        feeToSave = {
          ...existingFee,
          ...payload.feeExpense,
          updatedAt: now,
        };
      } else {
        feeToSave = {
          ...payload.feeExpense,
          id: generateId('tx'),
          createdAt: now,
          updatedAt: now,
        };
      }
    } else if (existingFee) {
      feeToDeleteId = existingFee.id;
    }

    setDb((prev) => {
      let nextTxs = prev.transactions.map((item) =>
        item.id === updatedTransfer.id ? updatedTransfer : item
      );
      if (feeToDeleteId) {
        nextTxs = nextTxs.filter((item) => item.id !== feeToDeleteId);
      } else if (feeToSave) {
        const exists = nextTxs.some((item) => item.id === feeToSave!.id);
        nextTxs = exists
          ? nextTxs.map((item) => (item.id === feeToSave!.id ? feeToSave! : item))
          : [feeToSave, ...nextTxs];
      }
      return { ...prev, transactions: nextTxs };
    });

    if (syncUser) {
      void saveTransactionToCloud(syncUser.uid, updatedTransfer);
      if (feeToSave) void saveTransactionToCloud(syncUser.uid, feeToSave);
      if (feeToDeleteId) void deleteTransactionFromCloud(syncUser.uid, feeToDeleteId);
    }

    setEditingTx(null);
    const isBn = db.settings.language === 'bn';
    notify(
      isBn
        ? feeToSave
          ? `ট্রান্সফার ও ভ্যাট/ফি (${feeToSave.amount.toLocaleString()} ${feeToSave.currency}) উভয়ই আপডেট হয়েছে।`
          : 'ট্রান্সফার আপডেট হয়েছে।'
        : feeToSave
          ? `Updated transfer and fee/VAT (${feeToSave.amount.toLocaleString()} ${feeToSave.currency}).`
          : 'Transfer updated.',
      'success'
    );
  };

  // Unified Single-Entry Auto-Sync Handler (Loans & Investments)
  const handleSaveUnifiedEntry = (payload: UnifiedEntrySubmitPayload) => {
    if (!canOperate) return;
    const now = new Date().toISOString();
    const txId = generateId('tx');

    // Loan Given / Loan Taken (create new or add more to existing loan)
    if (payload.mode === 'loan_given' || payload.mode === 'loan_taken') {
      const isGiven = payload.mode === 'loan_given';
      const direction = isGiven ? 'given' : 'taken';
      const existingLoan =
        payload.refId && payload.refId !== '__new__'
          ? db.loans.find((l) => l.id === payload.refId)
          : undefined;

      let targetLoan: Loan;
      let isNewLoan = false;
      if (existingLoan) {
        targetLoan = {
          ...existingLoan,
          amount: Math.round((existingLoan.amount + payload.amount) * 100) / 100,
          updatedAt: now,
        };
      } else {
        isNewLoan = true;
        targetLoan = {
          id: generateId('loan'),
          counterparty: payload.refName || 'Borrower',
          direction,
          currency: payload.currency,
          amount: payload.amount,
          date: payload.date,
          dueDate: payload.dueDate,
          accountId: payload.accountId,
          notes: payload.notes,
          repayments: [],
          createdAt: now,
          updatedAt: now,
        };
      }

      const tx: Transaction = {
        id: txId,
        type: isGiven ? 'expense' : 'income',
        date: payload.date,
        currency: payload.currency,
        accountId: payload.accountId,
        categoryId: payload.categoryId,
        amount: payload.amount,
        description: payload.description,
        notes: payload.notes,
        refType: 'loan',
        refId: targetLoan.id,
        refAction: payload.mode,
        refName: targetLoan.counterparty,
        createdAt: now,
        updatedAt: now,
      };

      setDb((prev) => ({
        ...prev,
        transactions: [tx, ...prev.transactions],
        loans: isNewLoan
          ? [targetLoan, ...prev.loans]
          : prev.loans.map((l) => (l.id === targetLoan.id ? targetLoan : l)),
      }));
      if (syncUser) {
        void saveLoanToCloud(syncUser.uid, targetLoan);
        void saveTransactionToCloud(syncUser.uid, tx);
      }
      notify(
        db.settings.language === 'bn'
          ? `একাউন্ট ও ঋণ পেজে "${targetLoan.counterparty}" অটো আপডেট হয়েছে।`
          : `Saved! Account and Loans page updated for "${targetLoan.counterparty}".`,
        'success'
      );
      return;
    }

    // Loan Repayment
    if (payload.mode === 'loan_repay') {
      const loan = db.loans.find((l) => l.id === payload.refId);
      if (!loan) return;
      const isGiven = loan.direction === 'given';

      const tx: Transaction = {
        id: txId,
        type: isGiven ? 'income' : 'expense',
        date: payload.date,
        currency: loan.currency,
        accountId: payload.accountId,
        categoryId: payload.categoryId,
        amount: payload.amount,
        description: payload.description,
        notes: payload.notes,
        refType: 'loan',
        refId: loan.id,
        refAction: isGiven ? 'loan_repay_received' : 'loan_repay_paid',
        refName: loan.counterparty,
        createdAt: now,
        updatedAt: now,
      };

      const rep: LoanRepayment = {
        id: generateId('rep'),
        date: payload.date,
        amount: payload.amount,
        accountId: payload.accountId,
        notes: payload.notes,
        linkedTransactionId: tx.id,
        createdAt: now,
      };

      const updatedLoan: Loan = {
        ...loan,
        repayments: [...loan.repayments, rep],
        updatedAt: now,
      };

      setDb((prev) => ({
        ...prev,
        transactions: [tx, ...prev.transactions],
        loans: prev.loans.map((l) => (l.id === loan.id ? updatedLoan : l)),
      }));
      if (syncUser) {
        void saveLoanToCloud(syncUser.uid, updatedLoan);
        void saveTransactionToCloud(syncUser.uid, tx);
      }
      notify(
        db.settings.language === 'bn'
          ? `ঋণ পরিশোধ ও একাউন্ট ব্যালেন্স অটো আপডেট হয়েছে।`
          : `Repayment recorded! Account and Loan balance updated.`,
        'success'
      );
      return;
    }

    // Investment Principal (new investment or add more capital)
    if (payload.mode === 'inv_principal') {
      const existingInv =
        payload.refId && payload.refId !== '__new__'
          ? db.investments.find((i) => i.id === payload.refId)
          : undefined;

      let targetInv: Investment;
      let isNewInv = false;
      if (existingInv) {
        targetInv = {
          ...existingInv,
          principalAmount: Math.round((existingInv.principalAmount + payload.amount) * 100) / 100,
          updatedAt: now,
        };
      } else {
        isNewInv = true;
        targetInv = {
          id: generateId('inv'),
          name: payload.refName || 'Investment',
          organization: payload.organization || 'Independent',
          category: payload.investmentCategory || 'Business',
          currency: payload.currency,
          principalAmount: payload.amount,
          date: payload.date,
          accountId: payload.accountId,
          notes: payload.notes,
          entries: [],
          createdAt: now,
          updatedAt: now,
        };
      }

      const tx: Transaction = {
        id: txId,
        type: 'expense',
        date: payload.date,
        currency: payload.currency,
        accountId: payload.accountId,
        categoryId: payload.categoryId,
        amount: payload.amount,
        description: payload.description,
        notes: payload.notes,
        refType: 'investment',
        refId: targetInv.id,
        refAction: 'inv_principal',
        refName: targetInv.name,
        createdAt: now,
        updatedAt: now,
      };

      setDb((prev) => ({
        ...prev,
        transactions: [tx, ...prev.transactions],
        investments: isNewInv
          ? [targetInv, ...prev.investments]
          : prev.investments.map((i) => (i.id === targetInv.id ? targetInv : i)),
      }));
      if (syncUser) {
        void saveInvestmentToCloud(syncUser.uid, targetInv);
        void saveTransactionToCloud(syncUser.uid, tx);
      }
      notify(
        db.settings.language === 'bn'
          ? `বিনিয়োগ ও একাউন্ট ব্যালেন্স "${targetInv.name}"-এ অটো যুক্ত হয়েছে।`
          : `Investment saved! Account and Investments page updated for "${targetInv.name}".`,
        'success'
      );
      return;
    }

    // Investment Return / Profit / Loss
    if (
      payload.mode === 'inv_return' ||
      payload.mode === 'inv_profit' ||
      payload.mode === 'inv_loss'
    ) {
      const inv = db.investments.find((i) => i.id === payload.refId);
      if (!inv) return;

      const entryType: InvestmentEntry['type'] =
        payload.mode === 'inv_return'
          ? 'principal_return'
          : payload.mode === 'inv_profit'
            ? 'profit'
            : 'loss';

      const tx: Transaction = {
        id: txId,
        type: payload.mode === 'inv_loss' ? 'expense' : 'income',
        date: payload.date,
        currency: inv.currency,
        accountId: payload.accountId,
        categoryId: payload.categoryId,
        amount: payload.amount,
        description: payload.description,
        notes: payload.notes,
        refType: 'investment',
        refId: inv.id,
        refAction: payload.mode,
        refName: inv.name,
        noAccountImpact: payload.mode === 'inv_loss' && payload.noAccountImpact ? true : undefined,
        createdAt: now,
        updatedAt: now,
      };

      const entry: InvestmentEntry = {
        id: generateId('inv-ent'),
        type: entryType,
        date: payload.date,
        amount: payload.amount,
        accountId: payload.noAccountImpact ? undefined : payload.accountId,
        notes: payload.notes,
        linkedTransactionId: tx.id,
        createdAt: now,
      };

      const updatedInv: Investment = {
        ...inv,
        entries: [...inv.entries, entry],
        updatedAt: now,
      };

      setDb((prev) => ({
        ...prev,
        transactions: [tx, ...prev.transactions],
        investments: prev.investments.map((i) => (i.id === inv.id ? updatedInv : i)),
      }));
      if (syncUser) {
        void saveInvestmentToCloud(syncUser.uid, updatedInv);
        void saveTransactionToCloud(syncUser.uid, tx);
      }
      notify(
        db.settings.language === 'bn'
          ? `"${inv.name}"-এর ${payload.mode === 'inv_profit' ? 'লাভ' : payload.mode === 'inv_loss' ? 'লস' : 'মূলধন ফেরত'} অটো আপডেট হয়েছে।`
          : `Saved! "${inv.name}" updated automatically.`,
        'success'
      );
    }
  };

  const handleDeleteTransaction = (tx: Transaction) => {
    if (!canOperate) return;
    if (isLockedGuard(tx.createdAt, tx.date)) return;
    const pairedTx = tx.linkedPairTxId
      ? db.transactions.find((item) => item.id === tx.linkedPairTxId)
      : undefined;
    if (pairedTx && isLockedGuard(pairedTx.createdAt, pairedTx.date)) return;
    const deleteIds = new Set<string>([tx.id]);
    if (pairedTx) deleteIds.add(pairedTx.id);

    const confirmDescription = pairedTx
      ? db.settings.language === 'bn'
        ? `"${tx.description}" (${formatMoney(tx.amount, tx.currency, db.settings.currencyDisplay)}) এবং এর সাথে যুক্ত রেমিট্যান্স লেনদেন (${formatMoney(pairedTx.amount, pairedTx.currency, db.settings.currencyDisplay)}) একসাথে মুছে ফেলা হবে।`
        : `Delete "${tx.description}" (${formatMoney(tx.amount, tx.currency, db.settings.currencyDisplay)}) and its linked remittance entry (${formatMoney(pairedTx.amount, pairedTx.currency, db.settings.currencyDisplay)})? Both account balances will recalculate automatically.`
      : `Delete "${tx.description}" (${formatMoney(tx.amount, tx.currency, db.settings.currencyDisplay)})? Account balances and linked Loan/Investment totals will recalculate automatically.`;

    setPendingConfirm({
      title: t.actions.delete,
      description: confirmDescription,
      confirmLabel: t.actions.delete,
      destructive: true,
      onConfirm: () => {
        const now = new Date().toISOString();
        let updatedLoans = db.loans;
        let updatedInvestments = db.investments;
        let cloudLoanToSave: Loan | null = null;
        let cloudLoanToDelete: string | null = null;
        let cloudInvToSave: Investment | null = null;
        let cloudInvToDelete: string | null = null;

        // Two-way sync: reverse linked Loan/Investment mutation when deleting a linked transaction
        if (tx.refType === 'loan' && tx.refId) {
          const loan = db.loans.find((l) => l.id === tx.refId);
          if (loan) {
            if (tx.refAction === 'loan_repay_received' || tx.refAction === 'loan_repay_paid') {
              const nextLoan: Loan = {
                ...loan,
                repayments: loan.repayments.filter((r) => r.linkedTransactionId !== tx.id),
                updatedAt: now,
              };
              updatedLoans = db.loans.map((l) => (l.id === loan.id ? nextLoan : l));
              cloudLoanToSave = nextLoan;
            } else if (tx.refAction === 'loan_given' || tx.refAction === 'loan_taken') {
              const nextAmount = Math.round((loan.amount - tx.amount) * 100) / 100;
              if (nextAmount <= 0.001 && loan.repayments.length === 0) {
                updatedLoans = db.loans.filter((l) => l.id !== loan.id);
                cloudLoanToDelete = loan.id;
              } else if (nextAmount > 0) {
                const nextLoan: Loan = { ...loan, amount: nextAmount, updatedAt: now };
                updatedLoans = db.loans.map((l) => (l.id === loan.id ? nextLoan : l));
                cloudLoanToSave = nextLoan;
              }
            }
          }
        } else if (tx.refType === 'investment' && tx.refId) {
          const inv = db.investments.find((i) => i.id === tx.refId);
          if (inv) {
            if (
              tx.refAction === 'inv_return' ||
              tx.refAction === 'inv_profit' ||
              tx.refAction === 'inv_loss'
            ) {
              const nextInv: Investment = {
                ...inv,
                entries: inv.entries.filter((e) => e.linkedTransactionId !== tx.id),
                updatedAt: now,
              };
              updatedInvestments = db.investments.map((i) => (i.id === inv.id ? nextInv : i));
              cloudInvToSave = nextInv;
            } else if (tx.refAction === 'inv_principal') {
              const nextPrincipal = Math.round((inv.principalAmount - tx.amount) * 100) / 100;
              if (nextPrincipal <= 0.001 && inv.entries.length === 0) {
                updatedInvestments = db.investments.filter((i) => i.id !== inv.id);
                cloudInvToDelete = inv.id;
              } else if (nextPrincipal > 0) {
                const nextInv: Investment = { ...inv, principalAmount: nextPrincipal, updatedAt: now };
                updatedInvestments = db.investments.map((i) => (i.id === inv.id ? nextInv : i));
                cloudInvToSave = nextInv;
              }
            }
          }
        }

        setDb((prev) => ({
          ...prev,
          transactions: prev.transactions.filter((item) => !deleteIds.has(item.id)),
          loans: updatedLoans,
          investments: updatedInvestments,
        }));
        if (editingTx && deleteIds.has(editingTx.id)) setEditingTx(null);
        if (syncUser) {
          for (const id of deleteIds) {
            void deleteTransactionFromCloud(syncUser.uid, id);
          }
          if (cloudLoanToDelete) void deleteLoanFromCloud(syncUser.uid, cloudLoanToDelete);
          else if (cloudLoanToSave) void saveLoanToCloud(syncUser.uid, cloudLoanToSave);
          if (cloudInvToDelete) void deleteInvestmentFromCloud(syncUser.uid, cloudInvToDelete);
          else if (cloudInvToSave) void saveInvestmentToCloud(syncUser.uid, cloudInvToSave);
        }
        setPendingConfirm(null);
        notify(t.messages.txDeleted, 'info');
      },
    });
  };

  // Settings CRUD
  const handleUpdateSettings = (patch: Partial<AppSettings>) => {
    const nextSettings = { ...db.settings, ...patch };
    setDb((prev) => ({
      ...prev,
      settings: nextSettings,
    }));
    if (syncUser) {
      void saveSettingsToCloud(syncUser.uid, nextSettings);
    }
  };

  // Accounts CRUD
  const handleSaveAccount = (
    payload: Omit<Account, 'id' | 'createdAt'>,
    editingId?: string
  ) => {
    if (!canOperate) return;
    const safeOpening = Number.isFinite(payload.openingBalance)
      ? roundMoney(payload.openingBalance)
      : 0;
    if (editingId) {
      const existing = db.accounts.find((a) => a.id === editingId);
      if (!existing) return;
      const hasLinkedTx = (transactionCountByAccount[editingId] ?? 0) > 0;
      const updated: Account = {
        ...existing,
        ...payload,
        currency: hasLinkedTx ? existing.currency : payload.currency,
        openingBalance: safeOpening,
      };
      setDb((prev) => ({
        ...prev,
        accounts: prev.accounts.map((acc) => (acc.id === editingId ? updated : acc)),
      }));
      if (syncUser) void saveAccountToCloud(syncUser.uid, updated);
    } else {
      const created: Account = {
        ...payload,
        openingBalance: safeOpening,
        id: generateId('acc'),
        createdAt: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        accounts: [...prev.accounts, created],
      }));
      if (syncUser) void saveAccountToCloud(syncUser.uid, created);
    }
    notify(t.messages.accountSaved, 'success');
  };

  const handleDeleteAccount = (acc: Account) => {
    if (!canOperate) return;
    if ((transactionCountByAccount[acc.id] ?? 0) > 0) {
      notify(t.messages.accountHasTx, 'error');
      return;
    }
    setPendingConfirm({
      title: t.actions.delete,
      description: `Remove account "${acc.name}" (${acc.currency})?`,
      confirmLabel: t.actions.delete,
      destructive: true,
      onConfirm: () => {
        setDb((prev) => ({
          ...prev,
          accounts: prev.accounts.filter((item) => item.id !== acc.id),
        }));
        if (syncUser) void deleteAccountFromCloud(syncUser.uid, acc.id);
        setPendingConfirm(null);
        notify(t.messages.accountDeleted, 'info');
      },
    });
  };

  // Categories CRUD
  const handleSaveCategory = (
    name: string,
    type: 'income' | 'expense',
    editingId?: string
  ) => {
    if (!canOperate) return;
    if (editingId) {
      const existing = db.categories.find((c) => c.id === editingId);
      if (!existing) return;
      const updated: Category = { ...existing, name };
      setDb((prev) => ({
        ...prev,
        categories: prev.categories.map((cat) => (cat.id === editingId ? updated : cat)),
      }));
      if (syncUser) void saveCategoryToCloud(syncUser.uid, updated);
    } else {
      const created: Category = {
        id: generateId(type === 'income' ? 'cat-inc' : 'cat-exp'),
        name,
        type,
      };
      setDb((prev) => ({
        ...prev,
        categories: [...prev.categories, created],
      }));
      if (syncUser) void saveCategoryToCloud(syncUser.uid, created);
    }
    notify(t.messages.categorySaved, 'success');
  };

  const handleDeleteCategory = (cat: Category) => {
    if (!canOperate) return;
    setPendingConfirm({
      title: t.actions.delete,
      description: `Delete category "${cat.name}"? Existing transactions keep their amounts.`,
      confirmLabel: t.actions.delete,
      destructive: true,
      onConfirm: () => {
        setDb((prev) => ({
          ...prev,
          categories: prev.categories.filter((item) => item.id !== cat.id),
        }));
        if (syncUser) void deleteCategoryFromCloud(syncUser.uid, cat.id);
        setPendingConfirm(null);
        notify(t.messages.categoryDeleted, 'info');
      },
    });
  };

  // Loans & Investments CRUD
  const handleUpdateLoan = (
    payload: Omit<Loan, 'id' | 'repayments' | 'createdAt' | 'updatedAt'>,
    loanId: string
  ) => {
    if (!canOperate) return;
    const existing = db.loans.find((l) => l.id === loanId);
    if (!existing) return;
    if (isLockedGuard(existing.createdAt, existing.date)) return;
    const now = new Date().toISOString();
    const updatedLoan: Loan = {
      ...existing,
      ...payload,
      updatedAt: now,
    };

    const linkedPrincipalTxs = db.transactions.filter(
      (tx) =>
        tx.refType === 'loan' &&
        tx.refId === loanId &&
        (tx.refAction === 'loan_given' || tx.refAction === 'loan_taken')
    );
    const updatedTxsToSync: Transaction[] = [];

    let nextTransactions = db.transactions;
    if (linkedPrincipalTxs.length === 1) {
      const targetTx = linkedPrincipalTxs[0];
      const isGiven = payload.direction === 'given';
      const defaultOldDesc =
        existing.direction === 'given'
          ? `Loan given to ${existing.counterparty}`
          : `Loan taken from ${existing.counterparty}`;
      const nextDesc =
        targetTx.description === defaultOldDesc
          ? isGiven
            ? `Loan given to ${payload.counterparty}`
            : `Loan taken from ${payload.counterparty}`
          : targetTx.description;
      const syncedTx: Transaction = {
        ...targetTx,
        type: isGiven ? 'expense' : 'income',
        date: payload.date,
        currency: payload.currency,
        accountId: payload.accountId ?? targetTx.accountId,
        amount: payload.amount,
        description: nextDesc,
        notes: payload.notes,
        refAction: isGiven ? 'loan_given' : 'loan_taken',
        refName: payload.counterparty,
        updatedAt: now,
      };
      updatedTxsToSync.push(syncedTx);
      nextTransactions = db.transactions.map((tx) => (tx.id === targetTx.id ? syncedTx : tx));
    } else if (existing.counterparty !== payload.counterparty) {
      nextTransactions = db.transactions.map((tx) => {
        if (tx.refType === 'loan' && tx.refId === loanId) {
          const syncedTx: Transaction = { ...tx, refName: payload.counterparty, updatedAt: now };
          updatedTxsToSync.push(syncedTx);
          return syncedTx;
        }
        return tx;
      });
    }

    setDb((prev) => ({
      ...prev,
      loans: prev.loans.map((item) => (item.id === loanId ? updatedLoan : item)),
      transactions: nextTransactions,
    }));

    if (syncUser) {
      void saveLoanToCloud(syncUser.uid, updatedLoan);
      for (const tx of updatedTxsToSync) {
        void saveTransactionToCloud(syncUser.uid, tx);
      }
    }
    notify(
      db.settings.language === 'bn'
        ? `"${updatedLoan.counterparty}"-এর লোন তথ্য আপডেট হয়েছে।`
        : `Loan updated for "${updatedLoan.counterparty}".`,
      'success'
    );
  };

  const handleDeleteLoan = (loan: Loan) => {
    if (!canOperate) return;
    if (isLockedGuard(loan.createdAt, loan.date)) return;
    setPendingConfirm({
      title: t.actions.delete,
      description: `Delete loan record for "${loan.counterparty}" (${formatMoney(loan.amount, loan.currency, db.settings.currencyDisplay)})?`,
      confirmLabel: t.actions.delete,
      destructive: true,
      onConfirm: () => {
        setDb((prev) => ({
          ...prev,
          loans: prev.loans.filter((item) => item.id !== loan.id),
        }));
        if (syncUser) void deleteLoanFromCloud(syncUser.uid, loan.id);
        setPendingConfirm(null);
        notify(t.messages.loanDeleted, 'info');
      },
    });
  };

  const handleDeleteRepayment = (loanId: string, repaymentId: string) => {
    if (!canOperate) return;
    const loan = db.loans.find((l) => l.id === loanId);
    if (!loan) return;
    const removedRep = loan.repayments.find((r) => r.id === repaymentId);
    if (removedRep && isLockedGuard(removedRep.createdAt, removedRep.date)) return;
    const updatedLoan: Loan = {
      ...loan,
      repayments: loan.repayments.filter((r) => r.id !== repaymentId),
      updatedAt: new Date().toISOString(),
    };
    setDb((prev) => ({
      ...prev,
      loans: prev.loans.map((item) => (item.id === loanId ? updatedLoan : item)),
      transactions: removedRep?.linkedTransactionId
        ? prev.transactions.filter((tx) => tx.id !== removedRep.linkedTransactionId)
        : prev.transactions,
    }));
    if (syncUser) {
      void saveLoanToCloud(syncUser.uid, updatedLoan);
      if (removedRep?.linkedTransactionId) {
        void deleteTransactionFromCloud(syncUser.uid, removedRep.linkedTransactionId);
      }
    }
    notify(t.messages.txDeleted, 'info');
  };

  const handleUpdateInvestment = (
    payload: Omit<Investment, 'id' | 'entries' | 'createdAt' | 'updatedAt'>,
    invId: string
  ) => {
    if (!canOperate) return;
    const existing = db.investments.find((i) => i.id === invId);
    if (!existing) return;
    if (isLockedGuard(existing.createdAt, existing.date)) return;
    const now = new Date().toISOString();
    const updatedInv: Investment = {
      ...existing,
      ...payload,
      updatedAt: now,
    };

    const linkedPrincipalTxs = db.transactions.filter(
      (tx) =>
        tx.refType === 'investment' &&
        tx.refId === invId &&
        tx.refAction === 'inv_principal'
    );
    const updatedTxsToSync: Transaction[] = [];

    let nextTransactions = db.transactions;
    if (linkedPrincipalTxs.length === 1) {
      const targetTx = linkedPrincipalTxs[0];
      const defaultOldDesc = `Investment: ${existing.name}`;
      const nextDesc =
        targetTx.description === defaultOldDesc
          ? `Investment: ${payload.name}`
          : targetTx.description;
      const syncedTx: Transaction = {
        ...targetTx,
        date: payload.date,
        currency: payload.currency,
        accountId: payload.accountId ?? targetTx.accountId,
        amount: payload.principalAmount,
        description: nextDesc,
        notes: payload.notes,
        refName: payload.name,
        updatedAt: now,
      };
      updatedTxsToSync.push(syncedTx);
      nextTransactions = db.transactions.map((tx) => (tx.id === targetTx.id ? syncedTx : tx));
    } else if (existing.name !== payload.name) {
      nextTransactions = db.transactions.map((tx) => {
        if (tx.refType === 'investment' && tx.refId === invId) {
          const syncedTx: Transaction = { ...tx, refName: payload.name, updatedAt: now };
          updatedTxsToSync.push(syncedTx);
          return syncedTx;
        }
        return tx;
      });
    }

    setDb((prev) => ({
      ...prev,
      investments: prev.investments.map((item) => (item.id === invId ? updatedInv : item)),
      transactions: nextTransactions,
    }));

    if (syncUser) {
      void saveInvestmentToCloud(syncUser.uid, updatedInv);
      for (const tx of updatedTxsToSync) {
        void saveTransactionToCloud(syncUser.uid, tx);
      }
    }
    notify(
      db.settings.language === 'bn'
        ? `"${updatedInv.name}" বিনিয়োগের তথ্য আপডেট হয়েছে।`
        : `Investment updated for "${updatedInv.name}".`,
      'success'
    );
  };

  const handleDeleteInvestment = (inv: Investment) => {
    if (!canOperate) return;
    if (isLockedGuard(inv.createdAt, inv.date)) return;
    setPendingConfirm({
      title: t.actions.delete,
      description: `Delete investment "${inv.name}"?`,
      confirmLabel: t.actions.delete,
      destructive: true,
      onConfirm: () => {
        setDb((prev) => ({
          ...prev,
          investments: prev.investments.filter((item) => item.id !== inv.id),
        }));
        if (syncUser) void deleteInvestmentFromCloud(syncUser.uid, inv.id);
        setPendingConfirm(null);
        notify(t.messages.investmentDeleted, 'info');
      },
    });
  };

  const handleDeleteInvestmentEntry = (invId: string, entryId: string) => {
    if (!canOperate) return;
    const inv = db.investments.find((i) => i.id === invId);
    if (!inv) return;
    const removedEntry = inv.entries.find((e) => e.id === entryId);
    if (removedEntry && isLockedGuard(removedEntry.createdAt, removedEntry.date)) return;
    const updatedInv: Investment = {
      ...inv,
      entries: inv.entries.filter((e) => e.id !== entryId),
      updatedAt: new Date().toISOString(),
    };
    setDb((prev) => ({
      ...prev,
      investments: prev.investments.map((item) => (item.id === invId ? updatedInv : item)),
      transactions: removedEntry?.linkedTransactionId
        ? prev.transactions.filter((tx) => tx.id !== removedEntry.linkedTransactionId)
        : prev.transactions,
    }));
    if (syncUser) {
      void saveInvestmentToCloud(syncUser.uid, updatedInv);
      if (removedEntry?.linkedTransactionId) {
        void deleteTransactionFromCloud(syncUser.uid, removedEntry.linkedTransactionId);
      }
    }
    notify(t.messages.txDeleted, 'info');
  };

  // Backup / Restore / Reset
  const handleExportJson = async () => {
    try {
      const json = exportDatabaseToJson(db);
      const nowDate = new Date();
      const filename = `ruhul-finance-backup-${getDownloadTimestamp(nowDate)}.json`;
      const result = await exportBackupFile(json, filename);
      const now = nowDate.toISOString();
      setLastBackupAt(now);
      setLastBackupAtState(now);
      setLastBackupExport(result);
      const nextMeta: BackupMeta = {
        location: result.location,
        folder: result.folder,
        filename: result.filename,
        target: result.shared ? 'drive' : 'phone',
        savedToDrive: result.shared || lastBackupMeta?.savedToDrive,
        driveEmail:
          (result.shared ? user?.email || lastBackupMeta?.driveEmail : lastBackupMeta?.driveEmail) ||
          undefined,
        driveFolder: lastBackupMeta?.driveFolder,
      };
      saveLastBackupMeta(nextMeta);
      setLastBackupMetaState(nextMeta);
      notify(
        db.settings.language === 'bn'
          ? `ব্যাকাপ সেভ হয়েছে: ${result.filename}`
          : `Backup saved: ${result.filename}`,
        'success'
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Failed to create backup file.',
        'error'
      );
    }
  };

  const handleChangeAutoBackupInterval = (interval: AutoBackupInterval) => {
    setAutoBackupInterval(interval);
    setAutoBackupIntervalState(interval);
    autoBackupCheckedRef.current = false;
    notify(
      db.settings.language === 'bn'
        ? interval === 'off'
          ? 'অটো ব্যাকাপ বন্ধ করা হয়েছে।'
          : 'অটো ব্যাকাপ সিডিউল আপডেট হয়েছে।'
        : interval === 'off'
          ? 'Auto-backup disabled.'
          : 'Auto-backup schedule saved.',
      'success'
    );
  };

  const handleRunAutoBackupNow = async () => {
    try {
      const json = exportDatabaseToJson(db);
      const result = await saveAutoBackupRewrite(json);
      const now = new Date().toISOString();
      setLastBackupAt(now);
      setLastBackupAtState(now);
      setLastBackupExport(result);
      const nextMeta: BackupMeta = {
        location: result.location,
        folder: result.folder,
        filename: result.filename,
        target: 'auto',
        savedToDrive: lastBackupMeta?.savedToDrive,
        driveEmail: lastBackupMeta?.driveEmail,
        driveFolder: lastBackupMeta?.driveFolder,
      };
      saveLastBackupMeta(nextMeta);
      setLastBackupMetaState(nextMeta);
      notify(
        db.settings.language === 'bn'
          ? `অটো ব্যাকাপ ফাইল আপডেট হয়েছে: ${result.folder}`
          : `Auto-backup updated: ${result.folder}`,
        'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Auto-backup failed.', 'error');
    }
  };

  const handleShareLastBackup = async () => {
    if (!lastBackupExport) return;
    const ok = await shareBackupFile(lastBackupExport);
    if (ok) {
      const nextMeta: BackupMeta = {
        location: lastBackupExport.location,
        folder: lastBackupExport.folder,
        filename: lastBackupExport.filename,
        target: 'drive',
        savedToDrive: true,
        driveEmail: lastBackupMeta?.driveEmail || user?.email || undefined,
        driveFolder: lastBackupMeta?.driveFolder || 'My Drive',
      };
      saveLastBackupMeta(nextMeta);
      setLastBackupMetaState(nextMeta);
    } else if (!lastBackupExport.isNative) {
      notify(
        db.settings.language === 'bn'
          ? 'ফাইলটি আপনার Downloads ফোল্ডারে আছে—Google Drive অ্যাপ খুলে আপলোড করুন।'
          : 'Your backup file is in Downloads—open Google Drive to upload it.',
        'info'
      );
    }
  };

  const handleUpdateBackupMeta = (patch: Partial<Pick<BackupMeta, 'driveEmail' | 'driveFolder' | 'savedToDrive'>>) => {
    const base: BackupMeta = lastBackupMeta ?? {
      location: lastBackupExport?.location ?? '',
      folder: lastBackupExport?.folder ?? 'Phone / Browser Downloads',
      filename: lastBackupExport?.filename ?? '',
      target: patch.savedToDrive ? 'drive' : 'phone',
    };
    const next: BackupMeta = {
      ...base,
      ...patch,
    };
    saveLastBackupMeta(next);
    setLastBackupMetaState(next);
  };

  const handleImportJson = (jsonText: string) => {
    if (!canOperate) return;
    const res = parseAndValidateBackup(jsonText);
    if (!res.valid || !res.data) {
      notify(res.error ?? 'Invalid JSON file.', 'error');
      return;
    }
    const incoming = res.data;
    const targetLabel = storageMode === 'offline' ? 'phone data' : 'cloud data';
    setPendingConfirm({
      title: db.settings.language === 'bn' ? 'ব্যাকাপ রিস্টোর' : 'Restore Backup',
      description:
        db.settings.language === 'bn'
          ? `এই ফাইলে ${incoming.accounts.length}টি একাউন্ট, ${incoming.transactions.length}টি লেনদেন, ${incoming.loans.length}টি ঋণ এবং ${incoming.investments.length}টি বিনিয়োগ আছে। বর্তমান ডাটা বদলে এগুলো রিস্টোর হবে।`
          : `Restore backup containing ${incoming.accounts.length} accounts, ${incoming.transactions.length} transactions, ${incoming.loans.length} loans, and ${incoming.investments.length} investments? This replaces your ${targetLabel}.`,
      confirmLabel: t.actions.confirm,
      onConfirm: async () => {
        const previous = db;
        setDb(incoming);
        if (incoming.settings.accountOrderIds?.length) {
          setAccountOrderIdsState(incoming.settings.accountOrderIds);
          setAccountOrderIds(incoming.settings.accountOrderIds);
        }
        if (incoming.settings.categoryOrderIds?.length) {
          setCategoryOrderIdsState(incoming.settings.categoryOrderIds);
          setCategoryOrderIds(incoming.settings.categoryOrderIds);
        }
        setPendingConfirm(null);
        if (storageMode === 'offline') {
          saveOfflineDatabase(incoming);
          notify(
            db.settings.language === 'bn'
              ? 'ব্যাকাপ সফলভাবে ফোনে রিস্টোর হয়েছে!'
              : t.messages.backupRestored,
            'success'
          );
          return;
        }
        if (syncUser) {
          try {
            await replaceUserDatabaseInCloud(syncUser.uid, previous, incoming);
            notify(t.messages.backupRestored, 'success');
          } catch {
            notify('Failed to upload restored backup to cloud.', 'error');
          }
        }
      },
    });
  };

  const handleRequestResetSample = () => {
    if (!canOperate) return;
    setPendingConfirm({
      title: t.actions.loadSample,
      description: 'Replace current records with realistic SAR and BDT sample data?',
      confirmLabel: t.actions.confirm,
      onConfirm: async () => {
        const previous = db;
        const sample = createSeedDatabase();
        sample.settings = { ...sample.settings, theme: db.settings.theme, language: db.settings.language };
        setDb(sample);
        setEditingTx(null);
        setPendingConfirm(null);
        if (storageMode === 'offline') {
          saveOfflineDatabase(sample);
          notify(t.messages.dataResetSample, 'success');
          return;
        }
        if (syncUser) {
          try {
            await replaceUserDatabaseInCloud(syncUser.uid, previous, sample);
            notify(t.messages.dataResetSample, 'success');
          } catch {
            notify('Could not save sample data to cloud.', 'error');
          }
        }
      },
    });
  };

  const handleRequestClearAll = () => {
    if (!canOperate) return;
    setPendingConfirm({
      title: t.actions.clearAll,
      description:
        'Delete all transactions, loans, and investments and set default account balances to zero? Consider exporting a JSON backup first.',
      confirmLabel: t.actions.delete,
      destructive: true,
      onConfirm: async () => {
        const previous = db;
        const cleared = createEmptyDatabase(db.settings.theme);
        cleared.settings = { ...cleared.settings, language: db.settings.language };
        setDb(cleared);
        setEditingTx(null);
        setPendingConfirm(null);
        if (storageMode === 'offline') {
          saveOfflineDatabase(cleared);
          notify(t.messages.dataCleared, 'info');
          return;
        }
        if (syncUser) {
          try {
            await replaceUserDatabaseInCloud(syncUser.uid, previous, cleared);
            notify(t.messages.dataCleared, 'info');
          } catch {
            notify('Could not clear cloud data.', 'error');
          }
        }
      },
    });
  };

  // Loading gate (skipped when cached cloud data allows instant render)
  if (storageMode === 'cloud' && !hasCachedCloud && (!authReady || (user && cloudLoading))) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F6F8F7] dark:bg-[#0A110E]">
        <p className="font-display text-xl font-bold text-emerald-800 dark:text-emerald-400">
          {t.appName}
        </p>
        <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">
          {db.settings.language === 'bn' ? 'আপনার একাউন্ট লোড হচ্ছে...' : 'Loading your account...'}
        </p>
      </div>
    );
  }

  // Auth gate (bypassed completely in Offline / Local Mode)
  if (storageMode === 'cloud' && authReady && !user) {
    return (
      <>
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
        <Suspense
          fallback={
            <ViewFallback
              label={db.settings.language === 'bn' ? 'লোড হচ্ছে...' : 'Loading...'}
            />
          }
        >
          <AuthScreen
            language={db.settings.language}
            theme={db.settings.theme}
            onToggleLanguage={() =>
              handleUpdateSettings({ language: db.settings.language === 'en' ? 'bn' : 'en' })
            }
            onToggleTheme={() =>
              handleUpdateSettings({ theme: db.settings.theme === 'dark' ? 'light' : 'dark' })
            }
            onAuthenticated={() => {
              notify(
                db.settings.language === 'bn' ? 'সফলভাবে লগইন হয়েছে।' : 'Signed in successfully.',
                'success'
              );
            }}
            onUseOffline={handleEnterOfflineMode}
          />
        </Suspense>
      </>
    );
  }

  const navItems: Array<{
    id: NavTab;
    label: string;
    shortLabel: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'home', label: t.nav.home, shortLabel: t.nav.home, icon: Home },
    { id: 'add', label: t.nav.add, shortLabel: t.nav.addShort, icon: PlusCircle },
    { id: 'transactions', label: t.nav.transactions, shortLabel: t.nav.transactionsShort, icon: ReceiptText },
    { id: 'loans', label: t.nav.loans, shortLabel: t.nav.loans, icon: HandCoins },
    { id: 'investments', label: t.nav.investments, shortLabel: t.nav.investmentsShort, icon: TrendingUp },
    { id: 'reports', label: t.nav.reports, shortLabel: t.nav.reports, icon: BarChart3 },
    { id: 'settings', label: t.nav.settings, shortLabel: t.nav.settings, icon: Settings },
  ];

  return (
    <div className="min-h-[100dvh] overflow-x-clip bg-[#F6F8F7] text-[#0F1F18] transition-colors dark:bg-[#0A110E] dark:text-[#EDF4F0]">
      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title ?? ''}
        description={pendingConfirm?.description ?? ''}
        confirmLabel={pendingConfirm?.confirmLabel ?? t.actions.confirm}
        cancelLabel={t.actions.cancel}
        destructive={pendingConfirm?.destructive}
        onConfirm={() => pendingConfirm?.onConfirm()}
        onCancel={() => setPendingConfirm(null)}
      />

      <div className="mx-auto flex min-h-[100dvh] w-full max-w-[1440px]">
        {/* Desktop Sidebar */}
        <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col border-r border-neutral-200 bg-white px-4 py-6 dark:border-neutral-800 dark:bg-[#0E1713] lg:flex">
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="mb-6 flex items-center gap-2.5 px-2 text-left"
          >
            <img
              src={`${import.meta.env.BASE_URL}pwa-192x192.png`}
              alt="Ruhul Finance logo"
              className="h-9 w-9 shrink-0 rounded-full object-cover object-top ring-2 ring-emerald-700/15"
            />
            <span className="font-display text-xl font-bold tracking-tight text-emerald-800 dark:text-emerald-400 whitespace-nowrap">
              {t.appName}
            </span>
          </button>

          <nav className="flex-1 space-y-1" aria-label="Main navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-emerald-50 font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                      : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800/70 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-4.5 w-4.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Compact independent balance strip in sidebar */}
          <div className="mt-4 space-y-2 border-t border-neutral-100 pt-4 dark:border-neutral-800">
            {sidebarBalances.map(({ curr, balance }) => (
              <div key={curr} className="flex items-center justify-between px-2 text-xs">
                <span className="font-medium text-neutral-500 dark:text-neutral-400">{curr}</span>
                <span className="font-mono font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">
                  {formatMoney(balance, curr, db.settings.currencyDisplay)}
                </span>
              </div>
            ))}
          </div>

          {/* Account & Quick toggles */}
          <div className="mt-4 space-y-2 border-t border-neutral-100 pt-4 dark:border-neutral-800">
            <div className="flex items-center justify-between gap-2 px-2">
              {storageMode === 'offline' ? (
                <>
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      <Smartphone className="h-3.5 w-3.5 shrink-0" />
                      <span>{db.settings.language === 'bn' ? 'অফলাইন মোড' : 'Offline Mode'}</span>
                    </p>
                    <p className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                      {db.settings.language === 'bn' ? 'ফোনে সেভ করা' : 'Saved on phone'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleSwitchToCloud}
                    title={db.settings.language === 'bn' ? 'ক্লাউড লগইন করুন' : 'Sign In to Cloud'}
                    aria-label="Sign In to Cloud"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-400 hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-950/60"
                  >
                    <Cloud className="h-4 w-4" />
                  </button>
                </>
              ) : (
                <>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                      {userDisplayName || user?.displayName || 'User'}
                    </p>
                    <p className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                      {user?.email || ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    title="Sign Out"
                    aria-label="Sign Out"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  handleUpdateSettings({
                    theme: db.settings.theme === 'dark' ? 'light' : 'dark',
                  })
                }
                className="flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-neutral-200 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
                aria-label="Toggle color theme"
              >
                {db.settings.theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                <span>{db.settings.theme === 'dark' ? t.settings.light : t.settings.dark}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  handleUpdateSettings({
                    language: db.settings.language === 'en' ? 'bn' : 'en',
                  })
                }
                className="min-h-[38px] rounded-xl border border-neutral-200 px-3 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                {db.settings.language === 'en' ? 'বাংলা' : 'EN'}
              </button>
            </div>
          </div>
        </aside>

        {/* Main area */}
        <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
          {/* Compact Mobile Header (opaque for smooth 60fps Android scrolling) */}
          <header className="sticky top-0 z-30 flex h-[50px] items-center justify-between border-b border-neutral-200 bg-white px-4 dark:border-neutral-800 dark:bg-[#0E1713] lg:hidden">
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className="flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <img
                src={`${import.meta.env.BASE_URL}pwa-192x192.png`}
                alt="Ruhul Finance logo"
                className="h-7 w-7 shrink-0 rounded-full object-cover object-top ring-1 ring-emerald-700/15"
              />
              <span className="font-display text-lg font-bold tracking-tight text-emerald-800 dark:text-emerald-400">
                {t.appName}
              </span>
            </button>

            <div className="flex items-center gap-1">
              <PWAInstallButton compact label={db.settings.language === 'bn' ? 'ইনস্টল' : 'Install'} />
              <button
                type="button"
                onClick={() =>
                  handleUpdateSettings({
                    language: db.settings.language === 'en' ? 'bn' : 'en',
                  })
                }
                className="flex h-9 min-w-[40px] items-center justify-center rounded-lg px-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                {db.settings.language === 'en' ? 'বাংলা' : 'EN'}
              </button>
              <button
                type="button"
                onClick={() =>
                  handleUpdateSettings({
                    theme: db.settings.theme === 'dark' ? 'light' : 'dark',
                  })
                }
                aria-label="Toggle theme"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-neutral-700 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                {db.settings.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>
          </header>

          {/* Content viewport */}
          <main className="mx-auto w-full max-w-6xl flex-1 overflow-x-clip px-4 pb-24 pt-5 sm:px-6 lg:px-8 lg:pb-10 lg:pt-8">
            {activeTab === 'home' && (
              <DashboardView
                accounts={orderedAccounts}
                categories={orderedCategories}
                transactions={db.transactions}
                loans={db.loans}
                investments={db.investments}
                currencyDisplay={db.settings.currencyDisplay}
                defaultCurrency={db.settings.defaultCurrency}
                overviewCurrencies={db.settings.overviewCurrencies}
                overviewMaxCurrencies={db.settings.overviewMaxCurrencies}
                overviewHiddenAccountIds={db.settings.overviewHiddenAccountIds}
                overviewSummaryCurrency={db.settings.overviewSummaryCurrency}
                homeRemitCurrency={effectiveHomeRemitCurrency}
                language={db.settings.language}
                isDark={db.settings.theme === 'dark'}
                t={t}
                onNavigate={navigateTo}
                onQuickAdd={handleOpenUnifiedAdd}
                onEditTransaction={handleEditTransaction}
                onDeleteTransaction={handleDeleteTransaction}
                editLockEnabled={Boolean(db.settings.editLockEnabled)}
                onNotify={notify}
              />
            )}

            <Suspense
              fallback={
                <ViewFallback
                  label={db.settings.language === 'bn' ? 'লোড হচ্ছে...' : 'Loading...'}
                />
              }
            >
              {activeTab === 'add' && (() => {
                const editingPairedTx = editingTx?.linkedPairTxId
                  ? db.transactions.find((item) => item.id === editingTx.linkedPairTxId) ?? null
                  : null;
                let editingTransferFeeTx: Transaction | null = null;
                if (editingTx && editingTx.type === 'transfer') {
                  const catMap = new Map(db.categories.map((c) => [c.id, c.name]));
                  const feeMatch = editingTx.notes?.match(/(?:ভ্যাট\/ফি|VAT\/Fee):\s*([\d,]+(?:\.\d+)?)/i);
                  const notedFee = feeMatch ? Number(feeMatch[1].replace(/,/g, '')) : null;
                  editingTransferFeeTx =
                    db.transactions.find(
                      (item) =>
                        item.id !== editingTx.id &&
                        item.type === 'expense' &&
                        !item.linkedPairTxId &&
                        !item.refAction &&
                        item.currency === editingTx.currency &&
                        item.accountId === editingTx.accountId &&
                        item.date === editingTx.date &&
                        isVatFeeTx(item, catMap) &&
                        (item.createdAt === editingTx.createdAt ||
                          (notedFee !== null && Math.abs(item.amount - notedFee) < 0.01))
                    ) ?? null;
                }
                return (
                  <TransactionFormView
                    accounts={orderedAccounts}
                    categories={orderedCategories}
                    hiddenCategoryIds={hiddenCategoryIds}
                    loans={db.loans}
                    investments={db.investments}
                    defaultCurrency={db.settings.defaultCurrency}
                    language={db.settings.language}
                    initialMode={formInitialMode}
                    initialRefId={formInitialRefId}
                    editingTransaction={editingTx}
                    pairedTransaction={editingPairedTx}
                    editingTransferFeeTx={editingTransferFeeTx}
                    t={t}
                    onSaveStandard={handleSaveTransaction}
                    onSaveTransferWithFee={handleSaveTransferWithFee}
                    onUpdateTransferWithFee={handleUpdateTransferWithFee}
                    onSaveUnified={handleSaveUnifiedEntry}
                    onSaveRemittancePair={handleSaveRemittancePair}
                    onUpdateRemittancePair={handleUpdateRemittancePair}
                    onCancelEdit={() => {
                      setEditingTx(null);
                      navigateTo('transactions');
                    }}
                    onNotify={notify}
                  />
                );
              })()}

              {activeTab === 'transactions' && (
                <TransactionsListView
                  accounts={orderedAccounts}
                  categories={orderedCategories}
                  transactions={db.transactions}
                  currencyDisplay={db.settings.currencyDisplay}
                  language={db.settings.language}
                  isDark={db.settings.theme === 'dark'}
                  t={t}
                  onEdit={handleEditTransaction}
                  onDelete={handleDeleteTransaction}
                  editLockEnabled={Boolean(db.settings.editLockEnabled)}
                  onNotify={notify}
                />
              )}

              {activeTab === 'loans' && (
                <LoansView
                  loans={db.loans}
                  accounts={orderedAccounts}
                  transactions={db.transactions}
                  language={db.settings.language}
                  isDark={db.settings.theme === 'dark'}
                  currencyDisplay={db.settings.currencyDisplay}
                  t={t}
                  onOpenUnifiedAdd={handleOpenUnifiedAdd}
                  onUpdateLoan={handleUpdateLoan}
                  onDeleteLoan={handleDeleteLoan}
                  onDeleteRepayment={handleDeleteRepayment}
                  editLockEnabled={Boolean(db.settings.editLockEnabled)}
                  onNotify={notify}
                />
              )}

              {activeTab === 'investments' && (
                <InvestmentsView
                  investments={db.investments}
                  accounts={orderedAccounts}
                  transactions={db.transactions}
                  language={db.settings.language}
                  isDark={db.settings.theme === 'dark'}
                  currencyDisplay={db.settings.currencyDisplay}
                  t={t}
                  onOpenUnifiedAdd={handleOpenUnifiedAdd}
                  onUpdateInvestment={handleUpdateInvestment}
                  onDeleteInvestment={handleDeleteInvestment}
                  onDeleteEntry={handleDeleteInvestmentEntry}
                  editLockEnabled={Boolean(db.settings.editLockEnabled)}
                  onNotify={notify}
                />
              )}

              {activeTab === 'reports' && (
                <ReportsView
                  accounts={orderedAccounts}
                  categories={orderedCategories}
                  transactions={db.transactions}
                  currencyDisplay={db.settings.currencyDisplay}
                  defaultCurrency={db.settings.defaultCurrency}
                  language={db.settings.language}
                  isDark={db.settings.theme === 'dark'}
                  t={t}
                  onOpenInTransactions={() => navigateTo('transactions')}
                  onNotify={notify}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsView
                  accounts={orderedAccounts}
                  categories={orderedCategories}
                  settings={db.settings}
                  accountBalances={accountBalances}
                  transactionCountByAccount={transactionCountByAccount}
                  t={t}
                  onUpdateSettings={handleUpdateSettings}
                  onSaveAccount={handleSaveAccount}
                  onDeleteAccount={handleDeleteAccount}
                  onSaveCategory={handleSaveCategory}
                  onDeleteCategory={handleDeleteCategory}
                  hiddenCategoryIds={hiddenCategoryIds}
                  onToggleHideCategory={handleToggleHideCategory}
                  onMoveAccount={handleMoveAccount}
                  onMoveCategory={handleMoveCategory}
                  onReorderAccounts={handleReorderAccounts}
                  onReorderCategories={handleReorderCategories}
                  onExportJson={handleExportJson}
                  onShareLastBackup={handleShareLastBackup}
                  canShareLastBackup={Boolean(lastBackupExport)}
                  onImportJson={handleImportJson}
                  onRequestResetSample={handleRequestResetSample}
                  onRequestClearAll={handleRequestClearAll}
                  storageMode={storageMode}
                  autoBackupInterval={autoBackupInterval}
                  onChangeAutoBackupInterval={handleChangeAutoBackupInterval}
                  onRunAutoBackupNow={handleRunAutoBackupNow}
                  lastBackupAt={lastBackupAt}
                  lastBackupMeta={lastBackupMeta}
                  lastBackupLocation={lastBackupMeta?.location ?? lastBackupExport?.location ?? null}
                  onUpdateBackupMeta={handleUpdateBackupMeta}
                  homeRemitCurrency={effectiveHomeRemitCurrency}
                  onChangeHomeRemitCurrency={handleChangeHomeRemitCurrency}
                  onSwitchToCloud={handleSwitchToCloud}
                  onSwitchToOffline={handleEnterOfflineMode}
                  userDisplayName={userDisplayName || user?.displayName || 'User'}
                  userEmail={user?.email || ''}
                  onSendPasswordReset={() => void handleSendPasswordReset()}
                  onUpdateAccountPassword={
                    storageMode === 'cloud' && user?.email
                      ? handleUpdateAccountPassword
                      : undefined
                  }
                  onVerifyAccountPassword={
                    storageMode === 'cloud' && user?.email
                      ? handleVerifyAccountPassword
                      : undefined
                  }
                  onSignOut={handleSignOut}
                />
              )}
            </Suspense>
          </main>
        </div>
      </div>

      {/* Fixed Bottom Navigation Bar (Mobile — all 7 destinations) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-neutral-200 bg-white [transform:translateZ(0)] will-change-transform dark:border-neutral-800 dark:bg-[#0E1713] lg:hidden"
      >
        <div className="grid h-[58px] grid-cols-7 items-center px-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`flex min-h-[48px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
                  active
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
                }`}
              >
                <Icon className="h-[19px] w-[19px] shrink-0" />
                <span className="max-w-full truncate text-[10px] font-medium leading-none tracking-tight whitespace-nowrap">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
