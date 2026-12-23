import React, { useRef, useState } from 'react';
import {
  Cloud,
  Download,
  KeyRound,
  LogOut,
  Moon,
  Pencil,
  Plus,
  RotateCcw,
  Share2,
  Smartphone,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { StorageMode } from '../db/repository';
import { PWAInstallButton } from './PWAInstallButton';
import {
  Account,
  AccountType,
  AppSettings,
  Category,
  Currency,
} from '../types/finance';
import { Translations } from '../i18n/translations';
import { formatMoney } from '../utils/finance';

interface SettingsViewProps {
  accounts: Account[];
  categories: Category[];
  settings: AppSettings;
  accountBalances: Record<string, number>;
  transactionCountByAccount: Record<string, number>;
  t: Translations;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSaveAccount: (
    account: Omit<Account, 'id' | 'createdAt'>,
    editingId?: string
  ) => void;
  onDeleteAccount: (account: Account) => void;
  onSaveCategory: (
    name: string,
    type: 'income' | 'expense',
    editingId?: string
  ) => void;
  onDeleteCategory: (cat: Category) => void;
  onExportJson: () => void | Promise<void>;
  onShareLastBackup?: () => void | Promise<void>;
  canShareLastBackup?: boolean;
  onImportJson: (jsonText: string) => void;
  onRequestResetSample: () => void;
  onRequestClearAll: () => void;
  storageMode: StorageMode;
  lastBackupAt: string | null;
  lastBackupLocation?: string | null;
  onSwitchToCloud: () => void;
  onSwitchToOffline: () => void;
  userDisplayName: string;
  userEmail: string;
  onSendPasswordReset: () => void;
  onSignOut: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  accounts,
  categories,
  settings,
  accountBalances,
  transactionCountByAccount,
  t,
  onUpdateSettings,
  onSaveAccount,
  onDeleteAccount,
  onSaveCategory,
  onDeleteCategory,
  onExportJson,
  onShareLastBackup,
  canShareLastBackup = false,
  onImportJson,
  onRequestResetSample,
  onRequestClearAll,
  storageMode,
  lastBackupAt,
  lastBackupLocation,
  onSwitchToCloud,
  onSwitchToOffline,
  userDisplayName,
  userEmail,
  onSendPasswordReset,
  onSignOut,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Account editor state
  const [editingAccId, setEditingAccId] = useState<string | null>(null);
  const [accName, setAccName] = useState('');
  const [accCurrency, setAccCurrency] = useState<Currency>('SAR');
  const [accType, setAccType] = useState<AccountType>('bank');
  const [accOpening, setAccOpening] = useState('0');
  const [accNotes, setAccNotes] = useState('');
  const [showAccForm, setShowAccForm] = useState(false);

  // Category editor state
  const [catTab, setCatTab] = useState<'income' | 'expense'>('expense');
  const [catName, setCatName] = useState('');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);

  const resetAccForm = () => {
    setEditingAccId(null);
    setAccName('');
    setAccCurrency('SAR');
    setAccType('bank');
    setAccOpening('0');
    setAccNotes('');
  };

  const handleEditAccount = (acc: Account) => {
    setEditingAccId(acc.id);
    setAccName(acc.name);
    setAccCurrency(acc.currency);
    setAccType(acc.type);
    setAccOpening(String(acc.openingBalance));
    setAccNotes(acc.notes ?? '');
    setShowAccForm(true);
  };

  const handleSubmitAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!accName.trim()) return;
    const opening = Number(accOpening);
    onSaveAccount(
      {
        name: accName.trim(),
        currency: accCurrency,
        type: accType,
        openingBalance: Number.isFinite(opening) ? opening : 0,
        notes: accNotes.trim() || undefined,
      },
      editingAccId ?? undefined
    );
    resetAccForm();
    setShowAccForm(false);
  };

  const handleSubmitCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    onSaveCategory(catName.trim(), catTab, editingCatId ?? undefined);
    setCatName('');
    setEditingCatId(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const inputClass =
    'min-h-[42px] w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100';

  const activeCategories = categories.filter((c) => c.type === catTab);

  return (
    <div className="animate-rf-in space-y-6 pb-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
          {t.settings.title}
        </h1>
        <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
          {t.settings.subtitle}
        </p>
      </div>

      {/* Account & Security */}
      <section className="flex flex-col gap-4 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18] sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          {storageMode === 'offline' ? (
            <>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <Smartphone className="h-3.5 w-3.5" />
                <span>
                  {settings.language === 'bn'
                    ? 'অফলাইন মোড (ফোনে সেভ করা)'
                    : 'Offline Mode · Stored on Phone'}
                </span>
              </p>
              <p className="mt-0.5 text-lg font-semibold text-neutral-900 dark:text-neutral-50">
                {settings.language === 'bn' ? 'লোকাল হিসাব' : 'Local Workspace'}
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {settings.language === 'bn'
                  ? 'সব হিসাব আপনার ফোনেই আছে। অ্যাপ আনইনস্টল করার আগে নিচে থেকে Google Drive ব্যাকাপ নিন।'
                  : 'All data stays on this phone. Save a Google Drive backup below before uninstalling.'}
              </p>
            </>
          ) : (
            <>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <Cloud className="h-3.5 w-3.5" />
                <span>
                  {settings.language === 'bn' ? 'সাইন-ইন করা একাউন্ট (ক্লাউড সিঙ্ক)' : 'Signed-in Account · Cloud Sync'}
                </span>
              </p>
              <p className="mt-0.5 truncate text-lg font-semibold text-neutral-900 dark:text-neutral-50">
                {userDisplayName}
              </p>
              <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                {userEmail}
              </p>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PWAInstallButton
            label={settings.language === 'bn' ? 'অ্যাপ ইনস্টল' : 'Install App'}
          />
          {storageMode === 'offline' ? (
            <button
              type="button"
              onClick={onSwitchToCloud}
              className="flex min-h-[42px] items-center gap-2 rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600"
            >
              <Cloud className="h-3.5 w-3.5" />
              <span className="whitespace-nowrap">
                {settings.language === 'bn' ? 'ক্লাউড লগইন করুন' : 'Sign In to Cloud'}
              </span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onSwitchToOffline}
                className="flex min-h-[42px] items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span className="whitespace-nowrap">
                  {settings.language === 'bn' ? 'অফলাইন মোড' : 'Offline Mode'}
                </span>
              </button>
              <button
                type="button"
                onClick={onSendPasswordReset}
                className="flex min-h-[42px] items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span className="whitespace-nowrap">
                  {settings.language === 'bn' ? 'পাসওয়ার্ড রিসেট' : 'Reset Password'}
                </span>
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="flex min-h-[42px] items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="whitespace-nowrap">
                  {settings.language === 'bn' ? 'লগআউট' : 'Sign Out'}
                </span>
              </button>
            </>
          )}
        </div>
      </section>

      {/* Preferences */}
      <section className="grid grid-cols-1 gap-4 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18] sm:grid-cols-2">
        {/* Language */}
        <div>
          <p className="mb-2 text-xs font-semibold text-neutral-600 dark:text-neutral-300">
            {t.settings.language}
          </p>
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800">
            <button
              type="button"
              onClick={() => onUpdateSettings({ language: 'en' })}
              className={`min-h-[38px] rounded-lg text-sm font-semibold transition-colors ${
                settings.language === 'en'
                  ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                  : 'text-neutral-600 dark:text-neutral-300'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ language: 'bn' })}
              className={`min-h-[38px] rounded-lg text-sm font-semibold transition-colors ${
                settings.language === 'bn'
                  ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                  : 'text-neutral-600 dark:text-neutral-300'
              }`}
            >
              বাংলা
            </button>
          </div>
        </div>

        {/* Theme */}
        <div>
          <p className="mb-2 text-xs font-semibold text-neutral-600 dark:text-neutral-300">
            {t.settings.theme}
          </p>
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800">
            <button
              type="button"
              onClick={() => onUpdateSettings({ theme: 'light' })}
              className={`flex min-h-[38px] items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors ${
                settings.theme === 'light'
                  ? 'bg-emerald-700 text-white'
                  : 'text-neutral-600 dark:text-neutral-300'
              }`}
            >
              <Sun className="h-4 w-4" />
              <span>{t.settings.light}</span>
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ theme: 'dark' })}
              className={`flex min-h-[38px] items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors ${
                settings.theme === 'dark'
                  ? 'bg-emerald-600 text-white'
                  : 'text-neutral-600 dark:text-neutral-300'
              }`}
            >
              <Moon className="h-4 w-4" />
              <span>{t.settings.dark}</span>
            </button>
          </div>
        </div>

        {/* Currency Display */}
        <div>
          <p className="mb-2 text-xs font-semibold text-neutral-600 dark:text-neutral-300">
            {t.settings.currencyDisplay}
          </p>
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800">
            <button
              type="button"
              onClick={() => onUpdateSettings({ currencyDisplay: 'code' })}
              className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                settings.currencyDisplay === 'code'
                  ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-700 dark:text-white'
                  : 'text-neutral-600 dark:text-neutral-300'
              }`}
            >
              {t.settings.currencyCode}
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ currencyDisplay: 'symbol' })}
              className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                settings.currencyDisplay === 'symbol'
                  ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-700 dark:text-white'
                  : 'text-neutral-600 dark:text-neutral-300'
              }`}
            >
              {t.settings.currencySymbol}
            </button>
          </div>
        </div>

        {/* Default Currency */}
        <div>
          <p className="mb-2 text-xs font-semibold text-neutral-600 dark:text-neutral-300">
            {t.settings.defaultCurrency}
          </p>
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800">
            {(['SAR', 'BDT'] as const).map((curr) => (
              <button
                key={curr}
                type="button"
                onClick={() => onUpdateSettings({ defaultCurrency: curr })}
                className={`min-h-[38px] rounded-lg text-sm font-semibold transition-colors ${
                  settings.defaultCurrency === curr
                    ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-700 dark:text-white'
                    : 'text-neutral-600 dark:text-neutral-300'
                }`}
              >
                {curr}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Bank Accounts & Wallets Management */}
      <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
            {t.settings.accountsTitle}
          </h2>
          <button
            type="button"
            onClick={() => {
              resetAccForm();
              setShowAccForm((p) => !p);
            }}
            className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600"
          >
            <Plus className="h-4 w-4" />
            <span>{t.actions.addAccount}</span>
          </button>
        </div>

        {showAccForm && (
          <form
            onSubmit={handleSubmitAccount}
            className="mb-5 space-y-3 rounded-xl bg-neutral-50 p-4 dark:bg-[#0D1612]"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                  {t.form.accountName}
                </label>
                <input
                  type="text"
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  placeholder="e.g. Al Rajhi Bank"
                  className={inputClass}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                  {t.form.currency}
                </label>
                <select
                  value={accCurrency}
                  disabled={Boolean(editingAccId && (transactionCountByAccount[editingAccId] ?? 0) > 0)}
                  onChange={(e) => setAccCurrency(e.target.value as Currency)}
                  className={inputClass}
                >
                  <option value="SAR">SAR</option>
                  <option value="BDT">BDT</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                  {t.form.accountType}
                </label>
                <select
                  value={accType}
                  onChange={(e) => setAccType(e.target.value as AccountType)}
                  className={inputClass}
                >
                  <option value="bank">{t.form.bank}</option>
                  <option value="wallet">{t.form.wallet}</option>
                  <option value="cash">{t.form.cash}</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                  {t.form.openingBalance}
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={accOpening}
                  onChange={(e) => setAccOpening(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                className="min-h-[40px] rounded-xl bg-emerald-700 px-5 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                {editingAccId ? t.actions.update : t.actions.save}
              </button>
              <button
                type="button"
                onClick={resetAccForm}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-4 text-xs font-medium text-neutral-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t.actions.reset}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  resetAccForm();
                  setShowAccForm(false);
                }}
                className="min-h-[40px] px-3 text-xs font-medium text-neutral-500"
              >
                {t.actions.cancel}
              </button>
            </div>
          </form>
        )}

        <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
          {accounts.map((acc) => {
            const txCount = transactionCountByAccount[acc.id] ?? 0;
            return (
              <div key={acc.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">
                    {acc.name}
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {acc.currency} · <span className="capitalize">{acc.type}</span> · {txCount} transactions
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-semibold tabular-nums text-neutral-800 dark:text-neutral-200">
                    {formatMoney(accountBalances[acc.id] ?? 0, acc.currency, settings.currencyDisplay)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleEditAccount(acc)}
                    aria-label={t.actions.edit}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-100 hover:text-emerald-700 dark:hover:bg-neutral-800"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteAccount(acc)}
                    aria-label={t.actions.delete}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-neutral-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Categories Management */}
      <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
            {t.settings.categoriesTitle}
          </h2>
          <div className="flex items-center gap-1 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800">
            <button
              type="button"
              onClick={() => {
                setCatTab('expense');
                setEditingCatId(null);
                setCatName('');
              }}
              className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold ${
                catTab === 'expense'
                  ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-700 dark:text-white'
                  : 'text-neutral-600 dark:text-neutral-300'
              }`}
            >
              {t.settings.expenseCategories}
            </button>
            <button
              type="button"
              onClick={() => {
                setCatTab('income');
                setEditingCatId(null);
                setCatName('');
              }}
              className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold ${
                catTab === 'income'
                  ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-700 dark:text-white'
                  : 'text-neutral-600 dark:text-neutral-300'
              }`}
            >
              {t.settings.incomeCategories}
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmitCategory} className="mb-4 flex flex-wrap gap-2">
          <input
            type="text"
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            placeholder={editingCatId ? 'Update category name' : `New ${catTab} category name`}
            className="min-h-[42px] flex-1 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 text-sm outline-none focus:border-emerald-600 focus:bg-white dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
            required
          />
          <button
            type="submit"
            className="min-h-[42px] rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600"
          >
            {editingCatId ? t.actions.update : t.actions.addCategory}
          </button>
          {editingCatId && (
            <button
              type="button"
              onClick={() => {
                setEditingCatId(null);
                setCatName('');
              }}
              className="min-h-[42px] px-3 text-xs font-medium text-neutral-500"
            >
              {t.actions.cancel}
            </button>
          )}
        </form>

        <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
          {activeCategories.map((cat) => (
            <div
              key={cat.id}
              className="flex items-center justify-between border-b border-neutral-100 py-2.5 text-sm dark:border-neutral-800"
            >
              <span className="truncate text-neutral-800 dark:text-neutral-200">{cat.name}</span>
              <div className="flex items-center">
                <button
                  type="button"
                  onClick={() => {
                    setEditingCatId(cat.id);
                    setCatName(cat.name);
                  }}
                  aria-label={t.actions.edit}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-100 hover:text-emerald-700 dark:hover:bg-neutral-800"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteCategory(cat)}
                  aria-label={t.actions.delete}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Backup & Restore + Reset Data */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]">
          <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
            {settings.language === 'bn'
              ? 'Google Drive / ফোন ব্যাকাপ ও রিস্টোর'
              : 'Google Drive / Phone Backup & Restore'}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-neutral-500 dark:text-neutral-400">
            {settings.language === 'bn'
              ? 'ব্যাকাপ বাটনে চাপলে ফোনে ফাইল সেভ হবে এবং শেয়ার মেনু থেকে সরাসরি Google Drive-এ রাখতে পারবেন। পরে নতুন ফোনে বা অ্যাপ আবার ইনস্টল করে সেই ফাইলটি বেছে নিলেই আগের সব হিসাব ফিরে আসবে।'
              : 'Tap Backup to save a JSON file on your phone and share it straight to Google Drive. Restore that file anytime on any device or after reinstalling to continue your exact records.'}
          </p>
          <div className="mt-3 rounded-xl bg-neutral-50 px-3.5 py-2.5 text-xs text-neutral-600 dark:bg-[#0D1612] dark:text-neutral-300">
            <span className="font-semibold">
              {settings.language === 'bn' ? 'সর্বশেষ ব্যাকাপ: ' : 'Last Backup: '}
            </span>
            {lastBackupAt ? (
              <span>
                {new Date(lastBackupAt).toLocaleString(
                  settings.language === 'bn' ? 'bn-BD' : 'en-US',
                  { dateStyle: 'medium', timeStyle: 'short' }
                )}
              </span>
            ) : (
              <span className="text-neutral-500 dark:text-neutral-400">
                {settings.language === 'bn' ? 'এখনো ব্যাকাপ নেওয়া হয়নি' : 'Not backed up yet'}
              </span>
            )}
            {lastBackupLocation && (
              <p className="mt-1 truncate text-[11px] text-emerald-700 dark:text-emerald-400">
                {settings.language === 'bn' ? 'সেভ লোকেশন: ' : 'Saved to: '}
                {lastBackupLocation}
              </p>
            )}
          </div>
          <div className="mt-4 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => void onExportJson()}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600"
            >
              <Download className="h-4 w-4 shrink-0" />
              <span className="whitespace-nowrap">
                {settings.language === 'bn'
                  ? 'ফোন / Google Drive-এ ব্যাকাপ'
                  : 'Backup to Phone / Drive'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <Upload className="h-4 w-4 shrink-0" />
              <span className="whitespace-nowrap">
                {settings.language === 'bn'
                  ? 'ব্যাকাপ ফাইল থেকে রিস্টোর'
                  : 'Restore from Backup File'}
              </span>
            </button>
            {canShareLastBackup && onShareLastBackup && (
              <button
                type="button"
                onClick={() => void onShareLastBackup()}
                className="flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
              >
                <Share2 className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">
                  {settings.language === 'bn' ? 'Google Drive-এ শেয়ার' : 'Share to Drive'}
                </span>
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json,text/plain,*/*"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>
        </section>

        <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]">
          <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
            {t.settings.dangerTitle}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-neutral-500 dark:text-neutral-400">
            {t.settings.dangerDesc}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onRequestResetSample}
              className="min-h-[44px] rounded-xl border border-neutral-200 bg-white px-4 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
            >
              {t.actions.loadSample}
            </button>
            <button
              type="button"
              onClick={onRequestClearAll}
              className="min-h-[44px] rounded-xl border border-rose-200 bg-rose-50 px-4 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
            >
              {t.actions.clearAll}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
