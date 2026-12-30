import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  HandCoins,
  Info,
  RotateCcw,
  Send,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Account,
  Category,
  Currency,
  Investment,
  Language,
  Loan,
  Transaction,
  UnifiedEntryMode,
} from '../types/finance';
import { Translations } from '../i18n/translations';
import { computeLoanMetrics, formatMoney, getTodayIso, isRemittanceCategoryName } from '../utils/finance';
import { getActiveCurrencies, getCurrencyName } from '../utils/currencies';

export interface UnifiedEntrySubmitPayload {
  mode: UnifiedEntryMode;
  date: string;
  currency: Currency;
  accountId: string;
  toAccountId?: string;
  categoryId?: string;
  amount: number;
  description: string;
  notes?: string;
  // Reference details for Loan / Investment auto-sync
  refId?: string; // '__new__' or existing loan/investment ID
  refName?: string; // new person name or new investment name
  organization?: string;
  investmentCategory?: string;
  dueDate?: string;
  noAccountImpact?: boolean;
}

export interface RemittanceBridgePayload {
  date: string;
  fromCurrency: Currency;
  fromAccountId: string;
  fromCategoryId?: string;
  fromAmount: number;
  toCurrency: Currency;
  toAccountId: string;
  toAmount: number;
  description: string;
  notes?: string;
}

interface TransactionFormViewProps {
  accounts: Account[];
  categories: Category[];
  hiddenCategoryIds?: string[];
  loans: Loan[];
  investments: Investment[];
  defaultCurrency: Currency;
  language: Language;
  initialMode: UnifiedEntryMode;
  initialRefId?: string;
  editingTransaction: Transaction | null;
  pairedTransaction?: Transaction | null;
  editingTransferFeeTx?: Transaction | null;
  t: Translations;
  onSaveStandard: (tx: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>, editingId?: string) => void;
  onSaveTransferWithFee?: (payload: {
    transfer: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>;
    feeExpense: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>;
  }) => void;
  onUpdateTransferWithFee?: (payload: {
    transferId: string;
    existingFeeTxId?: string;
    transfer: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>;
    feeExpense?: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'> | null;
  }) => void;
  onSaveUnified: (payload: UnifiedEntrySubmitPayload) => void;
  onSaveRemittancePair: (payload: RemittanceBridgePayload) => void;
  onUpdateRemittancePair?: (payload: {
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
  }) => void;
  onCancelEdit: () => void;
  onNotify: (msg: string, tone: 'success' | 'error' | 'info') => void;
}

const INVESTMENT_CATEGORIES = ['Agriculture', 'Business', 'Land', 'Real Estate', 'Fixed Deposit', 'Partnership', 'Other'];

const MODE_LABELS: Record<UnifiedEntryMode, { en: string; bn: string }> = {
  income: { en: 'Income', bn: 'আয়' },
  expense: { en: 'Expense', bn: 'ব্যয়' },
  transfer: { en: 'Transfer', bn: 'ট্রান্সফার' },
  remittance: { en: 'Remittance', bn: 'রেমিট্যান্স' },
  loan_given: { en: 'Loan Given', bn: 'লোন দেয়া' },
  loan_taken: { en: 'Loan Taken', bn: 'লোন নেয়া' },
  loan_repay: { en: 'Loan Repay', bn: 'লোন পরিশোধ' },
  inv_principal: { en: 'Invest', bn: 'বিনিয়োগ' },
  inv_return: { en: 'Capital Return', bn: 'মূলধন ফেরত' },
  inv_profit: { en: 'Profit', bn: 'বিনিয়োগ লাভ' },
  inv_loss: { en: 'Loss', bn: 'বিনিয়োগ লস' },
};

const FEE_NOTE_TAG_RE = /\s*·?\s*(?:ভ্যাট\/ফি|VAT\/Fee):\s*[\d,]+(?:\.\d+)?\s*[A-Z]{3}\s*/gi;

function stripFeeNoteTag(rawNotes?: string): string {
  if (!rawNotes) return '';
  return rawNotes.replace(FEE_NOTE_TAG_RE, '').trim();
}

function parseFeeFromNotes(rawNotes?: string): string {
  if (!rawNotes) return '';
  const m = rawNotes.match(/(?:ভ্যাট\/ফি|VAT\/Fee):\s*([\d,]+(?:\.\d+)?)/i);
  return m ? m[1].replace(/,/g, '') : '';
}

interface PendingSaveConfirm {
  title: string;
  rows: Array<{ label: string; value: string; accent?: boolean }>;
  confirmLabel: string;
  execute: () => void;
}

export const TransactionFormView: React.FC<TransactionFormViewProps> = ({
  accounts,
  categories,
  hiddenCategoryIds = [],
  loans,
  investments,
  defaultCurrency,
  language,
  initialMode,
  initialRefId,
  editingTransaction,
  pairedTransaction,
  editingTransferFeeTx,
  t,
  onSaveStandard,
  onSaveTransferWithFee,
  onUpdateTransferWithFee,
  onSaveUnified,
  onSaveRemittancePair,
  onUpdateRemittancePair,
  onCancelEdit,
  onNotify,
}) => {
  const isBn = language === 'bn';

  // Detect linked Remittance pair regardless of whether user clicked Edit on sender or receiver
  const editingRemitPair = useMemo(() => {
    if (!editingTransaction || !pairedTransaction) return null;
    if (editingTransaction.type === 'expense' && pairedTransaction.type === 'income') {
      return { fromTx: editingTransaction, toTx: pairedTransaction };
    }
    if (editingTransaction.type === 'income' && pairedTransaction.type === 'expense') {
      return { fromTx: pairedTransaction, toTx: editingTransaction };
    }
    return null;
  }, [editingTransaction, pairedTransaction]);

  const initialEditPrimary = editingRemitPair ? editingRemitPair.fromTx : editingTransaction;

  const hydratedTxIdRef = useRef<string | null>(editingTransaction?.id ?? null);
  const [mode, setMode] = useState<UnifiedEntryMode>(
    editingRemitPair ? 'remittance' : editingTransaction ? editingTransaction.type : initialMode
  );
  const [date, setDate] = useState<string>(initialEditPrimary ? initialEditPrimary.date : getTodayIso());
  const [currency, setCurrency] = useState<Currency>(
    initialEditPrimary ? initialEditPrimary.currency : defaultCurrency
  );
  const [accountId, setAccountId] = useState<string>(
    initialEditPrimary ? initialEditPrimary.accountId : ''
  );
  const [toAccountId, setToAccountId] = useState<string>(
    editingTransaction && !editingRemitPair ? (editingTransaction.toAccountId ?? '') : ''
  );
  const [categoryId, setCategoryId] = useState<string>(
    editingTransaction && !editingRemitPair ? (editingTransaction.categoryId ?? '') : ''
  );
  const [amount, setAmount] = useState<string>(
    initialEditPrimary ? String(initialEditPrimary.amount) : ''
  );
  const [description, setDescription] = useState<string>(
    initialEditPrimary ? initialEditPrimary.description : ''
  );
  const [notes, setNotes] = useState<string>(
    editingTransaction
      ? editingTransaction.type === 'transfer'
        ? stripFeeNoteTag(editingTransaction.notes)
        : (initialEditPrimary?.notes ?? '')
      : ''
  );
  const [error, setError] = useState<string>('');
  const [pendingConfirm, setPendingConfirm] = useState<PendingSaveConfirm | null>(null);

  // Lock background scrolling and close confirmation dialog on Escape
  useEffect(() => {
    if (!pendingConfirm) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPendingConfirm(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [pendingConfirm]);

  // Unified Loan / Investment reference state
  const [selectedRefId, setSelectedRefId] = useState<string>('__new__');
  const [newRefName, setNewRefName] = useState<string>('');
  const [organization, setOrganization] = useState<string>('');
  const [invCategory, setInvCategory] = useState<string>('Business');
  const [dueDate, setDueDate] = useState<string>('');
  const [noAccountImpact, setNoAccountImpact] = useState<boolean>(false);

  // Active currencies across accounts, loans, investments, and defaultCurrency
  const activeCurrencies = useMemo(
    () => getActiveCurrencies({ accounts, loans, investments, defaultCurrency }),
    [accounts, loans, investments, defaultCurrency]
  );

  // Cross-currency Remittance bridge state (prioritizes BDT accounts when sending from foreign currency)
  const targetAccounts = useMemo(() => {
    const others = accounts.filter((a) => a.currency !== currency);
    return [...others].sort((a, b) => {
      if (a.currency === 'BDT' && b.currency !== 'BDT') return -1;
      if (b.currency === 'BDT' && a.currency !== 'BDT') return 1;
      return a.currency.localeCompare(b.currency);
    });
  }, [accounts, currency]);
  const [creditBdt, setCreditBdt] = useState<boolean>(true);
  const [bdtAccountId, setBdtAccountId] = useState<string>(() =>
    editingRemitPair ? editingRemitPair.toTx.accountId : ''
  );
  const [bdtAmount, setBdtAmount] = useState<string>(() =>
    editingRemitPair ? String(editingRemitPair.toTx.amount) : ''
  );
  const selectedTargetAccount = targetAccounts.find((a) => a.id === bdtAccountId);
  const targetCurrency: Currency =
    selectedTargetAccount?.currency ?? editingRemitPair?.toTx.currency ?? 'BDT';

  // Automatically match an existing VAT/Tax/Fee category if the user has one (optional — never required!)
  const autoFeeCategory = useMemo(
    () =>
      categories.find(
        (c) =>
          c.type === 'expense' &&
          !isRemittanceCategoryName(c.name) &&
          /vat|tax|fee|charge|ভ্যাট|ট্যাক্স|ফি|চার্জ/i.test(c.name)
      ),
    [categories]
  );
  const [transferFeeAmount, setTransferFeeAmount] = useState<string>(() => {
    if (editingTransferFeeTx) return String(editingTransferFeeTx.amount);
    if (editingTransaction?.type === 'transfer') return parseFeeFromNotes(editingTransaction.notes);
    return '';
  });

  const isLoanMode = mode === 'loan_given' || mode === 'loan_taken' || mode === 'loan_repay';
  const isInvMode = mode === 'inv_principal' || mode === 'inv_return' || mode === 'inv_profit' || mode === 'inv_loss';

  const matchingAccounts = useMemo(
    () => accounts.filter((a) => a.currency === currency),
    [accounts, currency]
  );

  const matchingLoans = useMemo(() => {
    if (mode === 'loan_given') return loans.filter((l) => l.currency === currency && l.direction === 'given');
    if (mode === 'loan_taken') return loans.filter((l) => l.currency === currency && l.direction === 'taken');
    return loans.filter((l) => l.currency === currency && computeLoanMetrics(l).remaining > 0.0001);
  }, [loans, currency, mode]);

  const matchingInvestments = useMemo(
    () => investments.filter((i) => i.currency === currency),
    [investments, currency]
  );

  const matchingCategories = useMemo(() => {
    if (mode === 'income' || mode === 'expense') {
      return categories.filter((c) => {
        if (c.type !== mode) return false;
        const isOrigEdit = Boolean(editingTransaction && editingTransaction.categoryId === c.id);
        if (isOrigEdit) return true;
        if (isRemittanceCategoryName(c.name)) return false;
        if (hiddenCategoryIds.includes(c.id)) return false;
        return true;
      });
    }
    return [];
  }, [categories, mode, editingTransaction, hiddenCategoryIds]);

  const selectedLoan = loans.find((l) => l.id === selectedRefId);
  const selectedInv = investments.find((i) => i.id === selectedRefId);
  const selectedAccount = accounts.find((a) => a.id === accountId);
  const selectedToAccount = accounts.find((a) => a.id === toAccountId);
  const selectedCategory = categories.find((c) => c.id === categoryId);

  const isRemittanceMode = mode === 'remittance';

  const showRemittanceBridge = isRemittanceMode && targetAccounts.length > 0;

  const computedExchangeRate = useMemo(() => {
    const fromVal = Number(amount);
    const toVal = Number(bdtAmount);
    if (!Number.isFinite(fromVal) || fromVal <= 0 || !Number.isFinite(toVal) || toVal <= 0) {
      return null;
    }
    return Math.round((toVal / fromVal) * 10000) / 10000;
  }, [amount, bdtAmount]);

  useEffect(() => {
    if (bdtAccountId && !targetAccounts.some((a) => a.id === bdtAccountId)) {
      setBdtAccountId('');
    }
  }, [targetAccounts, bdtAccountId]);

  const resetFormFields = (
    nextMode: UnifiedEntryMode = mode,
    nextCurrency: Currency = currency,
    keepDate = false
  ) => {
    if (!keepDate) {
      setDate(getTodayIso());
    }
    setCurrency(nextCurrency);
    // Reset accounts, categories & reference names to blank "Select..." so users never accidentally reuse previous entries
    setAccountId('');
    setToAccountId('');
    setBdtAccountId('');
    setCategoryId('');
    setAmount('');
    setBdtAmount('');
    setTransferFeeAmount('');
    setDescription('');
    setNotes('');
    setNewRefName('');
    setOrganization('');
    setDueDate('');
    setNoAccountImpact(false);
    setError('');
    if (nextMode === 'loan_given' || nextMode === 'loan_taken' || nextMode === 'inv_principal') {
      setSelectedRefId('__new__');
    } else {
      setSelectedRefId('');
    }
  };

  // Sync when editing or navigated from Quick Actions / Loans / Investments
  useEffect(() => {
    if (editingTransaction) {
      const hydrationKey = editingRemitPair
        ? `${editingRemitPair.fromTx.id}_${editingRemitPair.toTx.id}`
        : `${editingTransaction.id}_${editingTransferFeeTx?.id ?? ''}`;
      if (hydratedTxIdRef.current !== hydrationKey) {
        hydratedTxIdRef.current = hydrationKey;
        if (editingRemitPair) {
          setMode('remittance');
          setDate(editingRemitPair.fromTx.date);
          setCurrency(editingRemitPair.fromTx.currency);
          setAccountId(editingRemitPair.fromTx.accountId);
          setToAccountId('');
          setCategoryId('');
          setAmount(String(editingRemitPair.fromTx.amount));
          setCreditBdt(true);
          setBdtAccountId(editingRemitPair.toTx.accountId);
          setBdtAmount(String(editingRemitPair.toTx.amount));
          setDescription(editingRemitPair.fromTx.description);
          setNotes(editingRemitPair.fromTx.notes ?? '');
          setTransferFeeAmount('');
        } else {
          setMode(editingTransaction.type);
          setDate(editingTransaction.date);
          setCurrency(editingTransaction.currency);
          setAccountId(editingTransaction.accountId);
          setToAccountId(editingTransaction.toAccountId ?? '');
          setCategoryId(editingTransaction.categoryId ?? '');
          setAmount(String(editingTransaction.amount));
          setDescription(editingTransaction.description);
          if (editingTransaction.type === 'transfer') {
            setNotes(stripFeeNoteTag(editingTransaction.notes));
            setTransferFeeAmount(
              editingTransferFeeTx
                ? String(editingTransferFeeTx.amount)
                : parseFeeFromNotes(editingTransaction.notes)
            );
          } else {
            setNotes(editingTransaction.notes ?? '');
            setTransferFeeAmount('');
          }
          setBdtAccountId('');
          setBdtAmount('');
        }
        setError('');
      }
      return;
    }

    hydratedTxIdRef.current = null;
    if (initialMode === 'remittance' || initialRefId === '__remittance__') {
      const remitDefaultCurr =
        defaultCurrency === 'BDT'
          ? activeCurrencies.find((c) => c !== 'BDT') ?? defaultCurrency
          : defaultCurrency;
      setMode('remittance');
      resetFormFields('remittance', remitDefaultCurr, true);
      setSelectedRefId('__new__');
      return;
    }

    let nextCurrency = defaultCurrency;
    if (initialRefId) {
      const foundLoan = loans.find((l) => l.id === initialRefId);
      const foundInv = investments.find((i) => i.id === initialRefId);
      if (foundLoan) nextCurrency = foundLoan.currency;
      else if (foundInv) nextCurrency = foundInv.currency;
    }

    setMode(initialMode);
    resetFormFields(initialMode, nextCurrency, true);
    if (initialRefId) {
      setSelectedRefId(initialRefId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingTransaction?.id, pairedTransaction?.id, editingTransferFeeTx?.id, initialMode, initialRefId]);

  // Clear invalid non-empty account selections when currency changes (never auto-fill blank placeholders!)
  useEffect(() => {
    if (editingTransaction) return;
    if (accountId && !matchingAccounts.some((a) => a.id === accountId)) {
      setAccountId('');
    }
    if (mode === 'transfer' && toAccountId && (!matchingAccounts.some((a) => a.id === toAccountId) || toAccountId === accountId)) {
      setToAccountId('');
    }
  }, [currency, matchingAccounts, accountId, toAccountId, mode, editingTransaction]);

  // Clear invalid non-empty category selection when switching modes (never auto-fill blank placeholders!)
  useEffect(() => {
    if (editingTransaction) return;
    if ((mode === 'income' || mode === 'expense') && categoryId) {
      if (!matchingCategories.some((c) => c.id === categoryId)) {
        setCategoryId('');
      }
    }
  }, [mode, matchingCategories, categoryId, editingTransaction]);

  // Keep reference selector valid when switching modes or currency (never auto-select first item over blank)
  useEffect(() => {
    if (editingTransaction) return;
    if (mode === 'loan_repay') {
      if (selectedRefId && !matchingLoans.some((l) => l.id === selectedRefId)) {
        setSelectedRefId('');
      }
    } else if (mode === 'inv_return' || mode === 'inv_profit' || mode === 'inv_loss') {
      if (selectedRefId && !matchingInvestments.some((i) => i.id === selectedRefId)) {
        setSelectedRefId('');
      }
    } else if (mode === 'loan_given' || mode === 'loan_taken') {
      if (selectedRefId !== '__new__' && !matchingLoans.some((l) => l.id === selectedRefId)) {
        setSelectedRefId('__new__');
      }
    } else if (mode === 'inv_principal') {
      if (selectedRefId !== '__new__' && !matchingInvestments.some((i) => i.id === selectedRefId)) {
        setSelectedRefId('__new__');
      }
    }
  }, [mode, matchingLoans, matchingInvestments, selectedRefId, editingTransaction]);

  // Auto-select matching default category when switching to a linked mode
  const resolveDefaultCategoryId = (nextMode: UnifiedEntryMode): string | undefined => {
    const keywordMap: Partial<Record<UnifiedEntryMode, string>> = {
      loan_given: 'loan given',
      loan_taken: 'loan taken',
      loan_repay: selectedLoan?.direction === 'given' ? 'loan repayment received' : 'loan repayment',
      inv_principal: 'investment',
      inv_return: 'investment return',
      inv_profit: 'investment profit',
      inv_loss: 'investment loss',
    };
    const kw = keywordMap[nextMode];
    if (!kw) return undefined;
    return categories.find((c) => c.name.toLowerCase().includes(kw))?.id;
  };

  // Flow preview text ("কোন একাউন্ট থেকে কোথায়")
  const flowPreview = useMemo(() => {
    const accName = selectedAccount?.name ?? (isBn ? 'একাউন্ট' : 'Account');
    const toName = selectedToAccount?.name ?? (isBn ? 'গন্তব্য একাউন্ট' : 'Account');
    switch (mode) {
      case 'income':
        return `${selectedCategory?.name ?? (isBn ? 'আয়ের খাত' : 'Income')} → ${accName} (+)`;
      case 'expense':
        return `${accName} (-) → ${selectedCategory?.name ?? (isBn ? 'ব্যয়ের খাত' : 'Expense')}`;
      case 'remittance':
        if (showRemittanceBridge && creditBdt && computedExchangeRate && selectedTargetAccount) {
          return `${accName} (-) ${amount} ${currency} → ${selectedTargetAccount.name} (+) ${bdtAmount} ${targetCurrency} · @ ${computedExchangeRate} ${targetCurrency}/${currency}`;
        }
        return `${accName} (-) → ${isBn ? 'রেমিট্যান্স' : 'Remittance'}`;
      case 'transfer': {
        const feeVal = Number(transferFeeAmount);
        if (Number.isFinite(feeVal) && feeVal > 0) {
          const feeLabel = autoFeeCategory?.name ?? (isBn ? 'ভ্যাট/ট্যাক্স ও ফি' : 'VAT / Transfer Fee');
          return `${accName} (-) ${amount || '0'} → ${toName} (+)  |  ${accName} (-) ${transferFeeAmount} → ${feeLabel}`;
        }
        return `${accName} (-) → ${toName} (+)`;
      }
      case 'loan_given': {
        const who = selectedRefId === '__new__' ? newRefName.trim() || (isBn ? 'ব্যক্তির নাম' : 'Person') : selectedLoan?.counterparty ?? '';
        return `${accName} (-) → ${who} (${isBn ? 'পাওনা লোনে যোগ হবে' : 'Auto-added to Lent Loans'})`;
      }
      case 'loan_taken': {
        const who = selectedRefId === '__new__' ? newRefName.trim() || (isBn ? 'ব্যক্তির নাম' : 'Lender') : selectedLoan?.counterparty ?? '';
        return `${who} (${isBn ? 'দেনা লোনে যোগ হবে' : 'Auto-added to Borrowed Loans'}) → ${accName} (+)`;
      }
      case 'loan_repay': {
        if (!selectedLoan) return isBn ? 'একটি চালু লোন নির্বাচন করুন' : 'Select an active loan';
        if (selectedLoan.direction === 'given') {
          return `${selectedLoan.counterparty} (${isBn ? 'বকেয়া কমবে' : 'Reduces receivable'}) → ${accName} (+)`;
        }
        return `${accName} (-) → ${selectedLoan.counterparty} (${isBn ? 'দেনা কমবে' : 'Reduces payable'})`;
      }
      case 'inv_principal': {
        const what = selectedRefId === '__new__' ? newRefName.trim() || (isBn ? 'বিনিয়োগের নাম' : 'Investment') : selectedInv?.name ?? '';
        return `${accName} (-) → ${what} (${isBn ? 'বিনিয়োগ মূলধনে যোগ হবে' : 'Auto-added to Investments'})`;
      }
      case 'inv_return': {
        const what = selectedInv?.name ?? (isBn ? 'বিনিয়োগ' : 'Investment');
        return `${what} (${isBn ? 'প্রাপ্য মূলধন কমবে' : 'Reduces receivable'}) → ${accName} (+)`;
      }
      case 'inv_profit': {
        const what = selectedInv?.name ?? (isBn ? 'বিনিয়োগ' : 'Investment');
        return `${what} (${isBn ? 'মুনাফায় যোগ হবে' : 'Added to Profit'}) → ${accName} (+)`;
      }
      case 'inv_loss': {
        const what = selectedInv?.name ?? (isBn ? 'বিনিয়োগ' : 'Investment');
        return noAccountImpact
          ? `${what} (${isBn ? 'শুধু বিনিয়োগ ব্যালেন্স/লসে যোগ হবে, ব্যাংক অপরিবর্তিত' : 'Updates Investment Loss only, bank untouched'})`
          : `${accName} (-) → ${what} (${isBn ? 'বিনিয়োগ লসে যোগ হবে' : 'Auto-added to Investment Loss'})`;
      }
    }
  }, [mode, selectedAccount, selectedToAccount, selectedCategory, selectedLoan, selectedInv, selectedRefId, newRefName, noAccountImpact, isBn, showRemittanceBridge, creditBdt, computedExchangeRate, selectedTargetAccount, targetCurrency, currency, amount, bdtAmount, transferFeeAmount, autoFeeCategory, editingTransaction]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError(t.form.requiredAmountError);
      return;
    }

    const fromAcc = accounts.find((a) => a.id === accountId);
    if (!fromAcc) {
      setError(isBn ? 'সঠিক একটি একাউন্ট নির্বাচন করুন।' : 'Please select a valid account.');
      return;
    }
    if (fromAcc.currency !== currency) {
      setError(t.form.sameCurrencyError);
      return;
    }

    const rounded = Math.round(parsedAmount * 100) / 100;
    const txDate = date || getTodayIso();
    const modeLabel = isBn ? MODE_LABELS[mode].bn : MODE_LABELS[mode].en;
    const baseConfirmRows = (extraRows: Array<{ label: string; value: string; accent?: boolean }>) => [
      { label: isBn ? 'ধরন' : 'Type', value: modeLabel },
      { label: isBn ? 'তারিখ' : 'Date', value: txDate },
      ...extraRows,
      ...(description.trim()
        ? [{ label: isBn ? 'বিবরণ' : 'Description', value: description.trim() }]
        : []),
      ...(notes.trim()
        ? [{ label: isBn ? 'নোট' : 'Notes', value: notes.trim() }]
        : []),
    ];

    const openConfirm = (
      isUpdate: boolean,
      rows: Array<{ label: string; value: string; accent?: boolean }>,
      execute: () => void
    ) => {
      setPendingConfirm({
        title: isUpdate
          ? isBn
            ? 'আপডেট নিশ্চিত করুন'
            : 'Confirm Update'
          : isBn
            ? 'সংরক্ষণের আগে তথ্য যাচাই করুন'
            : 'Confirm Details Before Saving',
        rows,
        confirmLabel: isUpdate
          ? isBn
            ? 'ওকে, আপডেট করুন'
            : 'OK, Update'
          : isBn
            ? 'ওকে, সেভ করুন'
            : 'OK, Save',
        execute: () => {
          setPendingConfirm(null);
          execute();
        },
      });
    };

    // Editing a linked Cross-Currency Remittance pair (updates BOTH sender & receiver!)
    if (editingRemitPair && onUpdateRemittancePair) {
      const targetAcc = targetAccounts.find((a) => a.id === bdtAccountId);
      const parsedTarget = Number(bdtAmount);
      if (!targetAcc) {
        setError(
          isBn ? 'গন্তব্য ব্যাংক/ওয়ালেট নির্বাচন করুন।' : 'Please select a destination account.'
        );
        return;
      }
      if (!Number.isFinite(parsedTarget) || parsedTarget <= 0) {
        setError(
          isBn
            ? `প্রাপ্ত সঠিক ${targetAcc.currency} পরিমাণ লিখুন।`
            : `Please enter a valid ${targetAcc.currency} amount received.`
        );
        return;
      }
      const roundedTarget = Math.round(parsedTarget * 100) / 100;
      const rate = Math.round((roundedTarget / rounded) * 10000) / 10000;
      const defaultLabel = isBn ? 'রেমিট্যান্স' : 'Remittance';
      const finalDesc =
        description.trim() || `${defaultLabel} (${fromAcc.name} → ${targetAcc.name})`;

      openConfirm(
        true,
        baseConfirmRows([
          { label: isBn ? 'প্রেরক একাউন্ট' : 'From Account', value: `${fromAcc.name} (${currency})` },
          {
            label: isBn ? 'প্রেরিত পরিমাণ' : 'Sent Amount',
            value: formatMoney(rounded, currency),
            accent: true,
          },
          {
            label: isBn ? 'প্রাপক একাউন্ট' : 'To Account',
            value: `${targetAcc.name} (${targetAcc.currency})`,
          },
          {
            label: isBn ? 'প্রাপ্ত পরিমাণ' : 'Received Amount',
            value: formatMoney(roundedTarget, targetAcc.currency),
            accent: true,
          },
          { label: isBn ? 'রেট' : 'Rate', value: `1 ${currency} = ${rate} ${targetAcc.currency}` },
        ]),
        () => {
          onUpdateRemittancePair({
            fromTxId: editingRemitPair.fromTx.id,
            toTxId: editingRemitPair.toTx.id,
            date: txDate,
            fromCurrency: currency,
            fromAccountId: fromAcc.id,
            fromAmount: rounded,
            toCurrency: targetAcc.currency,
            toAccountId: targetAcc.id,
            toAmount: roundedTarget,
            description: finalDesc,
            notes: notes.trim() || undefined,
          });
          onCancelEdit();
        }
      );
      return;
    }

    // Editing an existing standard transaction (including Transfer with linked VAT/Fee!)
    if (editingTransaction) {
      if (mode === 'transfer') {
        const toAcc = accounts.find((a) => a.id === toAccountId);
        if (!toAcc || toAcc.id === fromAcc.id) {
          setError(t.form.sameAccountError);
          return;
        }
        if (toAcc.currency !== fromAcc.currency) {
          setError(t.form.sameCurrencyError);
          return;
        }
        const trimmedFee = transferFeeAmount.trim();
        const parsedFee = trimmedFee ? Number(trimmedFee) : 0;
        if (trimmedFee && (!Number.isFinite(parsedFee) || parsedFee < 0)) {
          setError(
            isBn
              ? 'সঠিক ট্রান্সফার ফি / ভ্যাট পরিমাণ লিখুন।'
              : 'Please enter a valid transfer fee / VAT amount.'
          );
          return;
        }
        const roundedFee = parsedFee > 0 ? Math.round(parsedFee * 100) / 100 : 0;
        const feeLabel =
          autoFeeCategory?.name ??
          (isBn ? 'ভ্যাট / ট্যাক্স (ট্রান্সফার ফি)' : 'VAT / Transfer Fee');
        const trimmedNotes = stripFeeNoteTag(notes.trim());
        const feeNoteTag =
          roundedFee > 0
            ? isBn
              ? `ভ্যাট/ফি: ${roundedFee} ${currency}`
              : `VAT/Fee: ${roundedFee} ${currency}`
            : '';
        const finalNotes = feeNoteTag
          ? trimmedNotes
            ? `${trimmedNotes} · ${feeNoteTag}`
            : feeNoteTag
          : trimmedNotes || undefined;
        const fallbackDesc = `${fromAcc.name} → ${toAcc.name}`;
        const finalDesc = description.trim() || fallbackDesc;

        openConfirm(
          true,
          baseConfirmRows([
            { label: isBn ? 'উৎস একাউন্ট' : 'From Account', value: `${fromAcc.name} (${currency})` },
            { label: isBn ? 'গন্তব্য একাউন্ট' : 'To Account', value: `${toAcc.name} (${currency})` },
            {
              label: isBn ? 'ট্রান্সফার পরিমাণ' : 'Amount',
              value: formatMoney(rounded, currency),
              accent: true,
            },
            ...(roundedFee > 0
              ? [{ label: isBn ? 'ভ্যাট/ফি' : 'VAT / Fee', value: formatMoney(roundedFee, currency) }]
              : editingTransferFeeTx
                ? [{ label: isBn ? 'ভ্যাট/ফি' : 'VAT / Fee', value: isBn ? 'মুছে ফেলা হবে' : 'Removed' }]
                : []),
          ]),
          () => {
            if (onUpdateTransferWithFee) {
              onUpdateTransferWithFee({
                transferId: editingTransaction.id,
                existingFeeTxId: editingTransferFeeTx?.id,
                transfer: {
                  type: 'transfer',
                  date: txDate,
                  currency,
                  accountId: fromAcc.id,
                  toAccountId: toAcc.id,
                  amount: rounded,
                  description: finalDesc,
                  notes: finalNotes,
                },
                feeExpense:
                  roundedFee > 0
                    ? {
                        type: 'expense',
                        date: txDate,
                        currency,
                        accountId: fromAcc.id,
                        categoryId: autoFeeCategory?.id,
                        amount: roundedFee,
                        description: description.trim()
                          ? `${description.trim()} · ${feeLabel}`
                          : `${feeLabel} · ${fromAcc.name} → ${toAcc.name}`,
                        notes: trimmedNotes || undefined,
                      }
                    : null,
              });
            } else {
              onSaveStandard(
                {
                  type: 'transfer',
                  date: txDate,
                  currency,
                  accountId: fromAcc.id,
                  toAccountId: toAcc.id,
                  amount: rounded,
                  description: finalDesc,
                  notes: finalNotes,
                },
                editingTransaction.id
              );
            }
            onCancelEdit();
          }
        );
        return;
      }

      if ((mode === 'income' || mode === 'expense') && !categoryId) {
        setError(isBn ? 'একটি ক্যাটাগরি নির্বাচন করুন।' : 'Please select a category.');
        return;
      }
      const fallbackDesc =
        selectedCategory?.name ?? (mode === 'income' ? t.actions.income : t.actions.expense);
      const finalDesc = description.trim() || fallbackDesc;

      openConfirm(
        true,
        baseConfirmRows([
          { label: isBn ? 'একাউন্ট' : 'Account', value: `${fromAcc.name} (${currency})` },
          ...(selectedCategory
            ? [{ label: isBn ? 'ক্যাটাগরি' : 'Category', value: selectedCategory.name }]
            : []),
          {
            label: isBn ? 'পরিমাণ' : 'Amount',
            value: formatMoney(rounded, currency),
            accent: true,
          },
        ]),
        () => {
          onSaveStandard(
            {
              type: mode === 'income' ? 'income' : 'expense',
              date: txDate,
              currency,
              accountId: fromAcc.id,
              categoryId: categoryId || undefined,
              amount: rounded,
              description: finalDesc,
              notes: notes.trim() || undefined,
            },
            editingTransaction.id
          );
          onCancelEdit();
        }
      );
      return;
    }

    // Standalone Remittance (no category needed!)
    if (mode === 'remittance') {
      const defaultLabel = isBn ? 'রেমিট্যান্স' : 'Remittance';
      if (showRemittanceBridge && creditBdt && bdtAmount.trim()) {
        const parsedTarget = Number(bdtAmount);
        if (!Number.isFinite(parsedTarget) || parsedTarget <= 0) {
          setError(
            isBn
              ? `প্রাপ্ত সঠিক ${targetCurrency} পরিমাণ লিখুন।`
              : `Please enter a valid ${targetCurrency} amount received.`
          );
          return;
        }
        const targetAcc = targetAccounts.find((a) => a.id === bdtAccountId);
        if (!targetAcc) {
          setError(
            isBn
              ? 'গন্তব্য ব্যাংক/ওয়ালেট নির্বাচন করুন।'
              : 'Please select a destination account.'
          );
          return;
        }
        const roundedTarget = Math.round(parsedTarget * 100) / 100;
        const rate = Math.round((roundedTarget / rounded) * 10000) / 10000;
        openConfirm(
          false,
          baseConfirmRows([
            { label: isBn ? 'প্রেরক একাউন্ট' : 'From Account', value: `${fromAcc.name} (${currency})` },
            {
              label: isBn ? 'প্রেরিত পরিমাণ' : 'Sent Amount',
              value: formatMoney(rounded, currency),
              accent: true,
            },
            {
              label: isBn ? 'গন্তব্য একাউন্ট' : 'To Account',
              value: `${targetAcc.name} (${targetAcc.currency})`,
            },
            {
              label: isBn ? 'প্রাপ্ত পরিমাণ' : 'Received Amount',
              value: formatMoney(roundedTarget, targetAcc.currency),
              accent: true,
            },
            { label: isBn ? 'রেট' : 'Rate', value: `1 ${currency} = ${rate} ${targetAcc.currency}` },
          ]),
          () => {
            onSaveRemittancePair({
              date: txDate,
              fromCurrency: currency,
              fromAccountId: fromAcc.id,
              fromAmount: rounded,
              toCurrency: targetAcc.currency,
              toAccountId: targetAcc.id,
              toAmount: roundedTarget,
              description:
                description.trim() || `${defaultLabel} (${fromAcc.name} → ${targetAcc.name})`,
              notes: notes.trim() || undefined,
            });
            resetFormFields('remittance', currency, true);
          }
        );
        return;
      }

      const rawDesc = description.trim();
      const remitDesc = rawDesc
        ? /remit|রেমিট|hundi|হুন্ডি/i.test(rawDesc)
          ? rawDesc
          : `${defaultLabel} · ${rawDesc}`
        : `${defaultLabel} · ${fromAcc.name}`;
      openConfirm(
        false,
        baseConfirmRows([
          { label: isBn ? 'প্রেরক একাউন্ট' : 'From Account', value: `${fromAcc.name} (${currency})` },
          {
            label: isBn ? 'পরিমাণ' : 'Amount',
            value: formatMoney(rounded, currency),
            accent: true,
          },
        ]),
        () => {
          onSaveStandard({
            type: 'expense',
            date: txDate,
            currency,
            accountId: fromAcc.id,
            amount: rounded,
            description: remitDesc,
            notes: notes.trim() || undefined,
          });
          resetFormFields('remittance', currency, true);
        }
      );
      return;
    }

    // Standard Income / Expense / Transfer
    if (mode === 'income' || mode === 'expense' || mode === 'transfer') {
      if (mode === 'transfer') {
        const toAcc = accounts.find((a) => a.id === toAccountId);
        if (!toAcc || toAcc.id === fromAcc.id) {
          setError(t.form.sameAccountError);
          return;
        }
        if (toAcc.currency !== fromAcc.currency) {
          setError(t.form.sameCurrencyError);
          return;
        }
        if (transferFeeAmount.trim()) {
          const parsedFee = Number(transferFeeAmount);
          if (!Number.isFinite(parsedFee) || parsedFee < 0) {
            setError(
              isBn
                ? 'সঠিক ট্রান্সফার ফি / ভ্যাট পরিমাণ লিখুন।'
                : 'Please enter a valid transfer fee / VAT amount.'
            );
            return;
          }
          if (parsedFee > 0) {
            const roundedFee = Math.round(parsedFee * 100) / 100;
            const feeLabel =
              autoFeeCategory?.name ??
              (isBn ? 'ভ্যাট / ট্যাক্স (ট্রান্সফার ফি)' : 'VAT / Transfer Fee');
            const feeNoteTag = isBn
              ? `ভ্যাট/ফি: ${roundedFee} ${currency}`
              : `VAT/Fee: ${roundedFee} ${currency}`;
            const trimmedNotes = notes.trim();
            const fallbackDesc = `${fromAcc.name} → ${toAcc.name}`;
            const transferTx: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'> = {
              type: 'transfer',
              date: txDate,
              currency,
              accountId: fromAcc.id,
              toAccountId: toAcc.id,
              amount: rounded,
              description: description.trim() || fallbackDesc,
              notes: trimmedNotes ? `${trimmedNotes} · ${feeNoteTag}` : feeNoteTag,
            };
            const feeTx: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'> = {
              type: 'expense',
              date: txDate,
              currency,
              accountId: fromAcc.id,
              categoryId: autoFeeCategory?.id,
              amount: roundedFee,
              description: description.trim()
                ? `${description.trim()} · ${feeLabel}`
                : `${feeLabel} · ${fromAcc.name} → ${toAcc.name}`,
              notes: trimmedNotes || undefined,
            };
            openConfirm(
              false,
              baseConfirmRows([
                { label: isBn ? 'উৎস একাউন্ট' : 'From Account', value: `${fromAcc.name} (${currency})` },
                { label: isBn ? 'গন্তব্য একাউন্ট' : 'To Account', value: `${toAcc.name} (${currency})` },
                {
                  label: isBn ? 'ট্রান্সফার পরিমাণ' : 'Transfer Amount',
                  value: formatMoney(rounded, currency),
                  accent: true,
                },
                {
                  label: isBn ? 'ভ্যাট/ফি' : 'VAT / Fee',
                  value: formatMoney(roundedFee, currency),
                },
              ]),
              () => {
                if (onSaveTransferWithFee) {
                  onSaveTransferWithFee({ transfer: transferTx, feeExpense: feeTx });
                } else {
                  onSaveStandard(transferTx);
                  onSaveStandard(feeTx);
                }
                resetFormFields(mode, currency, true);
              }
            );
            return;
          }
        }

        const fallbackDesc = `${fromAcc.name} → ${toAcc.name}`;
        openConfirm(
          false,
          baseConfirmRows([
            { label: isBn ? 'উৎস একাউন্ট' : 'From Account', value: `${fromAcc.name} (${currency})` },
            { label: isBn ? 'গন্তব্য একাউন্ট' : 'To Account', value: `${toAcc.name} (${currency})` },
            {
              label: isBn ? 'পরিমাণ' : 'Amount',
              value: formatMoney(rounded, currency),
              accent: true,
            },
          ]),
          () => {
            onSaveStandard({
              type: 'transfer',
              date: txDate,
              currency,
              accountId: fromAcc.id,
              toAccountId: toAcc.id,
              amount: rounded,
              description: description.trim() || fallbackDesc,
              notes: notes.trim() || undefined,
            });
            resetFormFields(mode, currency, true);
          }
        );
        return;
      }

      if (!categoryId) {
        setError(isBn ? 'একটি ক্যাটাগরি নির্বাচন করুন।' : 'Please select a category.');
        return;
      }
      const fallbackDesc =
        selectedCategory?.name ?? (mode === 'income' ? t.actions.income : t.actions.expense);
      openConfirm(
        false,
        baseConfirmRows([
          { label: isBn ? 'একাউন্ট' : 'Account', value: `${fromAcc.name} (${currency})` },
          ...(selectedCategory
            ? [{ label: isBn ? 'ক্যাটাগরি' : 'Category', value: selectedCategory.name }]
            : []),
          {
            label: isBn ? 'পরিমাণ' : 'Amount',
            value: formatMoney(rounded, currency),
            accent: true,
          },
        ]),
        () => {
          onSaveStandard({
            type: mode,
            date: txDate,
            currency,
            accountId: fromAcc.id,
            categoryId: categoryId || undefined,
            amount: rounded,
            description: description.trim() || fallbackDesc,
            notes: notes.trim() || undefined,
          });
          resetFormFields(mode, currency, true);
        }
      );
      return;
    }

    // Linked Loan modes
    if (mode === 'loan_given' || mode === 'loan_taken') {
      if (selectedRefId === '__new__' && !newRefName.trim()) {
        setError(
          isBn
            ? 'ব্যক্তির নাম লিখুন (যাকে লোন দিচ্ছেন / যার কাছ থেকে নিচ্ছেন)।'
            : 'Please enter the person or lender name.'
        );
        return;
      }
      const refNameFinal =
        selectedRefId === '__new__' ? newRefName.trim() : selectedLoan?.counterparty ?? '';
      openConfirm(
        false,
        baseConfirmRows([
          { label: isBn ? 'একাউন্ট' : 'Account', value: `${fromAcc.name} (${currency})` },
          { label: isBn ? 'ব্যক্তি' : 'Person', value: refNameFinal },
          {
            label: isBn ? 'পরিমাণ' : 'Amount',
            value: formatMoney(rounded, currency),
            accent: true,
          },
        ]),
        () => {
          onSaveUnified({
            mode,
            date: txDate,
            currency,
            accountId: fromAcc.id,
            categoryId: resolveDefaultCategoryId(mode),
            amount: rounded,
            description:
              description.trim() ||
              (mode === 'loan_given'
                ? `Loan given to ${refNameFinal}`
                : `Loan taken from ${refNameFinal}`),
            notes: notes.trim() || undefined,
            refId: selectedRefId,
            refName: refNameFinal,
            dueDate: dueDate || undefined,
          });
          resetFormFields(mode, currency, true);
        }
      );
      return;
    }

    if (mode === 'loan_repay') {
      if (!selectedLoan) {
        setError(
          isBn
            ? 'পরিশোধের জন্য একটি চালু লোন নির্বাচন করুন।'
            : 'Please select an active loan to repay.'
        );
        return;
      }
      openConfirm(
        false,
        baseConfirmRows([
          { label: isBn ? 'একাউন্ট' : 'Account', value: `${fromAcc.name} (${currency})` },
          { label: isBn ? 'ব্যক্তি' : 'Person', value: selectedLoan.counterparty },
          {
            label: isBn ? 'পরিমাণ' : 'Amount',
            value: formatMoney(rounded, currency),
            accent: true,
          },
        ]),
        () => {
          onSaveUnified({
            mode,
            date: txDate,
            currency,
            accountId: fromAcc.id,
            categoryId: resolveDefaultCategoryId(mode),
            amount: rounded,
            description:
              description.trim() ||
              (selectedLoan.direction === 'given'
                ? `Loan repayment from ${selectedLoan.counterparty}`
                : `Loan repayment to ${selectedLoan.counterparty}`),
            notes: notes.trim() || undefined,
            refId: selectedLoan.id,
            refName: selectedLoan.counterparty,
          });
          resetFormFields(mode, currency, true);
        }
      );
      return;
    }

    // Linked Investment modes
    if (mode === 'inv_principal') {
      if (selectedRefId === '__new__' && !newRefName.trim()) {
        setError(isBn ? 'বিনিয়োগের নাম লিখুন।' : 'Please enter the investment name.');
        return;
      }
      const refNameFinal =
        selectedRefId === '__new__' ? newRefName.trim() : selectedInv?.name ?? '';
      openConfirm(
        false,
        baseConfirmRows([
          { label: isBn ? 'একাউন্ট' : 'Account', value: `${fromAcc.name} (${currency})` },
          { label: isBn ? 'বিনিয়োগ' : 'Investment', value: refNameFinal },
          {
            label: isBn ? 'পরিমাণ' : 'Amount',
            value: formatMoney(rounded, currency),
            accent: true,
          },
        ]),
        () => {
          onSaveUnified({
            mode,
            date: txDate,
            currency,
            accountId: fromAcc.id,
            categoryId: resolveDefaultCategoryId(mode),
            amount: rounded,
            description: description.trim() || `Investment in ${refNameFinal}`,
            notes: notes.trim() || undefined,
            refId: selectedRefId,
            refName: refNameFinal,
            organization: organization.trim() || undefined,
            investmentCategory: invCategory,
          });
          resetFormFields(mode, currency, true);
        }
      );
      return;
    }

    if (mode === 'inv_return' || mode === 'inv_profit' || mode === 'inv_loss') {
      if (!selectedInv) {
        setError(
          isBn ? 'একটি বিনিয়োগ রেফারেন্স নির্বাচন করুন।' : 'Please select an investment reference.'
        );
        return;
      }
      const defaultDesc =
        mode === 'inv_return'
          ? `Principal return · ${selectedInv.name}`
          : mode === 'inv_profit'
            ? `Profit · ${selectedInv.name}`
            : `Loss · ${selectedInv.name}`;
      openConfirm(
        false,
        baseConfirmRows([
          { label: isBn ? 'একাউন্ট' : 'Account', value: `${fromAcc.name} (${currency})` },
          { label: isBn ? 'বিনিয়োগ' : 'Investment', value: selectedInv.name },
          {
            label: isBn ? 'পরিমাণ' : 'Amount',
            value: formatMoney(rounded, currency),
            accent: true,
          },
        ]),
        () => {
          onSaveUnified({
            mode,
            date: txDate,
            currency,
            accountId: fromAcc.id,
            categoryId: resolveDefaultCategoryId(mode),
            amount: rounded,
            description: description.trim() || defaultDesc,
            notes: notes.trim() || undefined,
            refId: selectedInv.id,
            refName: selectedInv.name,
            noAccountImpact: mode === 'inv_loss' ? noAccountImpact : false,
          });
          resetFormFields(mode, currency, true);
        }
      );
    }
  };

  const handleManualReset = () => {
    if (editingTransaction) onCancelEdit();
    resetFormFields(mode, defaultCurrency);
    onNotify(t.messages.formReset, 'info');
  };

  const inputClass =
    'min-h-[46px] w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-neutral-900 outline-none transition-colors focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100 dark:focus:border-emerald-500';
  const labelClass = 'mb-1.5 block text-xs font-semibold text-neutral-600 dark:text-neutral-300';

  const accountFieldLabel =
    mode === 'transfer'
      ? `${t.form.fromAccount} (${currency})`
      : mode === 'income' || mode === 'loan_taken' || mode === 'inv_return' || mode === 'inv_profit'
        ? isBn
          ? `যে একাউন্টে ঢুকবে (${currency})`
          : `To Account (${currency})`
        : mode === 'loan_repay'
          ? selectedLoan?.direction === 'given'
            ? isBn
              ? `যে একাউন্টে ফেরত আসবে (${currency})`
              : `Received Into Account (${currency})`
            : isBn
              ? `যে একাউন্ট থেকে পরিশোধ (${currency})`
              : `Paid From Account (${currency})`
          : mode === 'inv_loss'
            ? isBn
              ? `একাউন্ট (যদি নগদ কাটা যায়) (${currency})`
              : `Account (If cash deducted) (${currency})`
            : isBn
              ? `যে একাউন্ট থেকে যাবে (${currency})`
              : `From Account (${currency})`;

  const coreModes: Array<{ id: UnifiedEntryMode; icon: React.FC<{ className?: string }>; activeCls: string }> = [
    { id: 'income', icon: ArrowDownLeft, activeCls: 'bg-emerald-700 text-white dark:bg-emerald-600' },
    { id: 'expense', icon: ArrowUpRight, activeCls: 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900' },
    { id: 'transfer', icon: ArrowLeftRight, activeCls: 'bg-sky-700 text-white dark:bg-sky-600' },
  ];

  const linkedModes: Array<{ id: UnifiedEntryMode; icon: React.FC<{ className?: string }>; activeCls: string }> = [
    { id: 'loan_given', icon: HandCoins, activeCls: 'bg-amber-600 text-white dark:bg-amber-500' },
    { id: 'loan_taken', icon: HandCoins, activeCls: 'bg-amber-700 text-white dark:bg-amber-600' },
    { id: 'loan_repay', icon: ArrowDownLeft, activeCls: 'bg-emerald-700 text-white dark:bg-emerald-600' },
    { id: 'inv_principal', icon: TrendingUp, activeCls: 'bg-sky-700 text-white dark:bg-sky-600' },
    { id: 'inv_return', icon: ArrowDownLeft, activeCls: 'bg-sky-600 text-white dark:bg-sky-500' },
    { id: 'inv_profit', icon: TrendingUp, activeCls: 'bg-emerald-700 text-white dark:bg-emerald-600' },
    { id: 'inv_loss', icon: TrendingDown, activeCls: 'bg-rose-600 text-white dark:bg-rose-600' },
  ];

  return (
    <div className="animate-rf-in mx-auto max-w-2xl space-y-5 pb-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
          {editingTransaction
            ? t.form.editingTransaction
            : isBn
              ? 'এক পেজে সব লেনদেন'
              : 'Unified Entry Hub'}
        </h1>
        <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
          {editingTransaction
            ? isBn
              ? 'আগের সব তথ্য অপরিবর্তিত রাখা হয়েছে — শুধু যা পরিবর্তন করতে চান সেটি এডিট করে আপডেট করুন।'
              : 'All existing details are kept as saved — change only what you want and tap Update.'
            : isBn
              ? 'আয়, ব্যয়, ট্রান্সফার, লোন, বিনিয়োগ, লাভ ও লস—সব এখানে যোগ করলেই সংশ্লিষ্ট পেজ ও একাউন্টে অটো যোগ-বিয়োগ হবে।'
              : 'Enter income, expense, transfer, loans, investments, profit, or loss in one place—linked pages update automatically.'}
        </p>
      </div>

      {editingTransaction && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-900/70 dark:bg-amber-950/35 dark:text-amber-200">
          {editingRemitPair ? (
            <>
              <span className="font-semibold">
                {isBn
                  ? 'রেমিট্যান্স এডিট (প্রেরক ও প্রাপক একসাথে আপডেট হবে): '
                  : 'Editing Remittance Pair (both sides update together): '}
              </span>
              <span className="font-mono font-semibold tabular-nums">
                {formatMoney(editingRemitPair.fromTx.amount, editingRemitPair.fromTx.currency)}
                {' → '}
                {formatMoney(editingRemitPair.toTx.amount, editingRemitPair.toTx.currency)}
              </span>
              {' · '}
              <span className="font-mono">{editingRemitPair.fromTx.date}</span>
            </>
          ) : (
            <>
              <span className="font-semibold">
                {isBn ? 'মূল রেকর্ড: ' : 'Original Record: '}
              </span>
              <span className="font-medium">{editingTransaction.description}</span>
              {' · '}
              <span className="font-mono font-semibold tabular-nums">
                {formatMoney(editingTransaction.amount, editingTransaction.currency)}
              </span>
              {' · '}
              <span className="font-mono">{editingTransaction.date}</span>
            </>
          )}
        </div>
      )}

      {/* Core type selector (hidden when editing a linked Remittance pair so the pair stays intact) */}
      <div className="space-y-2.5">
        {!editingRemitPair && (
          <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-neutral-200/70 p-1.5 dark:bg-neutral-800/80">
            {coreModes.map((item) => {
              const Icon = item.icon;
              const active = mode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setMode(item.id);
                    setError('');
                  }}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition-colors whitespace-nowrap sm:text-sm ${
                    active ? `${item.activeCls} shadow-xs` : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{isBn ? MODE_LABELS[item.id].bn : MODE_LABELS[item.id].en}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Linked Loan & Investment selector (hidden when editing a legacy plain tx) */}
        {!editingTransaction && (
          <div className="rounded-2xl border border-neutral-200 bg-white p-2 dark:border-neutral-800 dark:bg-[#121D18]">
            <p className="mb-1.5 px-1.5 text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
              {isBn ? 'লোন ও বিনিয়োগ (অটো সিঙ্ক)' : 'Loans & Investments (Auto-Sync)'}
            </p>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {linkedModes.map((item) => {
                const Icon = item.icon;
                const active = mode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setMode(item.id);
                      setError('');
                      setNoAccountImpact(false);
                    }}
                    className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? `${item.activeCls} shadow-xs`
                        : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200/70 dark:bg-neutral-800/80 dark:text-neutral-300 dark:hover:bg-neutral-700'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{isBn ? MODE_LABELS[item.id].bn : MODE_LABELS[item.id].en}</span>
                  </button>
                );
              })}

              {/* 8th slot: Standalone Remittance mode (no category needed) */}
              <button
                type="button"
                onClick={() => {
                  setMode('remittance');
                  setError('');
                  setNoAccountImpact(false);
                  if (currency === 'BDT') {
                    const foreign = activeCurrencies.find((c) => c !== 'BDT');
                    if (foreign) setCurrency(foreign);
                  }
                }}
                className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  isRemittanceMode
                    ? 'bg-sky-700 text-white shadow-xs dark:bg-sky-600'
                    : 'bg-sky-50 text-sky-800 hover:bg-sky-100 dark:bg-sky-950/60 dark:text-sky-300 dark:hover:bg-sky-900/60'
                }`}
              >
                <Send className="h-3.5 w-3.5 shrink-0" />
                <span>{isBn ? 'রেমিট্যান্স' : 'Remittance'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Form card */}
      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#121D18] sm:p-6"
      >
        {/* Live flow preview strip */}
        <div className="flex items-start gap-2.5 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
          <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{flowPreview}</span>
        </div>

        {/* Helpful currency/transfer notes */}
        {mode === 'transfer' && (
          <div className="flex items-start gap-2.5 rounded-xl bg-sky-50 px-3.5 py-2.5 text-xs leading-relaxed text-sky-900 dark:bg-sky-950/50 dark:text-sky-200">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{t.form.transferRuleHint}</span>
          </div>
        )}

        {isRemittanceMode && (
          <div className="flex items-start gap-2.5 rounded-xl bg-emerald-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {isBn
                ? 'রেমিট্যান্সের জন্য কোনো ক্যাটাগরি লাগবে না। প্রেরক একাউন্ট থেকে টাকা কাটবে এবং চাইলে অন্য মুদ্রার (যেমন BDT) একাউন্টে অটো রেটসহ আয় হিসেবে যোগ হবে।'
                : 'No category needed for Remittance. Deducts from the source account and can automatically credit another currency account (e.g. BDT) with auto exchange rate.'}
            </span>
          </div>
        )}

        {/* Currency + Date */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="tx-currency" className={labelClass}>
              {t.form.currency}
            </label>
            {activeCurrencies.length <= 3 ? (
              <div
                className={`grid gap-1.5 rounded-xl border border-neutral-200 bg-neutral-50 p-1 dark:border-neutral-700 dark:bg-[#0D1612] ${
                  activeCurrencies.length === 1
                    ? 'grid-cols-1'
                    : activeCurrencies.length === 2
                      ? 'grid-cols-2'
                      : 'grid-cols-3'
                }`}
              >
                {activeCurrencies.map((curr) => (
                  <button
                    key={curr}
                    type="button"
                    onClick={() => setCurrency(curr)}
                    className={`min-h-[38px] rounded-lg text-sm font-semibold transition-colors ${
                      currency === curr
                        ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                        : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white'
                    }`}
                  >
                    {curr}
                  </button>
                ))}
              </div>
            ) : (
              <select
                id="tx-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as Currency)}
                className={inputClass}
              >
                {activeCurrencies.map((curr) => (
                  <option key={curr} value={curr}>
                    {curr} — {getCurrencyName(curr, language)}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label htmlFor="tx-date" className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                {t.form.date}
              </label>
              {date !== getTodayIso() && (
                <button
                  type="button"
                  onClick={() => setDate(getTodayIso())}
                  className="text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  {isBn ? 'আজকের তারিখ' : 'Today'}
                </button>
              )}
            </div>
            <input
              id="tx-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
              required
            />
          </div>
        </div>

        {/* Account & Category / Reference selectors */}
        {mode === 'transfer' ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="tx-from-account" className={labelClass}>
                {t.form.fromAccount} ({currency})
              </label>
              <select
                id="tx-from-account"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className={inputClass}
                required
              >
                <option value="">{isBn ? '— একাউন্ট নির্বাচন করুন —' : '— Select Account —'}</option>
                {matchingAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.currency})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="tx-to-account" className={labelClass}>
                {t.form.toAccount} ({currency})
              </label>
              <select
                id="tx-to-account"
                value={toAccountId}
                onChange={(e) => setToAccountId(e.target.value)}
                className={inputClass}
                required
              >
                <option value="">{isBn ? '— গন্তব্য নির্বাচন করুন —' : '— Select Destination —'}</option>
                {matchingAccounts
                  .filter((a) => a.id !== accountId)
                  .map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({acc.currency})
                    </option>
                  ))}
              </select>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className={isRemittanceMode ? 'sm:col-span-2' : undefined}>
              <label htmlFor="tx-account" className={labelClass}>
                {accountFieldLabel}
              </label>
              <select
                id="tx-account"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className={inputClass}
                disabled={mode === 'inv_loss' && noAccountImpact}
                required
              >
                <option value="">{isBn ? '— একাউন্ট নির্বাচন করুন —' : '— Select Account —'}</option>
                {matchingAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.currency})
                  </option>
                ))}
              </select>
            </div>

            {(mode === 'income' || mode === 'expense') && (
              <div>
                <label htmlFor="tx-category" className={labelClass}>
                  {t.form.category}
                </label>
                <select
                  id="tx-category"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className={inputClass}
                  required
                >
                  <option value="">{isBn ? '— ক্যাটাগরি নির্বাচন করুন —' : '— Select Category —'}</option>
                  {matchingCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Loan reference picker */}
            {isLoanMode && (
              <div>
                <label htmlFor="tx-loan-ref" className={labelClass}>
                  {isBn ? 'লোন রেফারেন্স (ব্যক্তি)' : 'Loan Reference (Person)'}
                </label>
                <select
                  id="tx-loan-ref"
                  value={selectedRefId}
                  onChange={(e) => setSelectedRefId(e.target.value)}
                  className={inputClass}
                  required={mode === 'loan_repay'}
                >
                  {(mode === 'loan_given' || mode === 'loan_taken') && (
                    <option value="__new__">
                      {isBn ? '+ নতুন ব্যক্তি যোগ করুন' : '+ Add New Person / Loan'}
                    </option>
                  )}
                  {mode === 'loan_repay' && (
                    <option value="">
                      {matchingLoans.length === 0
                        ? isBn
                          ? 'কোনো চালু লোন নেই'
                          : 'No active loans in ' + currency
                        : isBn
                          ? '— ব্যক্তি নির্বাচন করুন —'
                          : '— Select Person —'}
                    </option>
                  )}
                  {matchingLoans.map((l) => {
                    const m = computeLoanMetrics(l);
                    const dirTag = l.direction === 'given' ? (isBn ? 'পাওনা' : 'Lent') : isBn ? 'দেনা' : 'Borrowed';
                    return (
                      <option key={l.id} value={l.id}>
                        {l.counterparty} ({dirTag} · {formatMoney(m.remaining, l.currency)} left)
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            {/* Investment reference picker */}
            {isInvMode && (
              <div>
                <label htmlFor="tx-inv-ref" className={labelClass}>
                  {isBn ? 'বিনিয়োগ রেফারেন্স' : 'Investment Reference'}
                </label>
                <select
                  id="tx-inv-ref"
                  value={selectedRefId}
                  onChange={(e) => setSelectedRefId(e.target.value)}
                  className={inputClass}
                  required={mode !== 'inv_principal'}
                >
                  {mode === 'inv_principal' && (
                    <option value="__new__">
                      {isBn ? '+ নতুন বিনিয়োগ যোগ করুন' : '+ Add New Investment'}
                    </option>
                  )}
                  {mode !== 'inv_principal' && (
                    <option value="">
                      {matchingInvestments.length === 0
                        ? isBn
                          ? 'কোনো বিনিয়োগ নেই'
                          : 'No investments in ' + currency
                        : isBn
                          ? '— বিনিয়োগ নির্বাচন করুন —'
                          : '— Select Investment —'}
                    </option>
                  )}
                  {matchingInvestments.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({formatMoney(i.principalAmount, i.currency)})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {/* New Loan extra fields */}
        {(mode === 'loan_given' || mode === 'loan_taken') && selectedRefId === '__new__' && (
          <div className="grid grid-cols-1 gap-4 rounded-xl bg-neutral-50 p-4 dark:bg-[#0D1612] sm:grid-cols-2">
            <div>
              <label htmlFor="loan-person" className={labelClass}>
                {t.loans.counterparty}
              </label>
              <input
                id="loan-person"
                type="text"
                value={newRefName}
                onChange={(e) => setNewRefName(e.target.value)}
                placeholder={isBn ? 'যেমন: পরিচিত ব্যক্তি বা প্রতিষ্ঠান' : 'e.g. Contact or person name'}
                className={inputClass}
                required
              />
            </div>
            <div>
              <label htmlFor="loan-due" className={labelClass}>
                {t.loans.dueDate}
              </label>
              <input
                id="loan-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>
        )}

        {/* New Investment extra fields */}
        {mode === 'inv_principal' && selectedRefId === '__new__' && (
          <div className="grid grid-cols-1 gap-4 rounded-xl bg-neutral-50 p-4 dark:bg-[#0D1612] sm:grid-cols-3">
            <div>
              <label htmlFor="inv-name" className={labelClass}>
                {t.investments.name}
              </label>
              <input
                id="inv-name"
                type="text"
                value={newRefName}
                onChange={(e) => setNewRefName(e.target.value)}
                placeholder={isBn ? 'যেমন: জমি লিজ' : 'e.g. Retail Shop'}
                className={inputClass}
                required
              />
            </div>
            <div>
              <label htmlFor="inv-org" className={labelClass}>
                {t.investments.organization}
              </label>
              <input
                id="inv-org"
                type="text"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder={isBn ? 'ব্যক্তি / প্রতিষ্ঠান' : 'Partner / Company'}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="inv-cat" className={labelClass}>
                {t.investments.category}
              </label>
              <select
                id="inv-cat"
                value={invCategory}
                onChange={(e) => setInvCategory(e.target.value)}
                className={inputClass}
              >
                {INVESTMENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Non-cash loss toggle */}
        {mode === 'inv_loss' && (
          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-3 text-xs font-medium text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
            <input
              type="checkbox"
              checked={noAccountImpact}
              onChange={(e) => setNoAccountImpact(e.target.checked)}
              className="h-4 w-4 rounded accent-rose-600"
            />
            <span>
              {isBn
                ? 'ব্যাংক থেকে টাকা কাটেনি — শুধু বিনিয়োগ মূলধন ও লসে সমন্বয় করুন'
                : 'Paper / capital loss only (do not deduct from bank account balance)'}
            </span>
          </label>
        )}

        {/* Quick warning hint if user picks Investment/Loan category under plain Expense */}
        {!editingTransaction &&
          (mode === 'expense' || mode === 'income') &&
          selectedCategory &&
          /loan|investment|বিনিয়োগ|লোন|ঋণ/i.test(selectedCategory.name) && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
              <span>
                {isBn
                  ? 'লোন বা বিনিয়োগ পেজে অটো যোগ-বিয়োগ করতে উপরের "লোন ও বিনিয়োগ" বাটন নির্বাচন করুন।'
                  : 'Want this to auto-update your Loans or Investments page?'}
              </span>
              <button
                type="button"
                onClick={() => {
                  const n = selectedCategory.name.toLowerCase();
                  if (n.includes('profit')) setMode('inv_profit');
                  else if (n.includes('loss')) setMode('inv_loss');
                  else if (n.includes('return')) setMode('inv_return');
                  else if (n.includes('invest')) setMode('inv_principal');
                  else if (n.includes('taken')) setMode('loan_taken');
                  else if (n.includes('repay')) setMode('loan_repay');
                  else setMode('loan_given');
                }}
                className="rounded-lg bg-amber-600 px-2.5 py-1 font-semibold text-white hover:bg-amber-700"
              >
                {isBn ? 'অটো সিঙ্কে নিন' : 'Switch to Auto-Sync'}
              </button>
            </div>
          )}

        {/* Amount */}
        <div>
          <label htmlFor="tx-amount" className={labelClass}>
            {t.form.amount} ({currency})
          </label>
          <input
            id="tx-amount"
            type="number"
            step="0.01"
            min="0.01"
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={`${inputClass} font-mono text-lg font-semibold tabular-nums`}
            required
          />
        </div>

        {/* Optional Transfer Fee / VAT-Tax (shown for both new and edit Transfer!) */}
        {mode === 'transfer' && (
          <div className="space-y-2.5 rounded-2xl border border-amber-200/80 bg-amber-50/50 p-4 dark:border-amber-900/60 dark:bg-amber-950/25">
            <label
              htmlFor="tx-transfer-fee"
              className="block text-xs font-semibold text-amber-900 dark:text-amber-200"
            >
              {isBn
                ? `ভ্যাট / ট্যাক্স / ট্রান্সফার ফি (${currency}) — ঐচ্ছিক`
                : `VAT / Tax / Transfer Fee (${currency}) — Optional`}
            </label>
            <input
              id="tx-transfer-fee"
              type="number"
              step="0.01"
              min="0"
              inputMode="decimal"
              placeholder="0.00"
              value={transferFeeAmount}
              onChange={(e) => setTransferFeeAmount(e.target.value)}
              className={`${inputClass} font-mono font-semibold tabular-nums`}
            />
            <p className="text-[11px] leading-relaxed text-amber-900/80 dark:text-amber-200/80">
              {isBn
                ? `কোনো ক্যাটাগরি সিলেক্ট করতে হবে না—শুধু "${selectedAccount?.name ?? 'উৎস একাউন্ট'}" থেকে কাটবে, গন্তব্য একাউন্টে যোগ হবে না। ট্রান্সফার ও ব্যয়ের তালিকায় এবং রিপোর্টে কারেন্সি অনুযায়ী অটো দেখাবে।`
                : `No category needed — deducted only from "${selectedAccount?.name ?? 'source account'}" (never added to destination). Shows automatically with the transfer, in expenses, and in Reports by currency.`}
            </p>
          </div>
        )}

        {/* Optional Cross-Currency Remittance Bridge (works for ANY foreign currency -> BDT or other currency) */}
        {showRemittanceBridge && (
          <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900/70 dark:bg-emerald-950/30">
            {!editingRemitPair && (
              <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                <input
                  type="checkbox"
                  checked={creditBdt}
                  onChange={(e) => setCreditBdt(e.target.checked)}
                  className="h-4 w-4 rounded accent-emerald-700"
                />
                <span>
                  {isBn
                    ? `অন্য কারেন্সির (${targetCurrency}) ব্যাংকে অটো আয় হিসেবে যোগ করুন (রেটসহ)`
                    : `Also credit a ${targetCurrency} destination account (auto exchange rate)`}
                </span>
              </label>
            )}

            {(creditBdt || editingRemitPair) && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="remit-bdt-account" className={labelClass}>
                    {isBn ? 'গন্তব্য ব্যাংক / ওয়ালেট' : 'Destination Account'}
                  </label>
                  <select
                    id="remit-bdt-account"
                    value={bdtAccountId}
                    onChange={(e) => setBdtAccountId(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">{isBn ? '— গন্তব্য নির্বাচন করুন —' : '— Select Destination —'}</option>
                    {targetAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.currency})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="remit-bdt-amount" className={labelClass}>
                    {isBn ? `প্রাপ্ত পরিমাণ (${targetCurrency})` : `Received Amount (${targetCurrency})`}
                  </label>
                  <input
                    id="remit-bdt-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    inputMode="decimal"
                    placeholder={isBn ? 'যেমন: 32450' : 'e.g. 32450'}
                    value={bdtAmount}
                    onChange={(e) => setBdtAmount(e.target.value)}
                    className={`${inputClass} font-mono font-semibold tabular-nums`}
                  />
                </div>

                {computedExchangeRate !== null && (
                  <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3.5 py-2.5 text-xs dark:bg-[#0D1612]">
                    <span className="font-medium text-neutral-600 dark:text-neutral-300">
                      {isBn ? 'এই রেমিট্যান্সের অটো রেট:' : 'Auto Exchange Rate:'}
                    </span>
                    <span className="font-mono text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                      1 {currency} = {computedExchangeRate} {targetCurrency}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Description */}
        <div>
          <label htmlFor="tx-description" className={labelClass}>
            {t.form.description}
          </label>
          <input
            id="tx-description"
            type="text"
            placeholder={isBn ? 'সংক্ষিপ্ত বিবরণ (ঐচ্ছিক)' : 'Optional short description'}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={inputClass}
          />
        </div>

        {/* Notes */}
        <div>
          <label htmlFor="tx-notes" className={labelClass}>
            {t.form.notes}
          </label>
          <textarea
            id="tx-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-neutral-900 outline-none transition-colors focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-neutral-700 dark:bg-[#0D1612] dark:text-neutral-100 dark:focus:border-emerald-500"
            placeholder={isBn ? 'রেফারেন্স নোট বা শর্ত' : 'Optional reference details'}
          />
        </div>

        {error && (
          <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
            {error}
          </p>
        )}

        {/* Submit / Reset buttons */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            className="min-h-[48px] flex-1 rounded-xl bg-emerald-700 px-6 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 active:scale-[0.99] dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            {editingTransaction ? t.actions.update : t.actions.save}
          </button>

          <button
            type="button"
            onClick={handleManualReset}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-white px-5 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            <RotateCcw className="h-4 w-4" />
            <span>{t.actions.reset}</span>
          </button>

          {editingTransaction && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="min-h-[48px] rounded-xl px-4 text-sm font-medium text-neutral-500 transition-colors hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white"
            >
              {t.actions.cancel}
            </button>
          )}
        </div>
      </form>

      {/* Pre-save compact confirmation modal (portaled to body so it always centers in viewport without scrolling) */}
      {pendingConfirm &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-label={pendingConfirm.title}
            onClick={(e) => {
              if (e.target === e.currentTarget) setPendingConfirm(null);
            }}
          >
            <div className="max-h-[85dvh] w-full max-w-sm overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xl dark:border-neutral-700 dark:bg-[#121D18]">
              <div className="mb-3 flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-50">
                  {pendingConfirm.title}
                </h2>
              </div>

              <div className="divide-y divide-neutral-100 rounded-xl border border-neutral-200/80 bg-neutral-50/70 px-3.5 py-1 dark:divide-neutral-800 dark:border-neutral-800 dark:bg-[#0D1612]">
                {pendingConfirm.rows.map((row, idx) => (
                  <div
                    key={`${row.label}-${idx}`}
                    className="flex items-start justify-between gap-3 py-2 text-xs"
                  >
                    <span className="shrink-0 text-neutral-500 dark:text-neutral-400">
                      {row.label}
                    </span>
                    <span
                      className={`break-words text-right ${
                        row.accent
                          ? 'font-mono text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400'
                          : 'font-medium text-neutral-900 dark:text-neutral-100'
                      }`}
                    >
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setPendingConfirm(null)}
                  className="min-h-[44px] flex-1 rounded-xl border border-neutral-200 bg-white px-4 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                >
                  {isBn ? 'ফিরে যান' : 'Back'}
                </button>
                <button
                  type="button"
                  autoFocus
                  onClick={pendingConfirm.execute}
                  className="min-h-[44px] flex-1 rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 active:scale-[0.99] dark:bg-emerald-600 dark:hover:bg-emerald-500"
                >
                  {pendingConfirm.confirmLabel}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
