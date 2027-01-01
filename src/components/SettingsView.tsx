import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Cloud,
  Download,
  Eye,
  EyeOff,
  FileText,
  Folder,
  GripVertical,
  HardDrive,
  Info,
  KeyRound,
  Landmark,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Moon,
  Palette,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldCheck,
  Smartphone,
  Sun,
  Tags,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  AutoBackupInterval,
  BackupMeta,
  getNextAutoBackupAt,
  getSettingsHiddenSections,
  setSettingsHiddenSections,
  SettingsHiddenSections,
  StorageMode,
} from '../db/repository';
import { PWAInstallButton } from './PWAInstallButton';
import { SecureNotesSection } from './SecureNotesSection';
import {
  Account,
  AccountType,
  AppSettings,
  Category,
  Currency,
} from '../types/finance';
import { Translations } from '../i18n/translations';
import { formatMoney, isRemittanceCategoryName } from '../utils/finance';
import {
  getActiveCurrencies,
  getCurrencyInfo,
  getCurrencyName,
  getGroupedCurrencies,
  REGION_LABELS,
} from '../utils/currencies';
import { hashEditPin, verifyEditPin } from '../utils/editLock';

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
  hiddenCategoryIds?: string[];
  onToggleHideCategory?: (categoryId: string) => void;
  onMoveAccount?: (accountId: string, direction: 'up' | 'down') => void;
  onMoveCategory?: (
    categoryId: string,
    type: 'income' | 'expense',
    direction: 'up' | 'down'
  ) => void;
  onReorderAccounts?: (nextIds: string[]) => void;
  onReorderCategories?: (nextVisibleIds: string[], type: 'income' | 'expense') => void;
  onExportJson: () => void | Promise<void>;
  onShareLastBackup?: () => void | Promise<void>;
  canShareLastBackup?: boolean;
  onImportJson: (jsonText: string) => void;
  onRequestResetSample: () => void;
  onRequestClearAll: () => void;
  storageMode: StorageMode;
  autoBackupInterval: AutoBackupInterval;
  onChangeAutoBackupInterval: (interval: AutoBackupInterval) => void;
  onRunAutoBackupNow: () => void | Promise<void>;
  lastBackupAt: string | null;
  lastBackupMeta?: BackupMeta | null;
  lastBackupLocation?: string | null;
  onUpdateBackupMeta?: (
    patch: Partial<Pick<BackupMeta, 'driveEmail' | 'driveFolder' | 'savedToDrive'>>
  ) => void;
  homeRemitCurrency: Currency;
  onChangeHomeRemitCurrency: (curr: Currency) => void;
  onSwitchToCloud: () => void;
  onSwitchToOffline: () => void;
  userDisplayName: string;
  userEmail: string;
  onSendPasswordReset: () => void;
  onVerifyAccountPassword?: (password: string) => Promise<boolean>;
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
  hiddenCategoryIds = [],
  onToggleHideCategory,
  onMoveAccount,
  onMoveCategory,
  onReorderAccounts,
  onReorderCategories,
  onExportJson,
  onShareLastBackup,
  canShareLastBackup = false,
  onImportJson,
  onRequestResetSample,
  onRequestClearAll,
  storageMode,
  autoBackupInterval,
  onChangeAutoBackupInterval,
  onRunAutoBackupNow,
  lastBackupAt,
  lastBackupMeta,
  lastBackupLocation,
  onUpdateBackupMeta,
  homeRemitCurrency,
  onChangeHomeRemitCurrency,
  onSwitchToCloud,
  onSwitchToOffline,
  userDisplayName,
  userEmail,
  onSendPasswordReset,
  onVerifyAccountPassword,
  onSignOut,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const catInputRef = useRef<HTMLInputElement | null>(null);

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
  const [addOverviewCurr, setAddOverviewCurr] = useState<Currency>('USD');
  const [editingBackupInfo, setEditingBackupInfo] = useState(false);
  const [showBackupDetails, setShowBackupDetails] = useState(false);
  const [showSecurityDetails, setShowSecurityDetails] = useState(false);
  const [draftDriveEmail, setDraftDriveEmail] = useState('');
  const [draftDriveFolder, setDraftDriveFolder] = useState('');
  const [hiddenSections, setHiddenSections] = useState<SettingsHiddenSections>(() =>
    getSettingsHiddenSections()
  );
  const [reorderAccounts, setReorderAccounts] = useState(false);
  const [reorderCategories, setReorderCategories] = useState(false);
  const [draggingAccId, setDraggingAccId] = useState<string | null>(null);
  const [dragAccIds, setDragAccIds] = useState<string[] | null>(null);
  const dragAccIdsRef = useRef<string[] | null>(null);
  const [draggingCatId, setDraggingCatId] = useState<string | null>(null);
  const [dragCatIds, setDragCatIds] = useState<string[] | null>(null);
  const dragCatIdsRef = useRef<string[] | null>(null);

  const moveArrayItem = (ids: string[], fromId: string, toId: string): string[] => {
    if (fromId === toId) return ids;
    const fromIdx = ids.indexOf(fromId);
    const toIdx = ids.indexOf(toId);
    if (fromIdx === -1 || toIdx === -1) return ids;
    const next = [...ids];
    const [item] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, item);
    return next;
  };

  const handleAccountDragStart = (e: React.PointerEvent, id: string) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const initial = accounts.map((a) => a.id);
    dragAccIdsRef.current = initial;
    setDragAccIds(initial);
    setDraggingAccId(id);
  };

  const handleAccountDragMove = (e: React.PointerEvent) => {
    if (!draggingAccId || !dragAccIdsRef.current) return;
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-drag-account-id]');
    const targetId = hit?.getAttribute('data-drag-account-id');
    if (targetId && targetId !== draggingAccId) {
      const next = moveArrayItem(dragAccIdsRef.current, draggingAccId, targetId);
      if (next !== dragAccIdsRef.current) {
        dragAccIdsRef.current = next;
        setDragAccIds(next);
      }
    }
  };

  const handleAccountDragEnd = () => {
    const finalIds = dragAccIdsRef.current;
    dragAccIdsRef.current = null;
    setDraggingAccId(null);
    setDragAccIds(null);
    if (finalIds && onReorderAccounts) {
      onReorderAccounts(finalIds);
    }
  };

  const handleCategoryDragStart = (e: React.PointerEvent, id: string, visibleIds: string[]) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragCatIdsRef.current = visibleIds;
    setDragCatIds(visibleIds);
    setDraggingCatId(id);
  };

  const handleCategoryDragMove = (e: React.PointerEvent) => {
    if (!draggingCatId || !dragCatIdsRef.current) return;
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-drag-category-id]');
    const targetId = hit?.getAttribute('data-drag-category-id');
    if (targetId && targetId !== draggingCatId) {
      const next = moveArrayItem(dragCatIdsRef.current, draggingCatId, targetId);
      if (next !== dragCatIdsRef.current) {
        dragCatIdsRef.current = next;
        setDragCatIds(next);
      }
    }
  };

  const handleCategoryDragEnd = (type: 'income' | 'expense') => {
    const finalIds = dragCatIdsRef.current;
    dragCatIdsRef.current = null;
    setDraggingCatId(null);
    setDragCatIds(null);
    if (finalIds && onReorderCategories) {
      onReorderCategories(finalIds, type);
    }
  };

  // Auto-hide Edit & Delete Lock help text on scroll or when leaving/closing the app
  useEffect(() => {
    if (!showSecurityDetails) return;
    const startY = typeof window !== 'undefined' ? window.scrollY : 0;
    const handleScroll = (e: Event) => {
      const target = e.target;
      if (target === document || target === window) {
        if (Math.abs(window.scrollY - startY) > 12) {
          setShowSecurityDetails(false);
        }
      } else {
        setShowSecurityDetails(false);
      }
    };
    const handleVisibility = () => {
      if (document.hidden) setShowSecurityDetails(false);
    };
    const handlePageHide = () => setShowSecurityDetails(false);

    window.addEventListener('scroll', handleScroll, { passive: true, capture: true });
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('scroll', handleScroll, { capture: true });
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [showSecurityDetails]);

  // Edit & Delete Lock PIN modal state
  type PinModalMode = 'setup' | 'verify_toggle' | 'change_pin' | 'reset_pin';
  const [pinModalMode, setPinModalMode] = useState<PinModalMode | null>(null);
  const [pinTargetLockEnabled, setPinTargetLockEnabled] = useState<boolean>(false);
  const [pinCurrentInput, setPinCurrentInput] = useState('');
  const [pinNewInput, setPinNewInput] = useState('');
  const [pinConfirmInput, setPinConfirmInput] = useState('');
  const [resetAccountPassword, setResetAccountPassword] = useState('');
  const [resetVerifiedForNewPin, setResetVerifiedForNewPin] = useState(false);
  const [pinError, setPinError] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [pinFeedback, setPinFeedback] = useState('');

  useEffect(() => {
    if (!pinModalMode) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !pinBusy) {
        setPinModalMode(null);
        setPinError('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [pinModalMode, pinBusy]);

  useEffect(() => {
    if (!pinFeedback) return;
    const timer = window.setTimeout(() => setPinFeedback(''), 4500);
    return () => window.clearTimeout(timer);
  }, [pinFeedback]);

  const editLockEnabled = Boolean(settings.editLockEnabled);
  const allowEditAnytime = !editLockEnabled;
  const hasEditPin = Boolean(settings.editLockPinHash && settings.editLockPinSalt);

  const openPinModal = (mode: PinModalMode, targetLock = editLockEnabled) => {
    setPinModalMode(mode);
    setPinTargetLockEnabled(targetLock);
    setPinCurrentInput('');
    setPinNewInput('');
    setPinConfirmInput('');
    setResetAccountPassword('');
    setResetVerifiedForNewPin(false);
    setPinError('');
  };

  const closePinModal = () => {
    if (pinBusy) return;
    setPinModalMode(null);
    setPinError('');
  };

  const handleToggleEditAllowClick = () => {
    const nextLockEnabled = !editLockEnabled;
    if (!hasEditPin) {
      openPinModal('setup', nextLockEnabled);
    } else {
      openPinModal('verify_toggle', nextLockEnabled);
    }
  };

  const handlePinModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinModalMode) return;
    setPinError('');
    setPinBusy(true);
    try {
      if (pinModalMode === 'setup') {
        const nextPin = pinNewInput.trim();
        if (nextPin.length < 4) {
          setPinError(
            isBn
              ? 'পিন বা পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।'
              : 'PIN or password must be at least 4 characters.'
          );
          return;
        }
        if (nextPin !== pinConfirmInput.trim()) {
          setPinError(
            isBn
              ? 'দুইবার দেয়া পিন/পাসওয়ার্ড মেলেনি।'
              : 'PIN confirmation does not match.'
          );
          return;
        }
        const { hash, salt } = await hashEditPin(nextPin);
        onUpdateSettings({
          editLockPinHash: hash,
          editLockPinSalt: salt,
          editLockEnabled: pinTargetLockEnabled,
        });
        setPinModalMode(null);
        setPinFeedback(
          pinTargetLockEnabled
            ? isBn
              ? 'পিন সেট হয়েছে এবং ২ দিন পর এডিট লক চালু হয়েছে।'
              : 'PIN set and 2-day edit lock enabled.'
            : isBn
              ? 'পিন সেট হয়েছে এবং যেকোনো সময় এডিট অনুমতি চালু রয়েছে।'
              : 'PIN set and editing anytime is enabled.'
        );
        return;
      }

      if (pinModalMode === 'verify_toggle') {
        const ok = await verifyEditPin(
          pinCurrentInput.trim(),
          settings.editLockPinHash,
          settings.editLockPinSalt
        );
        if (!ok) {
          setPinError(
            isBn ? 'ভুল পিন বা পাসওয়ার্ড। আবার চেষ্টা করুন।' : 'Incorrect PIN or password.'
          );
          return;
        }
        onUpdateSettings({ editLockEnabled: pinTargetLockEnabled });
        setPinModalMode(null);
        setPinFeedback(
          pinTargetLockEnabled
            ? isBn
              ? 'এখন ২ দিন পর কোনো এন্ট্রি এডিট বা ডিলিট করা যাবে না।'
              : 'Edit lock enabled: entries older than 2 days are locked.'
            : isBn
              ? 'এখন যেকোনো সময় সব এন্ট্রি এডিট ও ডিলিট করা যাবে।'
              : 'Allow edit anytime enabled for all records.'
        );
        return;
      }

      if (pinModalMode === 'change_pin') {
        const ok = await verifyEditPin(
          pinCurrentInput.trim(),
          settings.editLockPinHash,
          settings.editLockPinSalt
        );
        if (!ok) {
          setPinError(
            isBn ? 'বর্তমান পিন বা পাসওয়ার্ড সঠিক নয়।' : 'Current PIN or password is incorrect.'
          );
          return;
        }
        const nextPin = pinNewInput.trim();
        if (nextPin.length < 4) {
          setPinError(
            isBn
              ? 'নতুন পিন/পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।'
              : 'New PIN or password must be at least 4 characters.'
          );
          return;
        }
        if (nextPin !== pinConfirmInput.trim()) {
          setPinError(
            isBn ? 'নতুন পিন দুইবার মেলেনি।' : 'New PIN confirmation does not match.'
          );
          return;
        }
        const { hash, salt } = await hashEditPin(nextPin);
        onUpdateSettings({
          editLockPinHash: hash,
          editLockPinSalt: salt,
        });
        setPinModalMode(null);
        setPinFeedback(isBn ? 'পিন সফলভাবে পরিবর্তন হয়েছে।' : 'PIN updated successfully.');
        return;
      }

      if (pinModalMode === 'reset_pin') {
        if (!resetVerifiedForNewPin) {
          if (!onVerifyAccountPassword) {
            setPinError(
              isBn
                ? 'রিসেট করতে ক্লাউড একাউন্টে লগইন থাকতে হবে।'
                : 'Sign in to your Cloud account to verify and reset the PIN.'
            );
            return;
          }
          if (!resetAccountPassword.trim()) {
            setPinError(
              isBn
                ? 'আপনার একাউন্ট লগইন পাসওয়ার্ড দিন।'
                : 'Enter your account login password.'
            );
            return;
          }
          const verified = await onVerifyAccountPassword(resetAccountPassword);
          if (!verified) {
            setPinError(
              isBn
                ? 'একাউন্ট পাসওয়ার্ড সঠিক নয়। ভুলে গেলে নিচের লিংকে চাপ দিয়ে ইমেইলে পাসওয়ার্ড রিসেট করুন।'
                : 'Incorrect account password. Use the email reset link below if forgotten.'
            );
            return;
          }
          setResetVerifiedForNewPin(true);
          setResetAccountPassword('');
          setPinNewInput('');
          setPinConfirmInput('');
          return;
        }

        const nextPin = pinNewInput.trim();
        if (nextPin.length < 4) {
          setPinError(
            isBn
              ? 'নতুন পিন/পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।'
              : 'New PIN or password must be at least 4 characters.'
          );
          return;
        }
        if (nextPin !== pinConfirmInput.trim()) {
          setPinError(
            isBn ? 'নতুন পিন দুইবার মেলেনি।' : 'New PIN confirmation does not match.'
          );
          return;
        }
        const { hash, salt } = await hashEditPin(nextPin);
        onUpdateSettings({
          editLockPinHash: hash,
          editLockPinSalt: salt,
        });
        setPinModalMode(null);
        setResetVerifiedForNewPin(false);
        setPinFeedback(
          isBn ? 'নতুন পিন সফলভাবে রিসেট হয়েছে।' : 'PIN has been reset successfully.'
        );
      }
    } catch {
      setPinError(
        isBn
          ? 'নিরাপদ এনক্রিপশন পাওয়া যায়নি। HTTPS ব্রাউজার ব্যবহার করুন।'
          : 'Secure crypto is unavailable in this context.'
      );
    } finally {
      setPinBusy(false);
    }
  };

  const toggleHiddenSection = (key: keyof SettingsHiddenSections) => {
    setHiddenSections((prev) => {
      const next: SettingsHiddenSections = { ...prev, [key]: !prev[key] };
      setSettingsHiddenSections(next);
      // Close open editors/reorder modes when hiding a section to avoid accidental edits
      if (key === 'bankList' && next.bankList) {
        setShowAccForm(false);
        setEditingAccId(null);
        setReorderAccounts(false);
      }
      if (key === 'expenseCategories' && next.expenseCategories && catTab === 'expense') {
        setEditingCatId(null);
        setCatName('');
        setReorderCategories(false);
      }
      if (key === 'incomeCategories' && next.incomeCategories && catTab === 'income') {
        setEditingCatId(null);
        setCatName('');
        setReorderCategories(false);
      }
      return next;
    });
  };

  const isBn = settings.language === 'bn';
  const groupedCurrencies = getGroupedCurrencies();
  const activeCurrencies = getActiveCurrencies({
    accounts,
    defaultCurrency: settings.defaultCurrency,
    extraCurrencies: settings.overviewCurrencies,
  });
  const selectedOverviewCurrencies =
    settings.overviewCurrencies && settings.overviewCurrencies.length > 0
      ? settings.overviewCurrencies
      : activeCurrencies;
  const hiddenAccountSet = new Set(settings.overviewHiddenAccountIds ?? []);

  const toggleOverviewCurrency = (curr: Currency) => {
    const exists = selectedOverviewCurrencies.includes(curr);
    let next: Currency[];
    if (exists) {
      if (selectedOverviewCurrencies.length <= 1) return; // keep at least 1
      next = selectedOverviewCurrencies.filter((c) => c !== curr);
    } else {
      next = [...selectedOverviewCurrencies, curr];
    }
    const nextSummary =
      settings.overviewSummaryCurrency && next.includes(settings.overviewSummaryCurrency)
        ? settings.overviewSummaryCurrency
        : next[0];
    onUpdateSettings({
      overviewCurrencies: next,
      overviewSummaryCurrency: nextSummary,
    });
  };

  const handleAddOverviewCurrency = (curr: Currency) => {
    if (selectedOverviewCurrencies.includes(curr)) return;
    onUpdateSettings({
      overviewCurrencies: [...selectedOverviewCurrencies, curr],
    });
  };

  const toggleOverviewAccount = (accountId: string) => {
    const next = new Set(hiddenAccountSet);
    if (next.has(accountId)) next.delete(accountId);
    else next.add(accountId);
    onUpdateSettings({ overviewHiddenAccountIds: Array.from(next) });
  };

  const renderCurrencyOptions = () =>
    groupedCurrencies.map((group) => (
      <optgroup
        key={group.region}
        label={isBn ? REGION_LABELS[group.region].bn : REGION_LABELS[group.region].en}
      >
        {group.items.map((item) => (
          <option key={item.code} value={item.code}>
            {item.code} — {isBn ? item.nameBn : item.nameEn} ({item.symbol})
          </option>
        ))}
      </optgroup>
    ));

  const resetAccForm = () => {
    setEditingAccId(null);
    setAccName('');
    setAccCurrency(settings.defaultCurrency || 'SAR');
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

  const activeCategories = categories.filter(
    (c) => c.type === catTab && !isRemittanceCategoryName(c.name)
  );
  const expenseCatCount = categories.filter(
    (c) => c.type === 'expense' && !isRemittanceCategoryName(c.name)
  ).length;
  const incomeCatCount = categories.filter(
    (c) => c.type === 'income' && !isRemittanceCategoryName(c.name)
  ).length;
  const isCurrentCatSectionHidden =
    catTab === 'expense' ? hiddenSections.expenseCategories : hiddenSections.incomeCategories;

  const scrollToSettingsSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const quickNavItems = [
    {
      id: 'settings-group-account',
      icon: Cloud,
      label: isBn ? 'অ্যাকাউন্ট' : 'Account',
      hint: storageMode === 'offline' ? (isBn ? 'অফলাইন' : 'Offline') : isBn ? 'ক্লাউড' : 'Cloud',
    },
    {
      id: 'settings-group-display',
      icon: Palette,
      label: isBn ? 'ভাষা ও ভিউ' : 'Display',
      hint: isBn ? 'থিম ও মুদ্রা' : 'Theme & View',
    },
    {
      id: 'settings-group-security',
      icon: ShieldCheck,
      label: isBn ? 'নিরাপত্তা' : 'Security',
      hint: allowEditAnytime ? (isBn ? 'আনলক' : 'Open') : isBn ? 'PIN লক' : 'Locked',
    },
    {
      id: 'settings-group-overview',
      icon: Eye,
      label: isBn ? 'হোম ভিউ' : 'Overview',
      hint: isBn ? 'কার্ড সেটিংস' : 'Cards',
    },
    {
      id: 'settings-group-accounts',
      icon: Landmark,
      label: isBn ? 'ব্যাংক ও ওয়ালেট' : 'Banks',
      hint: `${accounts.length}`,
    },
    {
      id: 'settings-group-categories',
      icon: Tags,
      label: isBn ? 'ক্যাটাগরি' : 'Categories',
      hint: `${expenseCatCount + incomeCatCount}`,
    },
    {
      id: 'settings-group-backup',
      icon: HardDrive,
      label: isBn ? 'ব্যাকাপ ও ডেটা' : 'Backup',
      hint: isBn ? 'সেভ/রিস্টোর' : 'Save/Reset',
    },
    {
      id: 'settings-group-about',
      icon: Info,
      label: isBn ? 'পরিচিতি' : 'About',
      hint: isBn ? 'অ্যাপ তথ্য' : 'App Info',
    },
    {
      id: 'settings-group-notes',
      icon: Lock,
      label: isBn ? 'নোট' : 'Notes',
      hint: `${(settings.secureNotes ?? []).length}`,
    },
  ];

  const renderGroupHeader = (
    id: string,
    step: string,
    IconComp: React.ComponentType<{ className?: string }>,
    title: string,
    subtitle: string
  ) => (
    <div
      id={id}
      className="flex scroll-mt-20 items-center gap-3 border-b border-neutral-200/80 pb-2 pt-3 dark:border-neutral-800/80"
    >
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
        <IconComp className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
            {step}
          </span>
          <h3 className="truncate text-sm font-bold text-neutral-900 dark:text-neutral-50">
            {title}
          </h3>
        </div>
        <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">{subtitle}</p>
      </div>
    </div>
  );

  return (
    <div className="animate-rf-in space-y-5 pb-10">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
          {t.settings.title}
        </h1>
        <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
          {isBn
            ? 'সব সেটিংস সুন্দরভাবে সাজানো আছে — নিচের যেকোনো অপশনে চাপলে সরাসরি সেখানে চলে যাবেন।'
            : 'All settings are neatly grouped below — tap any item to jump straight to it.'}
        </p>
      </div>

      {/* Tidy Quick-Jump Index */}
      <nav
        aria-label={isBn ? 'সেটিংস সূচিপত্র' : 'Settings quick navigation'}
        className="rounded-2xl border border-neutral-200 bg-white p-3.5 dark:border-neutral-800 dark:bg-[#121D18]"
      >
        <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
          {isBn ? 'দ্রুত খুঁজে নিন' : 'Quick Menu'}
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {quickNavItems.map(({ id, icon: IconComp, label, hint }) => (
            <button
              key={id}
              type="button"
              onClick={() => scrollToSettingsSection(id)}
              className="flex min-h-[48px] items-center gap-2.5 rounded-xl border border-neutral-200/80 bg-neutral-50/70 px-3 py-2 text-left transition-colors hover:border-emerald-300 hover:bg-emerald-50/70 dark:border-neutral-800 dark:bg-[#0D1612] dark:hover:border-emerald-800 dark:hover:bg-emerald-950/40"
            >
              <IconComp className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                  {label}
                </span>
                <span className="block truncate text-[10px] text-neutral-500 dark:text-neutral-400">
                  {hint}
                </span>
              </span>
            </button>
          ))}
        </div>
      </nav>

      {/* Group 01: Account & Cloud */}
      {renderGroupHeader(
        'settings-group-account',
        '01',
        Cloud,
        isBn ? 'অ্যাকাউন্ট ও সিঙ্ক' : 'Account & Cloud Sync',
        isBn ? 'লগইন অবস্থা এবং ফোনে বা ক্লাউডে ডেটা সংরক্ষণ' : 'Sign-in status and offline or cloud sync mode'
      )}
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

      {/* Group 02: Display & Preferences */}
      {renderGroupHeader(
        'settings-group-display',
        '02',
        Palette,
        isBn ? 'ভাষা, থিম ও মুদ্রা' : 'Language, Theme & Currency',
        isBn ? 'অ্যাপের ভাষা, ডার্ক/লাইট মোড ও ডিফল্ট মুদ্রা নির্বাচন করুন' : 'App language, dark/light theme, and default currency format'
      )}
      {/* Preferences */}
      <section className="grid grid-cols-2 gap-3 rounded-2xl border border-neutral-200 bg-white p-3.5 dark:border-neutral-800 dark:bg-[#121D18] sm:p-4">
        {/* Language */}
        <div className="min-w-0">
          <p className="mb-1 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
            {t.settings.language}
          </p>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-neutral-100 p-0.5 dark:bg-neutral-800">
            <button
              type="button"
              onClick={() => onUpdateSettings({ language: 'en' })}
              className={`min-h-[32px] truncate rounded-md px-1.5 text-xs font-semibold transition-colors ${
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
              className={`min-h-[32px] truncate rounded-md px-1.5 text-xs font-semibold transition-colors ${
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
        <div className="min-w-0">
          <p className="mb-1 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
            {t.settings.theme}
          </p>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-neutral-100 p-0.5 dark:bg-neutral-800">
            <button
              type="button"
              onClick={() => onUpdateSettings({ theme: 'light' })}
              className={`flex min-h-[32px] items-center justify-center gap-1 truncate rounded-md px-1 text-xs font-semibold transition-colors ${
                settings.theme === 'light'
                  ? 'bg-emerald-700 text-white'
                  : 'text-neutral-600 dark:text-neutral-300'
              }`}
            >
              <Sun className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t.settings.light}</span>
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ theme: 'dark' })}
              className={`flex min-h-[32px] items-center justify-center gap-1 truncate rounded-md px-1 text-xs font-semibold transition-colors ${
                settings.theme === 'dark'
                  ? 'bg-emerald-600 text-white'
                  : 'text-neutral-600 dark:text-neutral-300'
              }`}
            >
              <Moon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t.settings.dark}</span>
            </button>
          </div>
        </div>

        {/* Currency Display */}
        <div className="min-w-0">
          <p className="mb-1 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
            {t.settings.currencyDisplay}
          </p>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-neutral-100 p-0.5 dark:bg-neutral-800">
            <button
              type="button"
              onClick={() => onUpdateSettings({ currencyDisplay: 'code' })}
              className={`min-h-[32px] truncate rounded-md px-1 text-[11px] font-semibold transition-colors ${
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
              className={`min-h-[32px] truncate rounded-md px-1 text-[11px] font-semibold transition-colors ${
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
        <div className="min-w-0">
          <label
            htmlFor="settings-default-currency"
            className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300"
          >
            {t.settings.defaultCurrency}
          </label>
          <select
            id="settings-default-currency"
            value={settings.defaultCurrency}
            onChange={(e) => onUpdateSettings({ defaultCurrency: e.target.value as Currency })}
            className="min-h-[36px] w-full rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 text-xs font-medium text-neutral-900 outline-none focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-600/15 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
          >
            {renderCurrencyOptions()}
          </select>
        </div>
      </section>

      {/* Group 03: Edit & Delete Lock */}
      {renderGroupHeader(
        'settings-group-security',
        '03',
        ShieldCheck,
        isBn ? 'নিরাপত্তা ও এডিট লক' : 'Security & Edit Lock',
        isBn ? 'পুরোনো হিসাব ভুলবশত পরিবর্তন বা ডিলিট হওয়া থেকে PIN দিয়ে রক্ষা করুন' : 'Protect past entries from accidental edits or deletion with a PIN'
      )}
      {/* Edit & Delete Lock (2-day protection with PIN) */}
      <section className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              {allowEditAnytime ? (
                <Unlock className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              ) : (
                <Lock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              )}
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
                {isBn ? 'এডিট ও ডিলিট নিরাপত্তা' : 'Edit & Delete Lock'}
              </h2>
              <button
                type="button"
                onClick={() => setShowSecurityDetails((prev) => !prev)}
                aria-expanded={showSecurityDetails}
                aria-label={
                  showSecurityDetails
                    ? isBn
                      ? 'বিস্তারিত লুকান'
                      : 'Hide details'
                    : isBn
                      ? 'বিস্তারিত দেখুন'
                      : 'Show details'
                }
                title={
                  showSecurityDetails
                    ? isBn
                      ? 'বিস্তারিত লুকান'
                      : 'Hide details'
                    : isBn
                      ? 'বিস্তারিত দেখুন'
                      : 'Show details'
                }
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                  showSecurityDetails
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-400'
                    : 'border-neutral-200 bg-neutral-50 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-400 dark:hover:text-neutral-200'
                }`}
              >
                {showSecurityDetails ? (
                  <Eye className="h-3.5 w-3.5" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
            {showSecurityDetails && (
              <p className="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                {isBn
                  ? 'চালু (ON) থাকলে তালিকা, ঋণ ও বিনিয়োগের সব এন্ট্রি যেকোনো সময় এডিট/ডিলিট করা যাবে। বন্ধ (OFF) থাকলে ইনপুট দেয়ার ২ দিন (৪৮ ঘণ্টা) পর আর এডিট বা ডিলিট করা যাবে না। সুইচ পরিবর্তন করতে পিন লাগবে এবং পরিবর্তন না করা পর্যন্ত সেই অবস্থাতেই থাকবে।'
                  : 'When ON, all transactions, loans, and investments can be edited/deleted anytime. When OFF, entries older than 2 days (48 hours) after input are locked. Requires your PIN to toggle and stays in the chosen state.'}
              </p>
            )}
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={allowEditAnytime}
            aria-label={
              isBn ? 'যেকোনো সময় এডিট অনুমতি টগল' : 'Toggle allow edit anytime'
            }
            onClick={handleToggleEditAllowClick}
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
              allowEditAnytime
                ? 'border-emerald-700 bg-emerald-600 dark:border-emerald-500 dark:bg-emerald-600'
                : 'border-amber-500 bg-amber-500/20 dark:border-amber-500/70 dark:bg-amber-950/60'
            }`}
          >
            <span
              className={`inline-block h-6 w-6 transform rounded-full bg-white shadow-sm transition-transform ${
                allowEditAnytime ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
            allowEditAnytime
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-amber-200 bg-amber-50/80 text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200'
          }`}
        >
          <span className="font-semibold">
            {allowEditAnytime
              ? isBn
                ? 'বর্তমান অবস্থা: চালু — যেকোনো সময় এডিট/ডিলিট করা যাবে'
                : 'Current status: ON — Edit & delete anytime allowed'
              : isBn
                ? 'বর্তমান অবস্থা: বন্ধ — ২ দিনের পুরোনো এন্ট্রি লক করা আছে'
                : 'Current status: OFF — Entries older than 2 days are locked'}
          </span>
          <span className="text-[11px] opacity-85">
            {hasEditPin
              ? isBn
                ? 'পিন সুরক্ষিত'
                : 'PIN Protected'
              : isBn
                ? 'পিন সেট করা হয়নি'
                : 'No PIN set yet'}
          </span>
        </div>

        {pinFeedback && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>{pinFeedback}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {!hasEditPin ? (
            <button
              type="button"
              onClick={() => openPinModal('setup', editLockEnabled)}
              className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{isBn ? 'পিন সেট করুন' : 'Set PIN'}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => openPinModal('change_pin')}
                className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>{isBn ? 'পিন পরিবর্তন' : 'Change PIN'}</span>
              </button>
              <button
                type="button"
                onClick={() => openPinModal('reset_pin')}
                className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/70"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{isBn ? 'পিন রিসেট' : 'Reset PIN'}</span>
              </button>
            </>
          )}
        </div>
      </section>

      {/* Group 04: Overview Customization */}
      {renderGroupHeader(
        'settings-group-overview',
        '04',
        Eye,
        isBn ? 'হোম স্ক্রিন ও ওভারভিউ' : 'Home Screen & Overview',
        isBn ? 'ড্যাশবোর্ডে কোন কোন কার্ড ও মুদ্রার সারসংক্ষেপ দেখবেন তা ঠিক করুন' : 'Choose which summary cards and currencies appear on Home'
      )}
      {/* Financial Overview Customization */}
      <section className="space-y-5 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
              {isBn
                ? 'ফাইন্যান্সিয়াল ওভারভিউ কাস্টমাইজ করুন'
                : 'Financial Overview Display'}
            </h2>
            {!hiddenSections.overviewCustomize && (
              <p className="mt-1 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                {isBn
                  ? 'হোম পেজে কোন কোন কারেন্সি কার্ড দেখা যাবে, একসাথে কয়টি দেখা যাবে, ৬টি বক্সে কোন কারেন্সির হিসাব দেখাবে এবং কোন কোন ব্যাংক থাকবে তা এখান থেকে ঠিক করুন।'
                  : 'Choose which currencies, how many cards at once, which summary currency powers the 6 metric boxes, and which accounts appear on Home.'}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => toggleHiddenSection('overviewCustomize')}
            aria-label={
              hiddenSections.overviewCustomize
                ? isBn
                  ? 'ওভারভিউ কাস্টমাইজ দেখান'
                  : 'Show overview customize'
                : isBn
                  ? 'ওভারভিউ কাস্টমাইজ লুকান'
                  : 'Hide overview customize'
            }
            title={
              hiddenSections.overviewCustomize
                ? isBn
                  ? 'ওভারভিউ কাস্টমাইজ দেখান'
                  : 'Show overview customize'
                : isBn
                  ? 'ওভারভিউ কাস্টমাইজ লুকান'
                  : 'Hide overview customize'
            }
            className={`flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
              hiddenSections.overviewCustomize
                ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300'
                : 'border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-300 dark:hover:bg-neutral-800'
            }`}
          >
            {hiddenSections.overviewCustomize ? (
              <>
                <EyeOff className="h-3.5 w-3.5" />
                <span>{isBn ? 'দেখান' : 'Show'}</span>
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" />
                <span>{isBn ? 'লুকান' : 'Hide'}</span>
              </>
            )}
          </button>
        </div>

        {hiddenSections.overviewCustomize ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-neutral-200 bg-neutral-50/70 px-4 py-3 text-xs text-neutral-500 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-400">
            <span>
              {isBn
                ? 'ওভারভিউ কাস্টমাইজ সেটিংস লুকানো আছে — দেখতে বা পরিবর্তন করতে "দেখান" বাটনে চাপুন।'
                : 'Overview customization settings are hidden — tap "Show" to view or edit.'}
            </span>
          </div>
        ) : (
          <>
        {/* Select currencies to show on Overview */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
              {isBn ? 'ওভারভিউতে যে কারেন্সিগুলো দেখা যাবে' : 'Currencies shown on Overview'}
            </p>
            <div className="flex items-center gap-1.5">
              <select
                value={addOverviewCurr}
                onChange={(e) => setAddOverviewCurr(e.target.value)}
                aria-label={isBn ? 'নতুন কারেন্সি যোগ করুন' : 'Add currency to overview'}
                className="min-h-[34px] max-w-[180px] rounded-lg border border-neutral-200 bg-neutral-50 px-2 text-xs text-neutral-800 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-200"
              >
                {renderCurrencyOptions()}
              </select>
              <button
                type="button"
                onClick={() => handleAddOverviewCurrency(addOverviewCurr)}
                className="min-h-[34px] rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 whitespace-nowrap"
              >
                {isBn ? '+ যোগ' : '+ Add'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {Array.from(new Set([...selectedOverviewCurrencies, ...activeCurrencies])).map((curr) => {
              const info = getCurrencyInfo(curr);
              const active = selectedOverviewCurrencies.includes(curr);
              return (
                <button
                  key={curr}
                  type="button"
                  onClick={() => toggleOverviewCurrency(curr)}
                  className={`min-h-[36px] rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'border-emerald-700 bg-emerald-700 text-white dark:border-emerald-600 dark:bg-emerald-600'
                      : 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:border-emerald-300 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-300'
                  }`}
                >
                  {info.code} · {info.symbol}
                </button>
              );
            })}
          </div>
        </div>

        {/* How many currency cards at once & 6-box summary currency */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-semibold text-neutral-700 dark:text-neutral-200">
              {isBn ? 'একসাথে কয়টি কারেন্সি কার্ড দেখাবে' : 'Max currency cards shown at once'}
            </p>
            <div className="grid grid-cols-6 gap-1 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800">
              {[
                { val: 1, label: '1' },
                { val: 2, label: '2' },
                { val: 3, label: '3' },
                { val: 4, label: '4' },
                { val: 6, label: '6' },
                { val: 0, label: isBn ? 'সব' : 'All' },
              ].map((opt) => {
                const currentVal = settings.overviewMaxCurrencies ?? 0;
                return (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => onUpdateSettings({ overviewMaxCurrencies: opt.val })}
                    className={`min-h-[34px] rounded-lg text-xs font-semibold transition-colors ${
                      currentVal === opt.val
                        ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                        : 'text-neutral-600 dark:text-neutral-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="settings-summary-currency"
              className="mb-2 block text-xs font-semibold text-neutral-700 dark:text-neutral-200"
            >
              {isBn
                ? '৬টি সারসংক্ষেপ বক্সের প্রধান কারেন্সি'
                : 'Primary currency for 6-box summary'}
            </label>
            <select
              id="settings-summary-currency"
              value={
                settings.overviewSummaryCurrency &&
                selectedOverviewCurrencies.includes(settings.overviewSummaryCurrency)
                  ? settings.overviewSummaryCurrency
                  : selectedOverviewCurrencies[0]
              }
              onChange={(e) => onUpdateSettings({ overviewSummaryCurrency: e.target.value })}
              className={inputClass}
            >
              {Array.from(new Set([...selectedOverviewCurrencies, ...activeCurrencies])).map((curr) => (
                <option key={curr} value={curr}>
                  {curr} — {getCurrencyName(curr, settings.language)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Single Remittance Currency shown in Home Screen Remittance box */}
        <div className="space-y-2 border-t border-neutral-100 pt-4 dark:border-neutral-800">
          <label
            htmlFor="settings-remit-curr"
            className="block text-xs font-semibold text-neutral-700 dark:text-neutral-200"
          >
            {isBn
              ? 'হোম স্ক্রিনের রেমিট্যান্স বক্সে যে মুদ্রা দেখাবে'
              : 'Currency shown in Home Remittance box'}
          </label>
          <select
            id="settings-remit-curr"
            value={homeRemitCurrency}
            onChange={(e) => onChangeHomeRemitCurrency(e.target.value as Currency)}
            className={`${inputClass} sm:max-w-xs`}
          >
            {renderCurrencyOptions()}
          </select>
        </div>

        {/* Which accounts/banks appear in Dashboard */}
        {accounts.length > 0 && (
          <div className="space-y-2 border-t border-neutral-100 pt-4 dark:border-neutral-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                {isBn
                  ? 'ওভারভিউতে যে ব্যাংক ও ওয়ালেট দেখা যাবে'
                  : 'Banks & wallets shown on Overview'}
                <span className="ml-1.5 font-normal text-neutral-500 dark:text-neutral-400">
                  ({accounts.length})
                </span>
              </p>
              <button
                type="button"
                onClick={() => toggleHiddenSection('overviewAccounts')}
                aria-label={
                  hiddenSections.overviewAccounts
                    ? isBn
                      ? 'ওভারভিউ ব্যাংক তালিকা দেখান'
                      : 'Show overview banks list'
                    : isBn
                      ? 'ওভারভিউ ব্যাংক তালিকা লুকান'
                      : 'Hide overview banks list'
                }
                title={
                  hiddenSections.overviewAccounts
                    ? isBn
                      ? 'ওভারভিউ ব্যাংক তালিকা দেখান'
                      : 'Show overview banks list'
                    : isBn
                      ? 'ওভারভিউ ব্যাংক তালিকা লুকান'
                      : 'Hide overview banks list'
                }
                className={`flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  hiddenSections.overviewAccounts
                    ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300'
                    : 'border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-300 dark:hover:bg-neutral-800'
                }`}
              >
                {hiddenSections.overviewAccounts ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5" />
                    <span>{isBn ? 'দেখান' : 'Show'}</span>
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" />
                    <span>{isBn ? 'লুকান' : 'Hide'}</span>
                  </>
                )}
              </button>
            </div>
            {hiddenSections.overviewAccounts ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-neutral-200 bg-neutral-50/70 px-4 py-3 text-xs text-neutral-500 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-400">
                <span>
                  {isBn
                    ? `ওভারভিউ ব্যাংক ও ওয়ালেট তালিকা লুকানো আছে (${accounts.length} টি) — দেখতে "দেখান" বাটনে চাপুন।`
                    : `Overview banks & wallets list is hidden (${accounts.length}) — tap "Show" to view or edit.`}
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {accounts.map((acc) => {
                  const visible = !hiddenAccountSet.has(acc.id);
                  return (
                    <label
                      key={acc.id}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition-colors ${
                        visible
                          ? 'border-emerald-200 bg-emerald-50/50 text-neutral-900 dark:border-emerald-900/70 dark:bg-emerald-950/30 dark:text-neutral-100'
                          : 'border-neutral-200 bg-neutral-50 text-neutral-500 dark:border-neutral-800 dark:bg-[#0D1612] dark:text-neutral-400'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <input
                          type="checkbox"
                          checked={visible}
                          onChange={() => toggleOverviewAccount(acc.id)}
                          className="h-4 w-4 shrink-0 rounded accent-emerald-700"
                        />
                        <span className="truncate font-medium">{acc.name}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                        {acc.currency}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        )}
          </>
        )}
      </section>

      {/* Group 05: Banks, Wallets & Cash */}
      {renderGroupHeader(
        'settings-group-accounts',
        '05',
        Landmark,
        isBn ? 'ব্যাংক, ওয়ালেট ও ক্যাশ' : 'Banks, Wallets & Cash',
        isBn ? 'নতুন ব্যাংক বা ওয়ালেট যোগ করুন, নাম বা প্রারম্ভিক ব্যালেন্স সম্পাদনা করুন' : 'Add, edit, or reorder your banks, mobile wallets, and cash accounts'
      )}
      {/* Bank Accounts & Wallets Management */}
      <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
              {t.settings.accountsTitle}
            </h2>
            <span className="text-xs text-neutral-500 dark:text-neutral-400">
              ({accounts.length})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => toggleHiddenSection('bankList')}
              aria-label={
                hiddenSections.bankList
                  ? isBn
                    ? 'ব্যাংক লিস্ট দেখান'
                    : 'Show bank list'
                  : isBn
                    ? 'ব্যাংক লিস্ট লুকান'
                    : 'Hide bank list'
              }
              title={
                hiddenSections.bankList
                  ? isBn
                    ? 'ব্যাংক লিস্ট দেখান'
                    : 'Show bank list'
                  : isBn
                    ? 'পুরো ব্যাংক লিস্ট লুকান'
                    : 'Hide entire bank list'
              }
              className={`flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                hiddenSections.bankList
                  ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300'
                  : 'border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-300 dark:hover:bg-neutral-800'
              }`}
            >
              {hiddenSections.bankList ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" />
                  <span>{isBn ? 'দেখান' : 'Show'}</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  <span>{isBn ? 'লুকান' : 'Hide'}</span>
                </>
              )}
            </button>
            {!hiddenSections.bankList && onMoveAccount && accounts.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setReorderAccounts((prev) => {
                    const next = !prev;
                    if (next) {
                      setShowAccForm(false);
                      setEditingAccId(null);
                    }
                    return next;
                  });
                }}
                className={`flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  reorderAccounts
                    ? 'border-emerald-700 bg-emerald-700 text-white dark:border-emerald-600 dark:bg-emerald-600'
                    : 'border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-300 dark:hover:bg-neutral-800'
                }`}
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
                <span>
                  {reorderAccounts
                    ? isBn
                      ? 'শেষ'
                      : 'Done'
                    : isBn
                      ? 'সাজান'
                      : 'Reorder'}
                </span>
              </button>
            )}
            {!hiddenSections.bankList && !reorderAccounts && (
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
            )}
          </div>
        </div>

        {hiddenSections.bankList ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-neutral-200 bg-neutral-50/70 px-4 py-3 text-xs text-neutral-500 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-400">
            <span>
              {isBn
                ? `পুরো ব্যাংক ও ওয়ালেট লিস্ট লুকানো আছে (${accounts.length} টি) — দেখতে বা এডিট করতে "দেখান" বাটনে চাপুন।`
                : `Bank & wallet list is hidden (${accounts.length}) — tap "Show" to view or edit.`}
            </span>
          </div>
        ) : (
          <>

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
                  placeholder={
                    isBn ? 'যেমন: বিদেশি ব্যাংক ১ / সোনালী ব্যাংক' : 'e.g. Foreign Bank 1 / Sonali Bank'
                  }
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
                  {renderCurrencyOptions()}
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

        {reorderAccounts && (
          <p className="mb-2 rounded-xl bg-emerald-50/70 px-3 py-2 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
            {isBn
              ? 'বামপাশের হ্যান্ডেল ধরে উপরে/নিচে টেনে (Drag) ব্যাংক ও ওয়ালেট সাজান। সাজানো হলে "শেষ" চাপুন — অ্যাপ বন্ধ বা রিস্টোর করলেও এই ক্রম থাকবে।'
              : 'Drag the handle to reorder banks & wallets. Tap "Done" when finished — order is saved permanently.'}
          </p>
        )}

        <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
          {(dragAccIds
            ? dragAccIds
                .map((id) => accounts.find((a) => a.id === id))
                .filter((a): a is Account => Boolean(a))
            : accounts
          ).map((acc, idx) => {
            const txCount = transactionCountByAccount[acc.id] ?? 0;
            const isDragging = draggingAccId === acc.id;
            return (
              <div
                key={acc.id}
                data-drag-account-id={acc.id}
                className={`flex items-center justify-between gap-3 py-3 transition-colors ${
                  isDragging
                    ? 'relative z-10 rounded-xl bg-emerald-50/90 px-2 ring-2 ring-emerald-500/40 dark:bg-emerald-950/60'
                    : ''
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {reorderAccounts && (
                    <button
                      type="button"
                      onPointerDown={(e) => handleAccountDragStart(e, acc.id)}
                      onPointerMove={handleAccountDragMove}
                      onPointerUp={handleAccountDragEnd}
                      onPointerCancel={handleAccountDragEnd}
                      aria-label={isBn ? 'টেনে সাজান' : 'Drag to reorder'}
                      className="flex h-9 w-9 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-neutral-500 active:cursor-grabbing active:bg-emerald-100 active:text-emerald-700 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-400"
                    >
                      <GripVertical className="h-4 w-4" />
                    </button>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">
                      {reorderAccounts ? `${idx + 1}. ${acc.name}` : acc.name}
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {acc.currency} · <span className="capitalize">{acc.type}</span> · {txCount} transactions
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {reorderAccounts && onMoveAccount ? (
                    <>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onMoveAccount(acc.id, 'up')}
                        aria-label={isBn ? 'উপরে নিন' : 'Move up'}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-emerald-50 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-30 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-300"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === accounts.length - 1}
                        onClick={() => onMoveAccount(acc.id, 'down')}
                        aria-label={isBn ? 'নিচে নিন' : 'Move down'}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-emerald-50 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-30 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-300"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </>
                  ) : (
                    <>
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
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
          </>
        )}
      </section>

      {/* Group 06: Categories */}
      {renderGroupHeader(
        'settings-group-categories',
        '06',
        Tags,
        isBn ? 'আয় ও ব্যয়ের ক্যাটাগরি' : 'Income & Expense Categories',
        isBn ? 'খরচ ও আয়ের খাতগুলো সাজান, নতুন যোগ করুন বা অপ্রয়োজনীয়গুলো লুকান' : 'Add, rename, reorder, or hide income and expense categories'
      )}
      {/* Categories Management */}
      <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
              {t.settings.categoriesTitle}
            </h2>
            {!isCurrentCatSectionHidden &&
              activeCategories.some((c) => hiddenCategoryIds.includes(c.id)) && (
                <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                  {settings.language === 'bn'
                    ? `লুকানো ক্যাটাগরি: ${activeCategories.filter((c) => hiddenCategoryIds.includes(c.id)).length} টি (আনহাইড না করলে এডিট করা যাবে না ও লেনদেনে দেখাবে না)`
                    : `Hidden: ${activeCategories.filter((c) => hiddenCategoryIds.includes(c.id)).length} (locked from editing & hidden in forms)`}
                </p>
              )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800">
              <button
                type="button"
                onClick={() => {
                  setCatTab('expense');
                  setEditingCatId(null);
                  setCatName('');
                }}
                className={`flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
                  catTab === 'expense'
                    ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-700 dark:text-white'
                    : 'text-neutral-600 dark:text-neutral-300'
                }`}
              >
                {hiddenSections.expenseCategories && (
                  <EyeOff className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                )}
                <span>{t.settings.expenseCategories}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCatTab('income');
                  setEditingCatId(null);
                  setCatName('');
                }}
                className={`flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
                  catTab === 'income'
                    ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-700 dark:text-white'
                    : 'text-neutral-600 dark:text-neutral-300'
                }`}
              >
                {hiddenSections.incomeCategories && (
                  <EyeOff className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                )}
                <span>{t.settings.incomeCategories}</span>
              </button>
            </div>
            {!isCurrentCatSectionHidden && onMoveCategory && activeCategories.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setReorderCategories((prev) => {
                    const next = !prev;
                    if (next) {
                      setEditingCatId(null);
                      setCatName('');
                    }
                    return next;
                  });
                }}
                className={`flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  reorderCategories
                    ? 'border-emerald-700 bg-emerald-700 text-white dark:border-emerald-600 dark:bg-emerald-600'
                    : 'border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-300 dark:hover:bg-neutral-800'
                }`}
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
                <span>
                  {reorderCategories
                    ? isBn
                      ? 'শেষ'
                      : 'Done'
                    : isBn
                      ? 'সাজান'
                      : 'Reorder'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                toggleHiddenSection(
                  catTab === 'expense' ? 'expenseCategories' : 'incomeCategories'
                )
              }
              aria-label={
                isCurrentCatSectionHidden
                  ? catTab === 'expense'
                    ? isBn
                      ? 'ব্যয় ক্যাটাগরি দেখান'
                      : 'Show expense categories'
                    : isBn
                      ? 'আয় ক্যাটাগরি দেখান'
                      : 'Show income categories'
                  : catTab === 'expense'
                    ? isBn
                      ? 'ব্যয় ক্যাটাগরি লুকান'
                      : 'Hide expense categories'
                    : isBn
                      ? 'আয় ক্যাটাগরি লুকান'
                      : 'Hide income categories'
              }
              title={
                isCurrentCatSectionHidden
                  ? isBn
                    ? `পুরো ${catTab === 'expense' ? 'ব্যয়' : 'আয়'} ক্যাটাগরি দেখান`
                    : `Show all ${catTab} categories`
                  : isBn
                    ? `পুরো ${catTab === 'expense' ? 'ব্যয়' : 'আয়'} ক্যাটাগরি লুকান`
                    : `Hide all ${catTab} categories`
              }
              className={`flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                isCurrentCatSectionHidden
                  ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300'
                  : 'border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-300 dark:hover:bg-neutral-800'
              }`}
            >
              {isCurrentCatSectionHidden ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" />
                  <span>{isBn ? 'দেখান' : 'Show'}</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  <span>{isBn ? 'লুকান' : 'Hide'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {isCurrentCatSectionHidden ? (
          <div className="rounded-xl border border-dashed border-neutral-200 bg-neutral-50/70 px-4 py-3 text-xs text-neutral-500 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-400">
            {isBn
              ? `পুরো ${catTab === 'expense' ? 'ব্যয়' : 'আয়'} ক্যাটাগরি লুকানো আছে (${activeCategories.length} টি) — দেখতে বা এডিট করতে "দেখান" বাটনে চাপুন।`
              : `All ${catTab} categories are hidden (${activeCategories.length}) — tap "Show" to view or edit.`}
          </div>
        ) : (
          <>
            <form onSubmit={handleSubmitCategory} className="mb-4 flex flex-wrap gap-2">
              <input
                ref={catInputRef}
                type="text"
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder={
                  editingCatId
                    ? settings.language === 'bn'
                      ? 'ক্যাটাগরির নতুন নাম লিখুন'
                      : 'Update category name'
                    : settings.language === 'bn'
                      ? `নতুন ${catTab === 'expense' ? 'ব্যয়' : 'আয়'} ক্যাটাগরির নাম`
                      : `New ${catTab} category name`
                }
                className="min-h-[42px] flex-1 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 text-sm outline-none focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-600/15 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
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

            {reorderCategories && (
              <p className="mb-2 rounded-xl bg-emerald-50/70 px-3 py-2 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                {isBn
                  ? `বামপাশের হ্যান্ডেল ধরে উপরে/নিচে টেনে (Drag) ${catTab === 'expense' ? 'ব্যয়' : 'আয়'} ক্যাটাগরি সাজান। সাজানো হলে "শেষ" চাপুন — অ্যাপ বন্ধ বা রিস্টোর করলেও এই ক্রম থাকবে।`
                  : `Drag the handle to reorder ${catTab} categories. Tap "Done" when finished — order is saved permanently.`}
              </p>
            )}

            <div className={reorderCategories ? 'grid grid-cols-1' : 'grid grid-cols-1 gap-x-6 sm:grid-cols-2'}>
              {(dragCatIds
                ? dragCatIds
                    .map((id) => activeCategories.find((c) => c.id === id))
                    .filter((c): c is Category => Boolean(c))
                : activeCategories
              ).map((cat, idx, list) => {
                const isHidden = hiddenCategoryIds.includes(cat.id);
                const isDragging = draggingCatId === cat.id;
                const currentVisibleIds = list.map((c) => c.id);
                return (
                  <div
                    key={cat.id}
                    data-drag-category-id={cat.id}
                    className={`flex items-center justify-between gap-2 border-b border-neutral-100 py-2.5 text-sm transition-colors dark:border-neutral-800 ${
                      isHidden ? 'opacity-65' : ''
                    } ${
                      isDragging
                        ? 'relative z-10 rounded-xl bg-emerald-50/90 px-2 ring-2 ring-emerald-500/40 dark:bg-emerald-950/60'
                        : ''
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {reorderCategories && (
                        <button
                          type="button"
                          onPointerDown={(e) =>
                            handleCategoryDragStart(e, cat.id, currentVisibleIds)
                          }
                          onPointerMove={handleCategoryDragMove}
                          onPointerUp={() => handleCategoryDragEnd(catTab)}
                          onPointerCancel={() => handleCategoryDragEnd(catTab)}
                          aria-label={isBn ? 'টেনে সাজান' : 'Drag to reorder'}
                          className="flex h-8 w-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-neutral-500 active:cursor-grabbing active:bg-emerald-100 active:text-emerald-700 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-400"
                        >
                          <GripVertical className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <span
                        className={`truncate ${
                          isHidden
                            ? 'text-neutral-400 line-through dark:text-neutral-500'
                            : 'text-neutral-800 dark:text-neutral-200'
                        }`}
                      >
                        {reorderCategories ? `${idx + 1}. ${cat.name}` : cat.name}
                      </span>
                      {isHidden && (
                        <span className="shrink-0 text-[10px] font-medium text-neutral-400 dark:text-neutral-500">
                          {settings.language === 'bn' ? '(লুকানো)' : '(Hidden)'}
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {reorderCategories && onMoveCategory ? (
                        <>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onMoveCategory(cat.id, catTab, 'up')}
                            aria-label={isBn ? 'উপরে নিন' : 'Move up'}
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-emerald-50 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-30 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-300"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === activeCategories.length - 1}
                            onClick={() => onMoveCategory(cat.id, catTab, 'down')}
                            aria-label={isBn ? 'নিচে নিন' : 'Move down'}
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-emerald-50 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-30 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-300"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </>
                      ) : (
                        <>
                          {onToggleHideCategory && (
                            <button
                              type="button"
                              onClick={() => {
                                if (!isHidden && editingCatId === cat.id) {
                                  setEditingCatId(null);
                                  setCatName('');
                                }
                                onToggleHideCategory(cat.id);
                              }}
                              title={
                                isHidden
                                  ? settings.language === 'bn'
                                    ? 'দেখান (Unhide)'
                                    : 'Show category'
                                  : settings.language === 'bn'
                                    ? 'লুকান (Hide)'
                                    : 'Hide category'
                              }
                              aria-label={isHidden ? 'Show category' : 'Hide category'}
                              className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                                isHidden
                                  ? 'text-amber-600 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/50'
                                  : 'text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800'
                              }`}
                            >
                              {isHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isHidden}
                            onClick={() => {
                              if (isHidden) return;
                              setEditingCatId(cat.id);
                              setCatName(cat.name);
                              window.requestAnimationFrame(() => {
                                catInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                setTimeout(() => {
                                  catInputRef.current?.focus({ preventScroll: true });
                                  catInputRef.current?.select();
                                }, 180);
                              });
                            }}
                            title={
                              isHidden
                                ? isBn
                                  ? 'আনহাইড করে এডিট করুন'
                                  : 'Unhide to edit'
                                : t.actions.edit
                            }
                            aria-label={
                              isHidden
                                ? isBn
                                  ? 'আনহাইড করে এডিট করুন'
                                  : 'Unhide to edit'
                                : t.actions.edit
                            }
                            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                              isHidden
                                ? 'cursor-not-allowed text-neutral-300 dark:text-neutral-700'
                                : 'text-neutral-400 hover:bg-neutral-100 hover:text-emerald-700 dark:hover:bg-neutral-800'
                            }`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isHidden}
                            onClick={() => {
                              if (isHidden) return;
                              onDeleteCategory(cat);
                            }}
                            title={
                              isHidden
                                ? isBn
                                  ? 'আনহাইড করে মুছুন'
                                  : 'Unhide to delete'
                                : t.actions.delete
                            }
                            aria-label={
                              isHidden
                                ? isBn
                                  ? 'আনহাইড করে মুছুন'
                                  : 'Unhide to delete'
                                : t.actions.delete
                            }
                            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                              isHidden
                                ? 'cursor-not-allowed text-neutral-300 dark:text-neutral-700'
                                : 'text-neutral-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60'
                            }`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Group 07: Backup & Data */}
      {renderGroupHeader(
        'settings-group-backup',
        '07',
        HardDrive,
        isBn ? 'ব্যাকাপ, রিস্টোর ও ডেটা' : 'Backup, Restore & Data',
        isBn ? 'ফোন বা Google Drive-এ ব্যাকাপ রাখুন, রিস্টোর করুন বা ডেটা রিসেট করুন' : 'Export backups to phone/Google Drive, restore files, or reset data'
      )}
      {/* Backup & Restore + Reset Data */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
              {settings.language === 'bn'
                ? 'Google Drive / ফোন ব্যাকাপ ও রিস্টোর'
                : 'Google Drive / Phone Backup & Restore'}
            </h2>
            <button
              type="button"
              onClick={() => setShowBackupDetails((prev) => !prev)}
              aria-expanded={showBackupDetails}
              aria-label={
                showBackupDetails
                  ? isBn
                    ? 'বিস্তারিত তথ্য লুকান'
                    : 'Hide details'
                  : isBn
                    ? 'বিস্তারিত তথ্য দেখুন'
                    : 'Show details'
              }
              title={
                showBackupDetails
                  ? isBn
                    ? 'বিস্তারিত তথ্য লুকান'
                    : 'Hide details'
                  : isBn
                    ? 'বিস্তারিত তথ্য দেখুন'
                    : 'Show details'
              }
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                showBackupDetails
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-400'
                  : 'border-neutral-200 bg-neutral-50 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-400 dark:hover:text-neutral-200'
              }`}
            >
              {showBackupDetails ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            </button>
          </div>
          {showBackupDetails && (
            <p className="mt-1.5 text-sm leading-relaxed text-neutral-500 dark:text-neutral-400">
              {settings.language === 'bn'
                ? 'ব্যাকাপ বাটনে চাপলে ফোনে ফাইল সেভ হবে এবং শেয়ার মেনু থেকে সরাসরি Google Drive-এ রাখতে পারবেন। পরে নতুন ফোনে বা অ্যাপ আবার ইনস্টল করে সেই ফাইলটি বেছে নিলেই আগের সব হিসাব ফিরে আসবে।'
                : 'Tap Backup to save a JSON file on your phone and share it straight to Google Drive. Restore that file anytime on any device or after reinstalling to continue your exact records.'}
            </p>
          )}
          <div className="mt-3 space-y-2 rounded-xl bg-neutral-50 px-3.5 py-3 text-xs text-neutral-600 dark:bg-[#0D1612] dark:text-neutral-300">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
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
              </div>

              {onUpdateBackupMeta && (
                <button
                  type="button"
                  onClick={() => {
                    if (editingBackupInfo) {
                      setEditingBackupInfo(false);
                    } else {
                      setDraftDriveEmail(lastBackupMeta?.driveEmail ?? userEmail ?? '');
                      setDraftDriveFolder(lastBackupMeta?.driveFolder ?? 'My Drive');
                      setEditingBackupInfo(true);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100/60 dark:text-emerald-400 dark:hover:bg-emerald-950/60"
                >
                  {editingBackupInfo ? (
                    <>
                      <X className="h-3 w-3" />
                      <span>{settings.language === 'bn' ? 'বন্ধ' : 'Close'}</span>
                    </>
                  ) : (
                    <>
                      <Pencil className="h-3 w-3" />
                      <span>
                        {settings.language === 'bn' ? 'ড্রাইভ তথ্য' : 'Drive Info'}
                      </span>
                    </>
                  )}
                </button>
              )}
            </div>

            {(lastBackupMeta?.folder || lastBackupLocation) && (() => {
              const rawFolder = (lastBackupMeta?.folder || lastBackupLocation || '').replace(
                /^App Local Storage \(Auto-Backup Snapshot\)$/i,
                'Browser Memory (Chrome App Data) › Ruhul Finance'
              );
              const isBrowserMemory = /browser memory|local storage/i.test(rawFolder);
              const isDocumentsPath = /documents/i.test(rawFolder);
              const normalizedFolder =
                !isBrowserMemory && !isDocumentsPath && /^downloads?\b/i.test(rawFolder)
                  ? 'Internal Storage › Download'
                  : rawFolder;
              const segments = normalizedFolder
                .split(/\s*(?:›|\/)\s*/)
                .map((s) => s.trim())
                .filter(Boolean);
              const fileLabel = lastBackupMeta?.filename;

              return (
                <div className="flex items-start gap-2 border-t border-neutral-200/70 pt-2 dark:border-neutral-800">
                  <Folder className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="text-[11px] font-semibold text-neutral-700 dark:text-neutral-200">
                      {settings.language === 'bn'
                        ? 'ফোনের পুরো ফোল্ডার পাথ:'
                        : 'Full Folder Path:'}
                    </p>
                    <div className="flex flex-wrap items-center gap-1 text-[11px] leading-snug">
                      {segments.map((seg, idx) => (
                        <React.Fragment key={`${seg}-${idx}`}>
                          {idx > 0 && (
                            <span className="text-neutral-400" aria-hidden="true">
                              ›
                            </span>
                          )}
                          <span className="rounded bg-white px-1.5 py-0.5 font-medium text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-900">
                            {seg}
                          </span>
                        </React.Fragment>
                      ))}
                      {fileLabel && (
                        <>
                          <span className="text-neutral-400" aria-hidden="true">
                            ›
                          </span>
                          <span className="break-all rounded bg-neutral-200/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100">
                            {fileLabel}
                          </span>
                        </>
                      )}
                    </div>
                    {showBackupDetails && (
                      <p className="text-[11px] leading-relaxed text-neutral-500 dark:text-neutral-400">
                        {isBrowserMemory
                          ? settings.language === 'bn'
                            ? 'এটি অটো-সেভ কপি — ফোনের File Manager-এ থাকে না, Chrome ব্রাউজারের ভেতরের মেমোরিতে থাকে। ফোনের ফোল্ডারে আসল ফাইল পেতে নিচের "ফোন / Google Drive-এ ব্যাকাপ" বাটনে চাপ দিন।'
                            : 'This is an auto-saved copy inside browser memory (not in File Manager). Tap "Backup to Phone / Drive" below to save a real file in your phone folder.'
                          : isDocumentsPath
                            ? settings.language === 'bn'
                              ? 'খোঁজার নিয়ম: File Manager → Internal Storage → Documents → RuhulFinance ফোল্ডার খুলুন।'
                              : 'How to find: Open File Manager → Internal Storage → Documents → RuhulFinance.'
                            : settings.language === 'bn'
                              ? 'খোঁজার নিয়ম: File Manager / My Files → Internal Storage → Download (ডাউনলোডস) ফোল্ডার খুলুন।'
                              : 'How to find: Open File Manager / My Files → Internal Storage → Download.'}
                      </p>
                    )}
                  </div>
                </div>
              );
            })()}

            {(lastBackupMeta?.savedToDrive || lastBackupMeta?.driveEmail) && (
              <div className="flex items-start gap-2 border-t border-neutral-200/70 pt-2 dark:border-neutral-800">
                <Mail className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-700 dark:text-sky-400" />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="break-words text-[11px] leading-snug text-sky-800 dark:text-sky-300">
                    <span className="font-semibold">
                      {settings.language === 'bn' ? 'ড্রাইভ ফোল্ডার: ' : 'Drive Folder: '}
                    </span>
                    {lastBackupMeta?.driveFolder || 'My Drive'}
                  </p>
                  <p className="break-all text-[11px] leading-snug text-sky-800 dark:text-sky-300">
                    <span className="font-semibold">
                      {settings.language === 'bn' ? 'ড্রাইভ মেইল: ' : 'Drive Email: '}
                    </span>
                    {lastBackupMeta?.driveEmail || userEmail || (settings.language === 'bn' ? 'সেট করা হয়নি' : 'Not set')}
                  </p>
                </div>
              </div>
            )}

            {editingBackupInfo && onUpdateBackupMeta && (
              <div className="space-y-2 border-t border-neutral-200/70 pt-2.5 dark:border-neutral-800">
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  {settings.language === 'bn'
                    ? 'শেয়ার মেনু থেকে যে Google Drive ফোল্ডার ও Gmail আইডিতে ব্যাকাপ রেখেছেন সেটি এখানে সেভ করে রাখুন:'
                    : 'Record the Google Drive folder and Gmail ID where you saved your backup:'}
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={draftDriveFolder}
                    onChange={(e) => setDraftDriveFolder(e.target.value)}
                    placeholder={settings.language === 'bn' ? 'যেমন: My Drive / Backup' : 'e.g. My Drive / Backup'}
                    className="min-h-[36px] rounded-lg border border-neutral-200 bg-white px-2.5 text-xs text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
                  />
                  <input
                    type="email"
                    value={draftDriveEmail}
                    onChange={(e) => setDraftDriveEmail(e.target.value)}
                    placeholder="example@gmail.com"
                    className="min-h-[36px] rounded-lg border border-neutral-200 bg-white px-2.5 text-xs text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateBackupMeta({
                        savedToDrive: Boolean(draftDriveEmail.trim() || draftDriveFolder.trim()),
                        driveFolder: draftDriveFolder.trim() || 'My Drive',
                        driveEmail: draftDriveEmail.trim() || undefined,
                      });
                      setEditingBackupInfo(false);
                    }}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-emerald-700 px-3 text-[11px] font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>{settings.language === 'bn' ? 'সেভ করুন' : 'Save'}</span>
                  </button>
                </div>
              </div>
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

          {/* Optional Auto-Backup Schedule (rewrites single fixed file) */}
          <div className="mt-5 border-t border-neutral-100 pt-4 dark:border-neutral-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                {settings.language === 'bn'
                  ? 'অটো ব্যাকাপ সিডিউল (ঐচ্ছিক)'
                  : 'Auto-Backup Schedule (Optional)'}
              </p>
              {autoBackupInterval !== 'off' && (
                <button
                  type="button"
                  onClick={() => void onRunAutoBackupNow()}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>{settings.language === 'bn' ? 'এখনই আপডেট' : 'Update Now'}</span>
                </button>
              )}
            </div>
            <div className="mt-2 grid grid-cols-4 gap-1.5 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800">
              {(
                [
                  { id: 'off', en: 'Off', bn: 'বন্ধ' },
                  { id: 'daily', en: '1 Day', bn: '১ দিন' },
                  { id: 'weekly', en: '1 Week', bn: '১ সপ্তাহ' },
                  { id: 'monthly', en: '1 Month', bn: '১ মাস' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeAutoBackupInterval(opt.id)}
                  className={`min-h-[34px] rounded-lg px-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    autoBackupInterval === opt.id
                      ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                      : 'text-neutral-600 dark:text-neutral-300'
                  }`}
                >
                  {settings.language === 'bn' ? opt.bn : opt.en}
                </button>
              ))}
            </div>
            {autoBackupInterval !== 'off' && (
              <p className="mt-2 text-[11px] leading-relaxed text-neutral-500 dark:text-neutral-400">
                {settings.language === 'bn' ? (
                  <>
                    পরবর্তী অটো আপডেট:{' '}
                    <span className="font-semibold text-neutral-700 dark:text-neutral-200">
                      {(() => {
                        const nextIso = getNextAutoBackupAt(autoBackupInterval, lastBackupAt);
                        return nextIso
                          ? new Date(nextIso).toLocaleDateString('bn-BD', { dateStyle: 'medium' })
                          : 'শীঘ্রই';
                      })()}
                    </span>
                    {showBackupDetails && (
                      <>
                        । নির্ধারিত সময়ে অ্যাপ খুললে একই ফাইল (
                        <span className="font-mono">ruhul-finance-auto-backup.json</span>) আপডেট হয় (Android অ্যাপে ফোনের Documents ফোল্ডারে, আর Chrome-এ ব্রাউজার মেমরিতে)। Chrome ক্লিয়ার ডাটা দিলে ব্রাউজার মেমরির কপি মুছে যাবে—তাই মাঝে মাঝে উপরের বাটনে ডাউনলোড করে রাখুন বা Google Drive-এ শেয়ার করুন।
                      </>
                    )}
                  </>
                ) : (
                  <>
                    Next auto-update:{' '}
                    <span className="font-semibold text-neutral-700 dark:text-neutral-200">
                      {(() => {
                        const nextIso = getNextAutoBackupAt(autoBackupInterval, lastBackupAt);
                        return nextIso
                          ? new Date(nextIso).toLocaleDateString('en-US', { dateStyle: 'medium' })
                          : 'Soon';
                      })()}
                    </span>
                    {showBackupDetails && (
                      <>
                        . Updates <span className="font-mono">ruhul-finance-auto-backup.json</span> automatically (in Documents on Android APK, or browser memory in Chrome). Clearing Chrome data deletes the browser copy, so download a timestamped backup file or share to Google Drive regularly.
                      </>
                    )}
                  </>
                )}
              </p>
            )}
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

      {/* Group 08: About App */}
      {renderGroupHeader(
        'settings-group-about',
        '08',
        Info,
        isBn ? 'অ্যাপ পরিচিতি ও যোগাযোগ' : 'About App & Info',
        isBn ? 'ডেভেলপার তথ্য ও যোগাযোগের ঠিকানা' : 'Developer profile and contact information'
      )}
      {/* About App & Developer Info */}
      <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18]">
        <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          {settings.language === 'bn' ? 'অ্যাপ পরিচিতি (About)' : 'About'}
        </p>
        <div className="mt-4 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
          <img
            src={`${import.meta.env.BASE_URL}pwa-512x512.png`}
            alt="Ruhul Amin"
            className="h-20 w-20 shrink-0 rounded-2xl object-cover object-top ring-2 ring-emerald-700/20"
          />
          <div className="min-w-0 space-y-1.5">
            <h2 className="text-lg font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
              {settings.language === 'bn' ? 'রুহুল আমিন' : 'Ruhul Amin'}
            </h2>
            <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              {settings.language === 'bn'
                ? 'রুহুল ফাইন্যান্স · ব্যক্তিগত SAR ও BDT হিসাবরক্ষক'
                : 'Ruhul Finance · Personal SAR & BDT Ledger'}
            </p>
            <div className="flex flex-col gap-1.5 pt-1 text-sm text-neutral-700 dark:text-neutral-200">
              <a
                href="tel:01841966237"
                className="inline-flex w-fit items-center gap-2 font-mono font-medium text-emerald-700 hover:underline dark:text-emerald-400"
              >
                <Phone className="h-4 w-4 shrink-0" />
                <span>{settings.language === 'bn' ? '০১৮৪১৯৬৬২৩৭' : '01841966237'}</span>
              </a>
              <p className="inline-flex items-start gap-2 text-xs text-neutral-600 dark:text-neutral-300 sm:text-sm">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                <span>
                  {settings.language === 'bn'
                    ? 'বড় কয়া, বাগমারা, রাজশাহী'
                    : 'Boro Koya, Bagmara, Rajshahi'}
                </span>
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Group 09: Private Notes Vault (at the very bottom of Settings) */}
      {renderGroupHeader(
        'settings-group-notes',
        '09',
        FileText,
        isBn ? 'নোট (গোপন ভল্ট)' : 'Notes (Private Vault)',
        isBn
          ? 'পাসওয়ার্ড, ইউজারনেম, ব্যাংক তথ্য ও লিংক নিরাপদে সংরক্ষণ করুন'
          : 'Securely store passwords, usernames, bank details, and links'
      )}
      <SecureNotesSection
        settings={settings}
        isBn={isBn}
        userEmail={userEmail}
        onUpdateSettings={onUpdateSettings}
        onSendPasswordReset={onSendPasswordReset}
        onVerifyAccountPassword={onVerifyAccountPassword}
      />

      {/* Edit & Delete Lock PIN Modal (portaled to body for reliable viewport centering) */}
      {pinModalMode &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-export-ignore="true"
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4"
            onClick={closePinModal}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-lock-pin-title"
              className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-5 shadow-xl dark:border-neutral-800 dark:bg-[#121D18] sm:p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2
                    id="edit-lock-pin-title"
                    className="flex items-center gap-2 text-lg font-bold text-neutral-900 dark:text-neutral-50"
                  >
                    <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                    <span>
                      {pinModalMode === 'setup'
                        ? isBn
                          ? 'এডিট লক পিন সেট করুন'
                          : 'Set Edit Lock PIN'
                        : pinModalMode === 'verify_toggle'
                          ? pinTargetLockEnabled
                            ? isBn
                              ? '২ দিন পর এডিট লক চালু করুন'
                              : 'Enable 2-Day Edit Lock'
                            : isBn
                              ? 'যেকোনো সময় এডিট চালু করুন'
                              : 'Allow Edit Anytime'
                          : pinModalMode === 'change_pin'
                            ? isBn
                              ? 'পিন পরিবর্তন করুন'
                              : 'Change PIN'
                            : isBn
                              ? 'পিন রিসেট করুন'
                              : 'Reset PIN'}
                    </span>
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                    {pinModalMode === 'setup'
                      ? isBn
                        ? 'সুইচ অন/অফ সুরক্ষিত রাখতে কমপক্ষে ৪ অক্ষরের একটি পিন বা পাসওয়ার্ড দিন।'
                        : 'Choose a PIN or password (min 4 characters) to protect the edit lock toggle.'
                      : pinModalMode === 'verify_toggle'
                        ? isBn
                          ? 'অবস্থা পরিবর্তন করতে আপনার বর্তমান পিন/পাসওয়ার্ড দিন।'
                          : 'Enter your current PIN or password to switch this setting.'
                        : pinModalMode === 'change_pin'
                          ? isBn
                            ? 'বর্তমান পিন যাচাই করে নতুন পিন সেট করুন।'
                            : 'Verify your current PIN and set a new one.'
                          : resetVerifiedForNewPin
                            ? isBn
                              ? 'একাউন্ট যাচাই সফল হয়েছে। এখন নতুন পিন/পাসওয়ার্ড দিন।'
                              : 'Account verified. Enter your new PIN or password.'
                            : isBn
                              ? 'নিজস্ব মেইল সার্ভার না থাকায় সরাসরি ৬ ডিজিট OTP ইমেইল পাঠানো যায় না। এর পরিবর্তে আপনার ক্লাউড একাউন্ট পাসওয়ার্ড যাচাই করে পিন রিসেট করতে পারবেন।'
                              : 'Because this static web app has no private mail server, it cannot send a custom 6-digit OTP email. Instead, verify your Cloud account password to reset your PIN.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closePinModal}
                  aria-label={t.actions.cancel}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={(e) => void handlePinModalSubmit(e)} className="space-y-3.5">
                {(pinModalMode === 'verify_toggle' || pinModalMode === 'change_pin') && (
                  <div>
                    <label
                      htmlFor="edit-lock-current-pin"
                      className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-200"
                    >
                      {isBn ? 'বর্তমান পিন / পাসওয়ার্ড' : 'Current PIN / Password'}
                    </label>
                    <input
                      id="edit-lock-current-pin"
                      type="password"
                      autoComplete="current-password"
                      value={pinCurrentInput}
                      onChange={(e) => setPinCurrentInput(e.target.value)}
                      placeholder={isBn ? 'পিন লিখুন...' : 'Enter PIN...'}
                      className="min-h-[44px] w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
                      autoFocus
                      required
                    />
                  </div>
                )}

                {pinModalMode === 'reset_pin' && !resetVerifiedForNewPin && (
                  <div className="space-y-3">
                    {onVerifyAccountPassword ? (
                      <>
                        <div className="rounded-xl border border-sky-200 bg-sky-50/80 px-3 py-2 text-xs text-sky-900 dark:border-sky-900/70 dark:bg-sky-950/40 dark:text-sky-200">
                          <span className="font-semibold">
                            {isBn ? 'একাউন্ট ইমেইল: ' : 'Account email: '}
                          </span>
                          <span className="break-all font-mono">{userEmail}</span>
                        </div>
                        <div>
                          <label
                            htmlFor="edit-lock-account-password"
                            className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-200"
                          >
                            {isBn ? 'ক্লাউড একাউন্ট লগইন পাসওয়ার্ড' : 'Cloud Account Login Password'}
                          </label>
                          <input
                            id="edit-lock-account-password"
                            type="password"
                            autoComplete="current-password"
                            value={resetAccountPassword}
                            onChange={(e) => setResetAccountPassword(e.target.value)}
                            placeholder={isBn ? 'আপনার লগইন পাসওয়ার্ড...' : 'Your login password...'}
                            className="min-h-[44px] w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
                            autoFocus
                            required
                          />
                        </div>
                        <button
                          type="button"
                          onClick={onSendPasswordReset}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          <span>
                            {isBn
                              ? 'লগইন পাসওয়ার্ড ভুলে গেছেন? ইমেইলে রিসেট লিংক পাঠান'
                              : 'Forgot login password? Send reset link to email'}
                          </span>
                        </button>
                      </>
                    ) : (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-3 text-xs leading-relaxed text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200">
                        {isBn
                          ? 'আপনি এখন অফলাইন মোডে আছেন। ইমেইল-ভিত্তিক পিন রিসেট ব্যবহার করতে সেটিংসের উপরের অংশ থেকে ক্লাউড একাউন্টে লগইন করুন।'
                          : 'You are currently in Offline Mode. Sign in to your Cloud account at the top of Settings to reset your PIN with your account email & password.'}
                      </div>
                    )}
                  </div>
                )}

                {(pinModalMode === 'setup' ||
                  pinModalMode === 'change_pin' ||
                  (pinModalMode === 'reset_pin' && resetVerifiedForNewPin)) && (
                  <>
                    <div>
                      <label
                        htmlFor="edit-lock-new-pin"
                        className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-200"
                      >
                        {isBn ? 'নতুন পিন / পাসওয়ার্ড (কমপক্ষে ৪ অক্ষর)' : 'New PIN / Password (min 4 chars)'}
                      </label>
                      <input
                        id="edit-lock-new-pin"
                        type="password"
                        autoComplete="new-password"
                        value={pinNewInput}
                        onChange={(e) => setPinNewInput(e.target.value)}
                        placeholder={isBn ? 'নতুন পিন লিখুন...' : 'Enter new PIN...'}
                        className="min-h-[44px] w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
                        required
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="edit-lock-confirm-pin"
                        className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-200"
                      >
                        {isBn ? 'পিন / পাসওয়ার্ড আবার লিখুন' : 'Confirm PIN / Password'}
                      </label>
                      <input
                        id="edit-lock-confirm-pin"
                        type="password"
                        autoComplete="new-password"
                        value={pinConfirmInput}
                        onChange={(e) => setPinConfirmInput(e.target.value)}
                        placeholder={isBn ? 'পুনরায় পিন লিখুন...' : 'Confirm PIN...'}
                        className="min-h-[44px] w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-neutral-900 outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100"
                        required
                      />
                    </div>
                  </>
                )}

                {pinModalMode === 'verify_toggle' && (
                  <button
                    type="button"
                    onClick={() => openPinModal('reset_pin')}
                    className="text-xs font-semibold text-amber-700 hover:underline dark:text-amber-400"
                  >
                    {isBn ? 'পিন ভুলে গেছেন? রিসেট করুন' : 'Forgot PIN? Reset it'}
                  </button>
                )}

                {pinError && (
                  <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                    {pinError}
                  </p>
                )}

                <div className="flex items-center gap-2.5 pt-1">
                  {!(pinModalMode === 'reset_pin' && !resetVerifiedForNewPin && !onVerifyAccountPassword) && (
                    <button
                      type="submit"
                      disabled={pinBusy}
                      className="min-h-[44px] flex-1 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 dark:bg-emerald-600"
                    >
                      {pinBusy
                        ? isBn
                          ? 'যাচাই হচ্ছে...'
                          : 'Verifying...'
                        : pinModalMode === 'reset_pin' && !resetVerifiedForNewPin
                          ? isBn
                            ? 'পাসওয়ার্ড যাচাই করুন'
                            : 'Verify Password'
                          : isBn
                            ? 'নিশ্চিত করুন'
                            : 'Confirm'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={closePinModal}
                    disabled={pinBusy}
                    className="min-h-[44px] rounded-xl border border-neutral-200 px-4 text-sm font-medium text-neutral-600 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                  >
                    {t.actions.cancel}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
