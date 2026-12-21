import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, sendPasswordResetEmail, signOut, User } from 'firebase/auth';
import {
  BarChart3,
  HandCoins,
  Home,
  LogOut,
  Moon,
  PlusCircle,
  ReceiptText,
  Settings,
  Sun,
  TrendingUp,
} from 'lucide-react';
import {
  Account,
  AppSettings,
  Category,
  FinanceDatabase,
  Investment,
  InvestmentEntry,
  Loan,
  LoanRepayment,
  NavTab,
  ToastNotice,
  Transaction,
  TransactionType,
} from './types/finance';
import {
  exportDatabaseToJson,
  generateId,
  parseAndValidateBackup,
  saveDatabase,
} from './db/repository';
import { createEmptyDatabase, createSeedDatabase } from './db/seed';
import { auth } from './firebase/config';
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
  downloadTextFile,
  formatMoney,
  getTodayIso,
} from './utils/finance';
import { translations } from './i18n/translations';
import { AuthScreen } from './components/AuthScreen';
import { PWAInstallButton } from './components/PWAInstallButton';
import { DashboardView } from './components/DashboardView';
import { TransactionFormView } from './components/TransactionFormView';
import { TransactionsListView } from './components/TransactionsListView';
import { LoansView } from './components/LoansView';
import { InvestmentsView } from './components/InvestmentsView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ToastStack } from './components/ToastStack';

interface PendingConfirm {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userDisplayName, setUserDisplayName] = useState('');
  const [cloudLoading, setCloudLoading] = useState(false);

  const [db, setDb] = useState<FinanceDatabase>(() => createEmptyDatabase('light'));
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [formInitialType, setFormInitialType] = useState<TransactionType>('expense');
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);

  const t = translations[db.settings.language];

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setUserDisplayName('');
        setCloudLoading(false);
        return;
      }

      setCloudLoading(true);
      try {
        const profile = await ensureUserProfile(
          nextUser.uid,
          nextUser.displayName || nextUser.email?.split('@')[0] || 'User',
          nextUser.email || ''
        );
        setUserDisplayName(profile.username);
        const remoteDb = await loadUserDatabase(nextUser.uid, db.settings.theme);
        setDb(remoteDb);
      } catch (err) {
        console.error('Failed to load user workspace:', err);
        notify('Could not sync cloud data. Please check connection and try again.', 'error');
      } finally {
        setCloudLoading(false);
      }
    });
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mirror state locally for offline resilience and instant reopen
  useEffect(() => {
    if (user) {
      saveDatabase(db);
    }
  }, [db, user]);

  // Sync Tailwind v4 dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (db.settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [db.settings.theme]);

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

  const sarTotal = useMemo(
    () => computeCurrencySummary('SAR', db.accounts, db.transactions).balance,
    [db.accounts, db.transactions]
  );

  const bdtTotal = useMemo(
    () => computeCurrencySummary('BDT', db.accounts, db.transactions).balance,
    [db.accounts, db.transactions]
  );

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
    if (tab !== 'add') setEditingTx(null);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleQuickAdd = (type: TransactionType) => {
    setEditingTx(null);
    setFormInitialType(type);
    setActiveTab('add');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleEditTransaction = (tx: Transaction) => {
    setEditingTx(tx);
    setFormInitialType(tx.type);
    setActiveTab('add');
    window.scrollTo({ top: 0, behavior: 'instant' });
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
        await signOut(auth);
        setActiveTab('home');
        setEditingTx(null);
      },
    });
  };

  // Transactions CRUD
  const handleSaveTransaction = (
    payload: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>,
    editingId?: string
  ) => {
    if (!user) return;
    const now = new Date().toISOString();
    if (editingId) {
      const existing = db.transactions.find((tItem) => tItem.id === editingId);
      if (!existing) return;
      const updated: Transaction = { ...existing, ...payload, updatedAt: now };
      setDb((prev) => ({
        ...prev,
        transactions: prev.transactions.map((tx) => (tx.id === editingId ? updated : tx)),
      }));
      setEditingTx(null);
      void saveTransactionToCloud(user.uid, updated);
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
      void saveTransactionToCloud(user.uid, next);
      notify(t.messages.txSaved, 'success');
    }
  };

  const handleDeleteTransaction = (tx: Transaction) => {
    if (!user) return;
    setPendingConfirm({
      title: t.actions.delete,
      description: `Delete "${tx.description}" (${formatMoney(tx.amount, tx.currency, db.settings.currencyDisplay)})? Account balances and reports will recalculate automatically.`,
      confirmLabel: t.actions.delete,
      destructive: true,
      onConfirm: () => {
        setDb((prev) => ({
          ...prev,
          transactions: prev.transactions.filter((item) => item.id !== tx.id),
        }));
        if (editingTx?.id === tx.id) setEditingTx(null);
        void deleteTransactionFromCloud(user.uid, tx.id);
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
    if (user) {
      void saveSettingsToCloud(user.uid, nextSettings);
    }
  };

  // Accounts CRUD
  const handleSaveAccount = (
    payload: Omit<Account, 'id' | 'createdAt'>,
    editingId?: string
  ) => {
    if (!user) return;
    if (editingId) {
      const existing = db.accounts.find((a) => a.id === editingId);
      if (!existing) return;
      const updated: Account = { ...existing, ...payload };
      setDb((prev) => ({
        ...prev,
        accounts: prev.accounts.map((acc) => (acc.id === editingId ? updated : acc)),
      }));
      void saveAccountToCloud(user.uid, updated);
    } else {
      const created: Account = {
        ...payload,
        id: generateId('acc'),
        createdAt: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        accounts: [...prev.accounts, created],
      }));
      void saveAccountToCloud(user.uid, created);
    }
    notify(t.messages.accountSaved, 'success');
  };

  const handleDeleteAccount = (acc: Account) => {
    if (!user) return;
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
        void deleteAccountFromCloud(user.uid, acc.id);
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
    if (!user) return;
    if (editingId) {
      const existing = db.categories.find((c) => c.id === editingId);
      if (!existing) return;
      const updated: Category = { ...existing, name };
      setDb((prev) => ({
        ...prev,
        categories: prev.categories.map((cat) => (cat.id === editingId ? updated : cat)),
      }));
      void saveCategoryToCloud(user.uid, updated);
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
      void saveCategoryToCloud(user.uid, created);
    }
    notify(t.messages.categorySaved, 'success');
  };

  const handleDeleteCategory = (cat: Category) => {
    if (!user) return;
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
        void deleteCategoryFromCloud(user.uid, cat.id);
        setPendingConfirm(null);
        notify(t.messages.categoryDeleted, 'info');
      },
    });
  };

  // Loans CRUD
  const handleAddLoan = (payload: Omit<Loan, 'id' | 'repayments' | 'createdAt' | 'updatedAt'>) => {
    if (!user) return;
    const now = new Date().toISOString();
    const created: Loan = {
      ...payload,
      id: generateId('loan'),
      repayments: [],
      createdAt: now,
      updatedAt: now,
    };
    setDb((prev) => ({ ...prev, loans: [created, ...prev.loans] }));
    void saveLoanToCloud(user.uid, created);
    notify(t.messages.loanSaved, 'success');
  };

  const handleDeleteLoan = (loan: Loan) => {
    if (!user) return;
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
        void deleteLoanFromCloud(user.uid, loan.id);
        setPendingConfirm(null);
        notify(t.messages.loanDeleted, 'info');
      },
    });
  };

  const handleAddRepayment = (
    loanId: string,
    payload: Omit<LoanRepayment, 'id' | 'createdAt'>,
    linkedAccountId?: string
  ) => {
    if (!user) return;
    const now = new Date().toISOString();
    const loan = db.loans.find((l) => l.id === loanId);
    if (!loan) return;

    let linkedTx: Transaction | null = null;
    if (linkedAccountId) {
      const acc = db.accounts.find((a) => a.id === linkedAccountId);
      if (acc && acc.currency === loan.currency) {
        const isGiven = loan.direction === 'given';
        const fallbackCat = db.categories.find((c) =>
          isGiven ? c.name.toLowerCase().includes('other income') : c.name.toLowerCase().includes('loan')
        );
        linkedTx = {
          id: generateId('tx'),
          type: isGiven ? 'income' : 'expense',
          date: payload.date,
          currency: loan.currency,
          accountId: acc.id,
          categoryId: fallbackCat?.id,
          amount: payload.amount,
          description: isGiven
            ? `Loan repayment from ${loan.counterparty}`
            : `Loan repayment to ${loan.counterparty}`,
          notes: payload.notes,
          createdAt: now,
          updatedAt: now,
        };
      }
    }

    const rep: LoanRepayment = {
      ...payload,
      id: generateId('rep'),
      linkedTransactionId: linkedTx?.id,
      createdAt: now,
    };

    const updatedLoan: Loan = {
      ...loan,
      repayments: [...loan.repayments, rep],
      updatedAt: now,
    };

    setDb((prev) => ({
      ...prev,
      transactions: linkedTx ? [linkedTx, ...prev.transactions] : prev.transactions,
      loans: prev.loans.map((item) => (item.id === loanId ? updatedLoan : item)),
    }));
    void saveLoanToCloud(user.uid, updatedLoan);
    if (linkedTx) void saveTransactionToCloud(user.uid, linkedTx);
    notify(t.messages.repaymentSaved, 'success');
  };

  const handleDeleteRepayment = (loanId: string, repaymentId: string) => {
    if (!user) return;
    const loan = db.loans.find((l) => l.id === loanId);
    if (!loan) return;
    const updatedLoan: Loan = {
      ...loan,
      repayments: loan.repayments.filter((r) => r.id !== repaymentId),
      updatedAt: new Date().toISOString(),
    };
    setDb((prev) => ({
      ...prev,
      loans: prev.loans.map((item) => (item.id === loanId ? updatedLoan : item)),
    }));
    void saveLoanToCloud(user.uid, updatedLoan);
    notify(t.messages.txDeleted, 'info');
  };

  // Investments CRUD
  const handleAddInvestment = (
    payload: Omit<Investment, 'id' | 'entries' | 'createdAt' | 'updatedAt'>
  ) => {
    if (!user) return;
    const now = new Date().toISOString();
    const created: Investment = {
      ...payload,
      id: generateId('inv'),
      entries: [],
      createdAt: now,
      updatedAt: now,
    };
    setDb((prev) => ({ ...prev, investments: [created, ...prev.investments] }));
    void saveInvestmentToCloud(user.uid, created);
    notify(t.messages.investmentSaved, 'success');
  };

  const handleDeleteInvestment = (inv: Investment) => {
    if (!user) return;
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
        void deleteInvestmentFromCloud(user.uid, inv.id);
        setPendingConfirm(null);
        notify(t.messages.investmentDeleted, 'info');
      },
    });
  };

  const handleAddInvestmentEntry = (
    invId: string,
    payload: Omit<InvestmentEntry, 'id' | 'createdAt'>
  ) => {
    if (!user) return;
    const inv = db.investments.find((i) => i.id === invId);
    if (!inv) return;
    const now = new Date().toISOString();
    const entry: InvestmentEntry = {
      ...payload,
      id: generateId('inv-ent'),
      createdAt: now,
    };
    const updatedInv: Investment = {
      ...inv,
      entries: [...inv.entries, entry],
      updatedAt: now,
    };
    setDb((prev) => ({
      ...prev,
      investments: prev.investments.map((item) => (item.id === invId ? updatedInv : item)),
    }));
    void saveInvestmentToCloud(user.uid, updatedInv);
    notify(t.messages.entrySaved, 'success');
  };

  const handleDeleteInvestmentEntry = (invId: string, entryId: string) => {
    if (!user) return;
    const inv = db.investments.find((i) => i.id === invId);
    if (!inv) return;
    const updatedInv: Investment = {
      ...inv,
      entries: inv.entries.filter((e) => e.id !== entryId),
      updatedAt: new Date().toISOString(),
    };
    setDb((prev) => ({
      ...prev,
      investments: prev.investments.map((item) => (item.id === invId ? updatedInv : item)),
    }));
    void saveInvestmentToCloud(user.uid, updatedInv);
    notify(t.messages.txDeleted, 'info');
  };

  // Backup / Restore / Reset
  const handleExportJson = () => {
    const json = exportDatabaseToJson(db);
    downloadTextFile(json, `ruhul-finance-backup-${getTodayIso()}.json`, 'application/json');
    notify(t.messages.backupExported, 'success');
  };

  const handleImportJson = (jsonText: string) => {
    if (!user) return;
    const res = parseAndValidateBackup(jsonText);
    if (!res.valid || !res.data) {
      notify(res.error ?? 'Invalid JSON file.', 'error');
      return;
    }
    const incoming = res.data;
    setPendingConfirm({
      title: t.actions.importJson,
      description: `Restore backup containing ${incoming.accounts.length} accounts, ${incoming.transactions.length} transactions, ${incoming.loans.length} loans, and ${incoming.investments.length} investments? This replaces your cloud data.`,
      confirmLabel: t.actions.confirm,
      onConfirm: async () => {
        const previous = db;
        setDb(incoming);
        setPendingConfirm(null);
        try {
          await replaceUserDatabaseInCloud(user.uid, previous, incoming);
          notify(t.messages.backupRestored, 'success');
        } catch {
          notify('Failed to upload restored backup to cloud.', 'error');
        }
      },
    });
  };

  const handleRequestResetSample = () => {
    if (!user) return;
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
        try {
          await replaceUserDatabaseInCloud(user.uid, previous, sample);
          notify(t.messages.dataResetSample, 'success');
        } catch {
          notify('Could not save sample data to cloud.', 'error');
        }
      },
    });
  };

  const handleRequestClearAll = () => {
    if (!user) return;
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
        try {
          await replaceUserDatabaseInCloud(user.uid, previous, cleared);
          notify(t.messages.dataCleared, 'info');
        } catch {
          notify('Could not clear cloud data.', 'error');
        }
      },
    });
  };

  // Loading gate
  if (!authReady || (user && cloudLoading)) {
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

  // Auth gate
  if (!user) {
    return (
      <>
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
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
        />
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
    <div className="min-h-screen bg-[#F6F8F7] text-[#0F1F18] transition-colors dark:bg-[#0A110E] dark:text-[#EDF4F0]">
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

      <div className="mx-auto flex min-h-screen w-full max-w-[1440px]">
        {/* Desktop Sidebar */}
        <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col border-r border-neutral-200 bg-white px-4 py-6 dark:border-neutral-800 dark:bg-[#0E1713] lg:flex">
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="mb-6 flex items-center gap-2.5 px-2 text-left"
          >
            <img
              src="/pwa-192x192.png"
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
            <div className="flex items-center justify-between px-2 text-xs">
              <span className="font-medium text-neutral-500 dark:text-neutral-400">SAR</span>
              <span className="font-mono font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">
                {formatMoney(sarTotal, 'SAR', db.settings.currencyDisplay)}
              </span>
            </div>
            <div className="flex items-center justify-between px-2 text-xs">
              <span className="font-medium text-neutral-500 dark:text-neutral-400">BDT</span>
              <span className="font-mono font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">
                {formatMoney(bdtTotal, 'BDT', db.settings.currencyDisplay)}
              </span>
            </div>
          </div>

          {/* Account & Quick toggles */}
          <div className="mt-4 space-y-2 border-t border-neutral-100 pt-4 dark:border-neutral-800">
            <div className="flex items-center justify-between gap-2 px-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                  {userDisplayName || user.displayName || 'User'}
                </p>
                <p className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                  {user.email}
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
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Compact Mobile Header */}
          <header className="sticky top-0 z-30 flex h-[50px] items-center justify-between border-b border-neutral-200/80 bg-white/95 px-4 backdrop-blur-md dark:border-neutral-800 dark:bg-[#0E1713]/95 lg:hidden">
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className="flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <img
                src="/pwa-192x192.png"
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
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-5 sm:px-6 lg:px-8 lg:pb-10 lg:pt-8">
            {activeTab === 'home' && (
              <DashboardView
                accounts={db.accounts}
                categories={db.categories}
                transactions={db.transactions}
                currencyDisplay={db.settings.currencyDisplay}
                t={t}
                onNavigate={navigateTo}
                onQuickAdd={handleQuickAdd}
                onEditTransaction={handleEditTransaction}
                onDeleteTransaction={handleDeleteTransaction}
              />
            )}

            {activeTab === 'add' && (
              <TransactionFormView
                accounts={db.accounts}
                categories={db.categories}
                defaultCurrency={db.settings.defaultCurrency}
                initialType={formInitialType}
                editingTransaction={editingTx}
                t={t}
                onSave={handleSaveTransaction}
                onCancelEdit={() => {
                  setEditingTx(null);
                  navigateTo('transactions');
                }}
                onNotify={notify}
              />
            )}

            {activeTab === 'transactions' && (
              <TransactionsListView
                accounts={db.accounts}
                categories={db.categories}
                transactions={db.transactions}
                currencyDisplay={db.settings.currencyDisplay}
                t={t}
                onEdit={handleEditTransaction}
                onDelete={handleDeleteTransaction}
              />
            )}

            {activeTab === 'loans' && (
              <LoansView
                loans={db.loans}
                accounts={db.accounts}
                defaultCurrency={db.settings.defaultCurrency}
                currencyDisplay={db.settings.currencyDisplay}
                t={t}
                onAddLoan={handleAddLoan}
                onDeleteLoan={handleDeleteLoan}
                onAddRepayment={handleAddRepayment}
                onDeleteRepayment={handleDeleteRepayment}
              />
            )}

            {activeTab === 'investments' && (
              <InvestmentsView
                investments={db.investments}
                defaultCurrency={db.settings.defaultCurrency}
                currencyDisplay={db.settings.currencyDisplay}
                t={t}
                onAddInvestment={handleAddInvestment}
                onDeleteInvestment={handleDeleteInvestment}
                onAddEntry={handleAddInvestmentEntry}
                onDeleteEntry={handleDeleteInvestmentEntry}
              />
            )}

            {activeTab === 'reports' && (
              <ReportsView
                accounts={db.accounts}
                categories={db.categories}
                transactions={db.transactions}
                currencyDisplay={db.settings.currencyDisplay}
                defaultCurrency={db.settings.defaultCurrency}
                t={t}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                accounts={db.accounts}
                categories={db.categories}
                settings={db.settings}
                accountBalances={accountBalances}
                transactionCountByAccount={transactionCountByAccount}
                t={t}
                onUpdateSettings={handleUpdateSettings}
                onSaveAccount={handleSaveAccount}
                onDeleteAccount={handleDeleteAccount}
                onSaveCategory={handleSaveCategory}
                onDeleteCategory={handleDeleteCategory}
                onExportJson={handleExportJson}
                onImportJson={handleImportJson}
                onRequestResetSample={handleRequestResetSample}
                onRequestClearAll={handleRequestClearAll}
                userDisplayName={userDisplayName || user.displayName || 'User'}
                userEmail={user.email || ''}
                onSendPasswordReset={() => void handleSendPasswordReset()}
                onSignOut={handleSignOut}
              />
            )}
          </main>
        </div>
      </div>

      {/* Fixed Bottom Navigation Bar (Mobile — all 7 destinations) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-neutral-200 bg-white/95 backdrop-blur-md dark:border-neutral-800 dark:bg-[#0E1713]/95 lg:hidden"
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
