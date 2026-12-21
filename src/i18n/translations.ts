import { Language } from '../types/finance';

export interface Translations {
  appName: string;
  nav: {
    home: string;
    add: string;
    addShort: string;
    transactions: string;
    transactionsShort: string;
    loans: string;
    investments: string;
    investmentsShort: string;
    reports: string;
    settings: string;
  };
  dashboard: {
    greeting: string;
    subtitle: string;
    totalBalance: string;
    totalIncome: string;
    totalExpenses: string;
    totalSavings: string;
    quickActions: string;
    bankAccounts: string;
    manageAccounts: string;
    recentTransactions: string;
    viewAll: string;
    monthlyOverview: string;
    independentNotice: string;
    noTransactions: string;
    logFirst: string;
  };
  actions: {
    income: string;
    expense: string;
    transfer: string;
    loan: string;
    investment: string;
    save: string;
    update: string;
    reset: string;
    cancel: string;
    edit: string;
    delete: string;
    confirm: string;
    addAccount: string;
    addCategory: string;
    addLoan: string;
    addInvestment: string;
    addRepayment: string;
    addReturn: string;
    addProfit: string;
    exportJson: string;
    importJson: string;
    exportCsv: string;
    resetData: string;
    loadSample: string;
    clearAll: string;
  };
  form: {
    date: string;
    currency: string;
    account: string;
    fromAccount: string;
    toAccount: string;
    category: string;
    amount: string;
    description: string;
    notes: string;
    openingBalance: string;
    accountName: string;
    accountType: string;
    bank: string;
    wallet: string;
    cash: string;
    remittanceHint: string;
    transferRuleHint: string;
    sameCurrencyError: string;
    sameAccountError: string;
    requiredAmountError: string;
    editingTransaction: string;
    newEntry: string;
  };
  transactions: {
    title: string;
    searchPlaceholder: string;
    all: string;
    allCurrencies: string;
    allAccounts: string;
    noMatches: string;
    summaryNote: string;
  };
  loans: {
    title: string;
    subtitle: string;
    counterparty: string;
    direction: string;
    given: string;
    taken: string;
    loanAmount: string;
    paidAmount: string;
    remaining: string;
    dueDate: string;
    status: string;
    repaymentHistory: string;
    noLoans: string;
    noRepayments: string;
    linkAccount: string;
    statuses: {
      active: string;
      partial: string;
      paid: string;
      overdue: string;
    };
  };
  investments: {
    title: string;
    subtitle: string;
    name: string;
    organization: string;
    category: string;
    principal: string;
    returned: string;
    receivable: string;
    profit: string;
    history: string;
    principalNote: string;
    noInvestments: string;
    noEntries: string;
    principalReturnLabel: string;
    profitLabel: string;
  };
  reports: {
    title: string;
    subtitle: string;
    daily: string;
    monthly: string;
    yearly: string;
    incomeVsExpense: string;
    categoryExpenses: string;
    accountBalances: string;
    savingsTrend: string;
    sarSummary: string;
    bdtSummary: string;
    noChartData: string;
  };
  settings: {
    title: string;
    subtitle: string;
    language: string;
    theme: string;
    light: string;
    dark: string;
    currencyDisplay: string;
    currencyCode: string;
    currencySymbol: string;
    defaultCurrency: string;
    accountsTitle: string;
    categoriesTitle: string;
    incomeCategories: string;
    expenseCategories: string;
    backupTitle: string;
    backupDesc: string;
    dangerTitle: string;
    dangerDesc: string;
    syncReadyNote: string;
  };
  messages: {
    txSaved: string;
    txUpdated: string;
    txDeleted: string;
    accountSaved: string;
    accountDeleted: string;
    accountHasTx: string;
    categorySaved: string;
    categoryDeleted: string;
    loanSaved: string;
    repaymentSaved: string;
    loanDeleted: string;
    investmentSaved: string;
    entrySaved: string;
    investmentDeleted: string;
    backupExported: string;
    backupRestored: string;
    dataResetSample: string;
    dataCleared: string;
    formReset: string;
  };
}

const en: Translations = {
  appName: 'Ruhul Finance',
  nav: {
    home: 'Home',
    add: 'Add Transaction',
    addShort: 'Add',
    transactions: 'Transactions',
    transactionsShort: 'History',
    loans: 'Loans',
    investments: 'Investments',
    investmentsShort: 'Invest',
    reports: 'Reports',
    settings: 'Settings',
  },
  dashboard: {
    greeting: 'Financial Overview',
    subtitle: 'Independent SAR & BDT balances updated automatically',
    totalBalance: 'Total Balance',
    totalIncome: 'Income',
    totalExpenses: 'Expenses',
    totalSavings: 'Net Savings',
    quickActions: 'Quick Actions',
    bankAccounts: 'Accounts & Wallets',
    manageAccounts: 'Manage Accounts',
    recentTransactions: 'Recent Transactions',
    viewAll: 'View All',
    monthlyOverview: 'This Month',
    independentNotice: 'SAR and BDT are always tracked separately with no automatic currency conversion.',
    noTransactions: 'No transactions recorded yet.',
    logFirst: 'Add First Entry',
  },
  actions: {
    income: 'Income',
    expense: 'Expense',
    transfer: 'Transfer',
    loan: 'Loan',
    investment: 'Invest',
    save: 'Save',
    update: 'Update',
    reset: 'Reset',
    cancel: 'Cancel',
    edit: 'Edit',
    delete: 'Delete',
    confirm: 'Confirm',
    addAccount: 'Add Account',
    addCategory: 'Add Category',
    addLoan: 'Add Loan',
    addInvestment: 'Add Investment',
    addRepayment: 'Record Repayment',
    addReturn: 'Return Principal',
    addProfit: 'Record Profit',
    exportJson: 'Export JSON Backup',
    importJson: 'Restore JSON Backup',
    exportCsv: 'Export CSV',
    resetData: 'Reset Data',
    loadSample: 'Restore Sample Data',
    clearAll: 'Start Clean (Zero Balances)',
  },
  form: {
    date: 'Date',
    currency: 'Currency',
    account: 'Account',
    fromAccount: 'From Account',
    toAccount: 'To Account',
    category: 'Category',
    amount: 'Amount',
    description: 'Description',
    notes: 'Notes (Optional)',
    openingBalance: 'Opening Balance',
    accountName: 'Account Name',
    accountType: 'Account Type',
    bank: 'Bank',
    wallet: 'Wallet',
    cash: 'Cash',
    remittanceHint:
      'Remittance entries are independent. Record your SAR outflow as an Expense and your BDT receipt as a separate Income with no auto-conversion.',
    transferRuleHint:
      'Transfers are allowed only between accounts in the same currency and do not count as income or expense.',
    sameCurrencyError: 'Transfers must be between accounts using the same currency.',
    sameAccountError: 'Please choose a different destination account.',
    requiredAmountError: 'Please enter a valid amount greater than zero.',
    editingTransaction: 'Edit Transaction',
    newEntry: 'New Transaction',
  },
  transactions: {
    title: 'Transactions',
    searchPlaceholder: 'Search description, account, or notes...',
    all: 'All',
    allCurrencies: 'All Currencies',
    allAccounts: 'All Accounts',
    noMatches: 'No transactions match your current filters.',
    summaryNote: 'Transfers adjust account balances without affecting income or expense totals.',
  },
  loans: {
    title: 'Loans',
    subtitle: 'Track money lent and borrowed with automatic remaining balances',
    counterparty: 'Borrower / Lender Name',
    direction: 'Loan Type',
    given: 'Lent (Given)',
    taken: 'Borrowed (Taken)',
    loanAmount: 'Loan Amount',
    paidAmount: 'Paid',
    remaining: 'Remaining',
    dueDate: 'Due Date (Optional)',
    status: 'Status',
    repaymentHistory: 'Repayment History',
    noLoans: 'No loans tracked yet.',
    noRepayments: 'No repayments recorded yet.',
    linkAccount: 'Also record in bank account transactions',
    statuses: {
      active: 'Active',
      partial: 'Partial',
      paid: 'Paid',
      overdue: 'Overdue',
    },
  },
  investments: {
    title: 'Investments',
    subtitle: 'Separate principal repayments from earned profit records',
    name: 'Investment Name',
    organization: 'Person / Organization',
    category: 'Category',
    principal: 'Principal',
    returned: 'Principal Returned',
    receivable: 'Receivable',
    profit: 'Profit Earned',
    history: 'Investment History',
    principalNote: 'Principal returns reduce receivable balance and are never counted as profit.',
    noInvestments: 'No investments recorded yet.',
    noEntries: 'No principal returns or profit entries yet.',
    principalReturnLabel: 'Principal Return',
    profitLabel: 'Profit / Income',
  },
  reports: {
    title: 'Reports & Analytics',
    subtitle: 'Separate SAR and BDT financial summaries with category breakdowns',
    daily: 'Daily',
    monthly: 'Monthly',
    yearly: 'Yearly',
    incomeVsExpense: 'Income vs Expense',
    categoryExpenses: 'Category Expenses',
    accountBalances: 'Account Balances',
    savingsTrend: 'Savings Trend',
    sarSummary: 'SAR Summary',
    bdtSummary: 'BDT Summary',
    noChartData: 'No transactions for the selected filter period.',
  },
  settings: {
    title: 'Settings',
    subtitle: 'Manage language, appearance, accounts, categories, and backups',
    language: 'Language',
    theme: 'Appearance',
    light: 'Light',
    dark: 'Dark',
    currencyDisplay: 'Currency Display',
    currencyCode: 'Code (SAR / BDT)',
    currencySymbol: 'Symbol (﷼ / ৳)',
    defaultCurrency: 'Default Form Currency',
    accountsTitle: 'Bank Accounts & Wallets',
    categoriesTitle: 'Income & Expense Categories',
    incomeCategories: 'Income Categories',
    expenseCategories: 'Expense Categories',
    backupTitle: 'Backup & Restore',
    backupDesc: 'Save all accounts, transactions, loans, and investments to a JSON file or restore anytime.',
    dangerTitle: 'Reset Application Data',
    dangerDesc: 'Restore demo sample data or clear all transactions to start fresh.',
    syncReadyNote: 'All records stay saved in your device browser storage across restarts.',
  },
  messages: {
    txSaved: 'Transaction saved and balances updated.',
    txUpdated: 'Transaction updated and balances recalculated.',
    txDeleted: 'Transaction deleted and balances recalculated.',
    accountSaved: 'Account saved successfully.',
    accountDeleted: 'Account removed.',
    accountHasTx: 'Cannot delete an account that still has transactions.',
    categorySaved: 'Category saved.',
    categoryDeleted: 'Category removed.',
    loanSaved: 'Loan added.',
    repaymentSaved: 'Repayment recorded.',
    loanDeleted: 'Loan deleted.',
    investmentSaved: 'Investment added.',
    entrySaved: 'Investment record saved.',
    investmentDeleted: 'Investment deleted.',
    backupExported: 'JSON backup downloaded.',
    backupRestored: 'Backup restored successfully.',
    dataResetSample: 'Sample data restored.',
    dataCleared: 'All transactions cleared. Balances reset to zero.',
    formReset: 'Form cleared.',
  },
};

const bn: Translations = {
  appName: 'রুহুল ফাইন্যান্স',
  nav: {
    home: 'হোম',
    add: 'লেনদেন যোগ',
    addShort: 'যোগ',
    transactions: 'লেনদেন',
    transactionsShort: 'তালিকা',
    loans: 'ঋণ',
    investments: 'বিনিয়োগ',
    investmentsShort: 'বিনিয়োগ',
    reports: 'রিপোর্ট',
    settings: 'সেটিংস',
  },
  dashboard: {
    greeting: 'আর্থিক সারসংক্ষেপ',
    subtitle: 'SAR ও BDT ব্যালেন্স আলাদাভাবে স্বয়ংক্রিয় হিসাব হয়',
    totalBalance: 'মোট ব্যালেন্স',
    totalIncome: 'আয়',
    totalExpenses: 'ব্যয়',
    totalSavings: 'সঞ্চয়',
    quickActions: 'দ্রুত কাজ',
    bankAccounts: 'একাউন্ট ও ওয়ালেট',
    manageAccounts: 'একাউন্ট পরিচালনা',
    recentTransactions: 'সাম্প্রতিক লেনদেন',
    viewAll: 'সব দেখুন',
    monthlyOverview: 'এই মাস',
    independentNotice: 'SAR এবং BDT কখনোই একসাথে যোগ বা স্বয়ংক্রিয় রূপান্তর করা হয় না।',
    noTransactions: 'এখনো কোনো লেনদেন যোগ করা হয়নি।',
    logFirst: 'প্রথম লেনদেন যোগ করুন',
  },
  actions: {
    income: 'আয়',
    expense: 'ব্যয়',
    transfer: 'ট্রান্সফার',
    loan: 'ঋণ',
    investment: 'বিনিয়োগ',
    save: 'সংরক্ষণ',
    update: 'আপডেট',
    reset: 'রিসেট',
    cancel: 'বাতিল',
    edit: 'সম্পাদনা',
    delete: 'মুছুন',
    confirm: 'নিশ্চিত করুন',
    addAccount: 'একাউন্ট যোগ',
    addCategory: 'ক্যাটাগরি যোগ',
    addLoan: 'ঋণ যোগ',
    addInvestment: 'বিনিয়োগ যোগ',
    addRepayment: 'পরিশোধ যোগ',
    addReturn: 'মূলধন ফেরত',
    addProfit: 'মুনাফা যোগ',
    exportJson: 'JSON ব্যাকআপ ডাউনলোড',
    importJson: 'JSON ব্যাকআপ রিস্টোর',
    exportCsv: 'CSV ডাউনলোড',
    resetData: 'ডাটা রিসেট',
    loadSample: 'নমুনা ডাটা রিস্টোর',
    clearAll: 'নতুন করে শুরু (শূন্য ব্যালেন্স)',
  },
  form: {
    date: 'তারিখ',
    currency: 'মুদ্রা',
    account: 'একাউন্ট',
    fromAccount: 'উৎস একাউন্ট',
    toAccount: 'গন্তব্য একাউন্ট',
    category: 'ক্যাটাগরি',
    amount: 'পরিমাণ',
    description: 'বিবরণ',
    notes: 'নোট (ঐচ্ছিক)',
    openingBalance: 'প্রারম্ভিক ব্যালেন্স',
    accountName: 'একাউন্টের নাম',
    accountType: 'ধরন',
    bank: 'ব্যাংক',
    wallet: 'ওয়ালেট',
    cash: 'নগদ',
    remittanceHint:
      'রেমিট্যান্স আলাদাভাবে এন্ট্রি করুন। সৌদি একাউন্ট থেকে SAR ব্যয় এবং বাংলাদেশি একাউন্টে BDT আয় হিসেবে আলাদা লিখুন।',
    transferRuleHint:
      'শুধুমাত্র একই মুদ্রার একাউন্টের মধ্যে ট্রান্সফার করা যাবে। এটি আয় বা ব্যয় হিসেবে গণ্য হয় না।',
    sameCurrencyError: 'শুধুমাত্র একই মুদ্রার একাউন্টে ট্রান্সফার সম্ভব।',
    sameAccountError: 'ভিন্ন একটি গন্তব্য একাউন্ট নির্বাচন করুন।',
    requiredAmountError: 'শূন্যের চেয়ে বড় সঠিক পরিমাণ লিখুন।',
    editingTransaction: 'লেনদেন সম্পাদনা',
    newEntry: 'নতুন লেনদেন',
  },
  transactions: {
    title: 'সকল লেনদেন',
    searchPlaceholder: 'বিবরণ, একাউন্ট বা নোট খুঁজুন...',
    all: 'সব',
    allCurrencies: 'সব মুদ্রা',
    allAccounts: 'সব একাউন্ট',
    noMatches: 'এই ফিল্টারে কোনো লেনদেন পাওয়া যায়নি।',
    summaryNote: 'ট্রান্সফার একাউন্ট ব্যালেন্স পরিবর্তন করে কিন্তু আয় বা ব্যয় হিসাবে গণ্য হয় না।',
  },
  loans: {
    title: 'ঋণ ব্যবস্থাপনা',
    subtitle: 'প্রদত্ত ও গৃহীত ঋণ এবং বকেয়া ব্যালেন্সের স্বয়ংক্রিয় হিসাব',
    counterparty: 'ব্যক্তির নাম',
    direction: 'ঋণের ধরন',
    given: 'প্রদত্ত (পাওনা)',
    taken: 'গৃহীত (দেনা)',
    loanAmount: 'ঋণের পরিমাণ',
    paidAmount: 'পরিশোধিত',
    remaining: 'বকেয়া',
    dueDate: 'পরিশোধের তারিখ (ঐচ্ছিক)',
    status: 'অবস্থা',
    repaymentHistory: 'পরিশোধের ইতিহাস',
    noLoans: 'এখনো কোনো ঋণ যোগ করা হয়নি।',
    noRepayments: 'এখনো কোনো পরিশোধ নেই।',
    linkAccount: 'ব্যাংক একাউন্ট লেনদেনেও যোগ করুন',
    statuses: {
      active: 'চলমান',
      partial: 'আংশিক',
      paid: 'পরিশোধিত',
      overdue: 'মেয়াদোত্তীর্ণ',
    },
  },
  investments: {
    title: 'বিনিয়োগ ব্যবস্থাপনা',
    subtitle: 'মূলধন ফেরত ও মুনাফা আলাদাভাবে সংরক্ষণ করুন',
    name: 'বিনিয়োগের নাম',
    organization: 'ব্যক্তি / প্রতিষ্ঠান',
    category: 'ক্যাটাগরি',
    principal: 'মূলধন',
    returned: 'ফেরত মূলধন',
    receivable: 'প্রাপ্য মূলধন',
    profit: 'অর্জিত মুনাফা',
    history: 'বিনিয়োগের ইতিহাস',
    principalNote: 'মূলধন ফেরত প্রাপ্য ব্যালেন্স কমায় এবং কখনোই মুনাফা হিসেবে গণ্য হয় না।',
    noInvestments: 'এখনো কোনো বিনিয়োগ নেই।',
    noEntries: 'কোনো মূলধন ফেরত বা মুনাফার তথ্য নেই।',
    principalReturnLabel: 'মূলধন ফেরত',
    profitLabel: 'মুনাফা / আয়',
  },
  reports: {
    title: 'রিপোর্ট ও বিশ্লেষণ',
    subtitle: 'SAR ও BDT আলাদা সারসংক্ষেপ ও ক্যাটাগরি বিশ্লেষণ',
    daily: 'দৈনিক',
    monthly: 'মাসিক',
    yearly: 'বার্ষিক',
    incomeVsExpense: 'আয় বনাম ব্যয়',
    categoryExpenses: 'ক্যাটাগরিভিত্তিক ব্যয়',
    accountBalances: 'একাউন্ট ব্যালেন্স',
    savingsTrend: 'সঞ্চয়ের ধারা',
    sarSummary: 'SAR সারসংক্ষেপ',
    bdtSummary: 'BDT সারসংক্ষেপ',
    noChartData: 'নির্বাচিত সময়ে কোনো লেনদেন নেই।',
  },
  settings: {
    title: 'সেটিংস',
    subtitle: 'ভাষা, থিম, একাউন্ট, ক্যাটাগরি ও ব্যাকআপ পরিচালনা করুন',
    language: 'ভাষা',
    theme: 'থিম',
    light: 'লাইট',
    dark: 'ডার্ক',
    currencyDisplay: 'মুদ্রার প্রদর্শন',
    currencyCode: 'কোড (SAR / BDT)',
    currencySymbol: 'চিহ্ন (﷼ / ৳)',
    defaultCurrency: 'ডিফল্ট মুদ্রা',
    accountsTitle: 'ব্যাংক একাউন্ট ও ওয়ালেট',
    categoriesTitle: 'আয় ও ব্যয়ের ক্যাটাগরি',
    incomeCategories: 'আয়ের ক্যাটাগরি',
    expenseCategories: 'ব্যয়ের ক্যাটাগরি',
    backupTitle: 'ব্যাকআপ ও রিস্টোর',
    backupDesc: 'সব ডাটা JSON ফাইলে সংরক্ষণ করুন বা যেকোনো সময় রিস্টোর করুন।',
    dangerTitle: 'ডাটা রিসেট',
    dangerDesc: 'নমুনা ডাটা ফিরিয়ে আনুন অথবা সব লেনদেন মুছে নতুন করে শুরু করুন।',
    syncReadyNote: 'সব তথ্য আপনার ব্রাউজারে স্থায়ীভাবে সংরক্ষিত থাকে।',
  },
  messages: {
    txSaved: 'লেনদেন সংরক্ষিত হয়েছে ও ব্যালেন্স আপডেট হয়েছে।',
    txUpdated: 'লেনদেন আপডেট হয়েছে ও ব্যালেন্স পুনর্গণনা হয়েছে।',
    txDeleted: 'লেনদেন মুছে ফেলা হয়েছে ও ব্যালেন্স আপডেট হয়েছে।',
    accountSaved: 'একাউন্ট সংরক্ষিত হয়েছে।',
    accountDeleted: 'একাউন্ট মুছে ফেলা হয়েছে।',
    accountHasTx: 'লেনদেন থাকা অবস্থায় একাউন্ট মুছে ফেলা যাবে না।',
    categorySaved: 'ক্যাটাগরি সংরক্ষিত হয়েছে।',
    categoryDeleted: 'ক্যাটাগরি মুছে ফেলা হয়েছে।',
    loanSaved: 'ঋণ যোগ করা হয়েছে।',
    repaymentSaved: 'পরিশোধ সংরক্ষিত হয়েছে।',
    loanDeleted: 'ঋণ মুছে ফেলা হয়েছে।',
    investmentSaved: 'বিনিয়োগ যোগ করা হয়েছে।',
    entrySaved: 'বিনিয়োগের তথ্য সংরক্ষিত হয়েছে।',
    investmentDeleted: 'বিনিয়োগ মুছে ফেলা হয়েছে।',
    backupExported: 'JSON ব্যাকআপ ডাউনলোড হয়েছে।',
    backupRestored: 'ব্যাকআপ সফলভাবে রিস্টোর হয়েছে।',
    dataResetSample: 'নমুনা ডাটা ফিরিয়ে আনা হয়েছে।',
    dataCleared: 'সব লেনদেন মুছে শূন্য ব্যালেন্স করা হয়েছে।',
    formReset: 'ফর্ম পরিষ্কার করা হয়েছে।',
  },
};

export const translations: Record<Language, Translations> = { en, bn };
