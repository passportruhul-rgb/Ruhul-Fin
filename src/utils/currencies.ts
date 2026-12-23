import { Account, Currency, Investment, Loan, Transaction } from '../types/finance';

export type CurrencyRegion = 'home' | 'gulf' | 'mena' | 'europe' | 'asia' | 'americas_africa';

export interface CurrencyInfo {
  code: Currency;
  nameEn: string;
  nameBn: string;
  symbol: string;
  region: CurrencyRegion;
  symbolPosition: 'prefix' | 'suffix';
  maxDecimals: number;
}

export const REGION_LABELS: Record<CurrencyRegion, { en: string; bn: string }> = {
  home: { en: 'Bangladesh', bn: 'বাংলাদেশ' },
  gulf: { en: 'Gulf Countries (GCC)', bn: 'গাল্ফ দেশসমূহ (GCC)' },
  mena: { en: 'Middle East & North Africa', bn: 'মধ্যপ্রাচ্য ও উত্তর আফ্রিকা' },
  europe: { en: 'Europe (Italy, EU, UK)', bn: 'ইউরোপ (ইতালি, ইউরোপ, যুক্তরাজ্য)' },
  asia: { en: 'Asia & Pacific', bn: 'এশিয়া ও প্যাসিফিক' },
  americas_africa: { en: 'Americas & Africa', bn: 'আমেরিকা ও আফ্রিকা' },
};

export const CURRENCY_CATALOG: CurrencyInfo[] = [
  // Home
  { code: 'BDT', nameEn: 'Bangladeshi Taka', nameBn: 'বাংলাদেশি টাকা', symbol: '৳', region: 'home', symbolPosition: 'prefix', maxDecimals: 2 },

  // Gulf Countries (GCC)
  { code: 'SAR', nameEn: 'Saudi Riyal', nameBn: 'সৌদি রিয়াল', symbol: '﷼', region: 'gulf', symbolPosition: 'suffix', maxDecimals: 2 },
  { code: 'AED', nameEn: 'UAE Dirham', nameBn: 'আমিরাত দিরহাম (দুবাই)', symbol: 'د.إ', region: 'gulf', symbolPosition: 'suffix', maxDecimals: 2 },
  { code: 'QAR', nameEn: 'Qatari Riyal', nameBn: 'কাতারি রিয়াল', symbol: 'ر.ق', region: 'gulf', symbolPosition: 'suffix', maxDecimals: 2 },
  { code: 'KWD', nameEn: 'Kuwaiti Dinar', nameBn: 'কুয়েতি দিনার', symbol: 'د.ك', region: 'gulf', symbolPosition: 'suffix', maxDecimals: 3 },
  { code: 'BHD', nameEn: 'Bahraini Dinar', nameBn: 'বাহরাইনি দিনার', symbol: 'د.ب', region: 'gulf', symbolPosition: 'suffix', maxDecimals: 3 },
  { code: 'OMR', nameEn: 'Omani Rial', nameBn: 'ওমানি রিয়াল', symbol: 'ر.ع', region: 'gulf', symbolPosition: 'suffix', maxDecimals: 3 },

  // Middle East & North Africa
  { code: 'IQD', nameEn: 'Iraqi Dinar', nameBn: 'ইরাকি দিনার', symbol: 'د.ع', region: 'mena', symbolPosition: 'suffix', maxDecimals: 2 },
  { code: 'JOD', nameEn: 'Jordanian Dinar', nameBn: 'জর্ডান দিনার', symbol: 'د.ا', region: 'mena', symbolPosition: 'suffix', maxDecimals: 3 },
  { code: 'LBP', nameEn: 'Lebanese Pound', nameBn: 'লেবানিজ পাউন্ড', symbol: 'ل.ل', region: 'mena', symbolPosition: 'suffix', maxDecimals: 2 },
  { code: 'LYD', nameEn: 'Libyan Dinar', nameBn: 'লিবিয়ান দিনার', symbol: 'ل.د', region: 'mena', symbolPosition: 'suffix', maxDecimals: 3 },
  { code: 'TRY', nameEn: 'Turkish Lira', nameBn: 'তুর্কি লিরা', symbol: '₺', region: 'mena', symbolPosition: 'prefix', maxDecimals: 2 },
  { code: 'EGP', nameEn: 'Egyptian Pound', nameBn: 'মিশরীয় পাউন্ড', symbol: 'E£', region: 'mena', symbolPosition: 'prefix', maxDecimals: 2 },

  // Europe
  { code: 'EUR', nameEn: 'Euro (Italy, EU)', nameBn: 'ইউরো (ইতালি, ইউরোপ)', symbol: '€', region: 'europe', symbolPosition: 'prefix', maxDecimals: 2 },
  { code: 'GBP', nameEn: 'British Pound (UK)', nameBn: 'ব্রিটিশ পাউন্ড (যুক্তরাজ্য)', symbol: '£', region: 'europe', symbolPosition: 'prefix', maxDecimals: 2 },
  { code: 'CHF', nameEn: 'Swiss Franc', nameBn: 'সুইস ফ্রাঁ', symbol: 'CHF', region: 'europe', symbolPosition: 'suffix', maxDecimals: 2 },
  { code: 'RON', nameEn: 'Romanian Leu', nameBn: 'রোমানিয়ান লিউ', symbol: 'lei', region: 'europe', symbolPosition: 'suffix', maxDecimals: 2 },
  { code: 'PLN', nameEn: 'Polish Zloty', nameBn: 'পোলিশ জ্লটি', symbol: 'zł', region: 'europe', symbolPosition: 'suffix', maxDecimals: 2 },
  { code: 'SEK', nameEn: 'Swedish Krona', nameBn: 'সুইডিশ ক্রোনা', symbol: 'kr', region: 'europe', symbolPosition: 'suffix', maxDecimals: 2 },
  { code: 'NOK', nameEn: 'Norwegian Krone', nameBn: 'নরওয়েজিয়ান ক্রোন', symbol: 'kr', region: 'europe', symbolPosition: 'suffix', maxDecimals: 2 },
  { code: 'DKK', nameEn: 'Danish Krone', nameBn: 'ড্যানিশ ক্রোন', symbol: 'kr', region: 'europe', symbolPosition: 'suffix', maxDecimals: 2 },
  { code: 'CZK', nameEn: 'Czech Koruna', nameBn: 'চেক কোরুনা', symbol: 'Kč', region: 'europe', symbolPosition: 'suffix', maxDecimals: 2 },
  { code: 'HUF', nameEn: 'Hungarian Forint', nameBn: 'হাঙ্গেরিয়ান ফোরিন্ট', symbol: 'Ft', region: 'europe', symbolPosition: 'suffix', maxDecimals: 2 },

  // Asia & Pacific
  { code: 'SGD', nameEn: 'Singapore Dollar', nameBn: 'সিঙ্গাপুর ডলার', symbol: 'S$', region: 'asia', symbolPosition: 'prefix', maxDecimals: 2 },
  { code: 'MYR', nameEn: 'Malaysian Ringgit', nameBn: 'মালয়েশিয়ান রিঙ্গিত', symbol: 'RM', region: 'asia', symbolPosition: 'prefix', maxDecimals: 2 },
  { code: 'BND', nameEn: 'Brunei Dollar', nameBn: 'ব্রুনাই ডলার', symbol: 'B$', region: 'asia', symbolPosition: 'prefix', maxDecimals: 2 },
  { code: 'KRW', nameEn: 'South Korean Won', nameBn: 'দক্ষিণ কোরিয়ান ওন', symbol: '₩', region: 'asia', symbolPosition: 'prefix', maxDecimals: 0 },
  { code: 'JPY', nameEn: 'Japanese Yen', nameBn: 'জাপানি ইয়েন', symbol: '¥', region: 'asia', symbolPosition: 'prefix', maxDecimals: 0 },
  { code: 'MVR', nameEn: 'Maldivian Rufiyaa', nameBn: 'মালদ্বীপ রুফিয়া', symbol: 'Rf', region: 'asia', symbolPosition: 'suffix', maxDecimals: 2 },
  { code: 'INR', nameEn: 'Indian Rupee', nameBn: 'ভারতীয় রুপি', symbol: '₹', region: 'asia', symbolPosition: 'prefix', maxDecimals: 2 },
  { code: 'CNY', nameEn: 'Chinese Yuan', nameBn: 'চাইনিজ ইউয়ান', symbol: '¥', region: 'asia', symbolPosition: 'prefix', maxDecimals: 2 },
  { code: 'THB', nameEn: 'Thai Baht', nameBn: 'থাই বাথ', symbol: '฿', region: 'asia', symbolPosition: 'prefix', maxDecimals: 2 },
  { code: 'HKD', nameEn: 'Hong Kong Dollar', nameBn: 'হংকং ডলার', symbol: 'HK$', region: 'asia', symbolPosition: 'prefix', maxDecimals: 2 },
  { code: 'AUD', nameEn: 'Australian Dollar', nameBn: 'অস্ট্রেলিয়ান ডলার', symbol: 'A$', region: 'asia', symbolPosition: 'prefix', maxDecimals: 2 },
  { code: 'NZD', nameEn: 'New Zealand Dollar', nameBn: 'নিউজিল্যান্ড ডলার', symbol: 'NZ$', region: 'asia', symbolPosition: 'prefix', maxDecimals: 2 },
  { code: 'PHP', nameEn: 'Philippine Peso', nameBn: 'ফিলিপাইন পেসো', symbol: '₱', region: 'asia', symbolPosition: 'prefix', maxDecimals: 2 },
  { code: 'IDR', nameEn: 'Indonesian Rupiah', nameBn: 'ইন্দোনেশিয়ান রুপিয়া', symbol: 'Rp', region: 'asia', symbolPosition: 'prefix', maxDecimals: 0 },
  { code: 'PKR', nameEn: 'Pakistani Rupee', nameBn: 'পাকিস্তানি রুপি', symbol: 'Rs', region: 'asia', symbolPosition: 'prefix', maxDecimals: 2 },

  // Americas & Africa
  { code: 'USD', nameEn: 'US Dollar', nameBn: 'মার্কিন ডলার', symbol: '$', region: 'americas_africa', symbolPosition: 'prefix', maxDecimals: 2 },
  { code: 'CAD', nameEn: 'Canadian Dollar', nameBn: 'কানাডিয়ান ডলার', symbol: 'C$', region: 'americas_africa', symbolPosition: 'prefix', maxDecimals: 2 },
  { code: 'ZAR', nameEn: 'South African Rand', nameBn: 'দক্ষিণ আফ্রিকান র‍্যান্ড', symbol: 'R', region: 'americas_africa', symbolPosition: 'prefix', maxDecimals: 2 },
  { code: 'MUR', nameEn: 'Mauritian Rupee', nameBn: 'মরিশাস রুপি', symbol: '₨', region: 'americas_africa', symbolPosition: 'prefix', maxDecimals: 2 },
];

const CURRENCY_MAP = new Map<string, CurrencyInfo>(
  CURRENCY_CATALOG.map((item) => [item.code, item])
);

export const CURRENCY_REGIONS_ORDER: CurrencyRegion[] = [
  'home',
  'gulf',
  'mena',
  'europe',
  'asia',
  'americas_africa',
];

export function isValidCurrencyCode(code: unknown): code is Currency {
  return typeof code === 'string' && /^[A-Z]{3}$/.test(code);
}

export function normalizeCurrency(value: unknown, fallback: Currency = 'SAR'): Currency {
  if (typeof value === 'string') {
    const upper = value.trim().toUpperCase();
    if (/^[A-Z]{3}$/.test(upper)) return upper;
  }
  return fallback;
}

export function getCurrencyInfo(code: Currency): CurrencyInfo {
  const safeCode = typeof code === 'string' && code.trim() ? code.trim().toUpperCase() : 'SAR';
  const found = CURRENCY_MAP.get(safeCode);
  if (found) return found;
  return {
    code: safeCode,
    nameEn: safeCode,
    nameBn: safeCode,
    symbol: safeCode,
    region: 'americas_africa',
    symbolPosition: 'suffix',
    maxDecimals: 2,
  };
}

export function getCurrencyName(code: Currency, language: 'en' | 'bn'): string {
  const info = getCurrencyInfo(code);
  return language === 'bn' ? info.nameBn : info.nameEn;
}

export function getGroupedCurrencies(): Array<{ region: CurrencyRegion; items: CurrencyInfo[] }> {
  return CURRENCY_REGIONS_ORDER.map((region) => ({
    region,
    items: CURRENCY_CATALOG.filter((c) => c.region === region),
  }));
}

/**
 * Returns unique currencies currently used across accounts, transactions, loans,
 * investments, and defaultCurrency — preserving SAR & BDT first when present.
 */
export function getActiveCurrencies(params: {
  accounts?: Account[];
  transactions?: Transaction[];
  loans?: Loan[];
  investments?: Investment[];
  defaultCurrency?: Currency;
  extraCurrencies?: Currency[];
}): Currency[] {
  const set = new Set<Currency>();
  if (params.defaultCurrency && isValidCurrencyCode(params.defaultCurrency)) {
    set.add(params.defaultCurrency);
  }
  for (const acc of params.accounts ?? []) {
    if (isValidCurrencyCode(acc.currency)) set.add(acc.currency);
  }
  for (const tx of params.transactions ?? []) {
    if (isValidCurrencyCode(tx.currency)) set.add(tx.currency);
  }
  for (const loan of params.loans ?? []) {
    if (isValidCurrencyCode(loan.currency)) set.add(loan.currency);
  }
  for (const inv of params.investments ?? []) {
    if (isValidCurrencyCode(inv.currency)) set.add(inv.currency);
  }
  for (const curr of params.extraCurrencies ?? []) {
    if (isValidCurrencyCode(curr)) set.add(curr);
  }
  if (set.size === 0) {
    set.add('SAR');
    set.add('BDT');
  }
  const catalogOrder = new Map(CURRENCY_CATALOG.map((c, idx) => [c.code, idx]));
  const list = Array.from(set);
  return list.sort((a, b) => {
    if (a === 'SAR') return -1;
    if (b === 'SAR') return 1;
    if (a === 'BDT') return -1;
    if (b === 'BDT') return 1;
    return (catalogOrder.get(a) ?? 999) - (catalogOrder.get(b) ?? 999);
  });
}

export function resolveVisibleOverviewCurrencies(
  activeCurrencies: Currency[],
  configured?: Currency[],
  maxCount?: number
): Currency[] {
  const base =
    configured && configured.length > 0
      ? configured.filter((c) => isValidCurrencyCode(c))
      : activeCurrencies;
  const deduped = Array.from(new Set(base));
  const fallback = deduped.length > 0 ? deduped : activeCurrencies;
  if (typeof maxCount === 'number' && maxCount > 0) {
    return fallback.slice(0, maxCount);
  }
  return fallback;
}
