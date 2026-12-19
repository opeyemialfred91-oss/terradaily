export interface AppCostCurrency {
  code: string;
  symbol: string;
  defaultPerGb: number;
  defaultHourlyValue: number;
  label: string;
}

export const APP_COST_CURRENCIES: AppCostCurrency[] = [
  { code: 'USD', symbol: '$', defaultPerGb: 5, defaultHourlyValue: 15, label: 'USD ($)' },
  { code: 'NGN', symbol: '₦', defaultPerGb: 1000, defaultHourlyValue: 2500, label: 'NGN (₦)' },
  { code: 'GBP', symbol: '£', defaultPerGb: 4, defaultHourlyValue: 14, label: 'GBP (£)' },
  { code: 'EUR', symbol: '€', defaultPerGb: 4.5, defaultHourlyValue: 15, label: 'EUR (€)' },
  { code: 'INR', symbol: '₹', defaultPerGb: 25, defaultHourlyValue: 350, label: 'INR (₹)' },
  { code: 'KES', symbol: 'KSh', defaultPerGb: 150, defaultHourlyValue: 500, label: 'KES (KSh)' },
  { code: 'GHS', symbol: 'GH₵', defaultPerGb: 25, defaultHourlyValue: 60, label: 'GHS (GH₵)' },
  { code: 'ZAR', symbol: 'R', defaultPerGb: 45, defaultHourlyValue: 150, label: 'ZAR (R)' },
];

export interface AppCostPreferences {
  currencyCode: string;
  dataPricePerGb: number;
  hourlyTimeValue: number;
  includeTimeValueInTotal: boolean;
}

const APP_COST_PREFS_KEY = 'terra_app_cost_prefs_v1';

export const DEFAULT_APP_COST_PREFS: AppCostPreferences = {
  currencyCode: 'USD',
  dataPricePerGb: 5,
  hourlyTimeValue: 15,
  includeTimeValueInTotal: true,
};

export function loadAppCostPreferences(): AppCostPreferences {
  try {
    const raw = localStorage.getItem(APP_COST_PREFS_KEY);
    if (!raw) return DEFAULT_APP_COST_PREFS;
    const parsed = JSON.parse(raw) as Partial<AppCostPreferences>;
    const cur =
      APP_COST_CURRENCIES.find((c) => c.code === parsed.currencyCode) ??
      APP_COST_CURRENCIES[0];
    return {
      currencyCode: cur.code,
      dataPricePerGb:
        typeof parsed.dataPricePerGb === 'number' && parsed.dataPricePerGb >= 0
          ? parsed.dataPricePerGb
          : cur.defaultPerGb,
      hourlyTimeValue:
        typeof parsed.hourlyTimeValue === 'number' && parsed.hourlyTimeValue >= 0
          ? parsed.hourlyTimeValue
          : cur.defaultHourlyValue,
      includeTimeValueInTotal:
        typeof parsed.includeTimeValueInTotal === 'boolean'
          ? parsed.includeTimeValueInTotal
          : true,
    };
  } catch {
    return DEFAULT_APP_COST_PREFS;
  }
}

export function saveAppCostPreferences(prefs: AppCostPreferences): void {
  try {
    localStorage.setItem(APP_COST_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

export function getCurrencyMeta(code: string): AppCostCurrency {
  return (
    APP_COST_CURRENCIES.find((c) => c.code === code) ?? APP_COST_CURRENCIES[0]
  );
}

export function formatMoney(amount: number, currencyCode: string): string {
  const { symbol } = getCurrencyMeta(currencyCode);
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  if (safe >= 100) {
    return `${symbol}${Math.round(safe).toLocaleString()}`;
  }
  if (safe >= 10) {
    return `${symbol}${safe.toFixed(1)}`;
  }
  return `${symbol}${safe.toFixed(2)}`;
}

export function computeDataCostMoney(
  mobileMb: number,
  dataPricePerGb: number
): number {
  if (mobileMb <= 0 || dataPricePerGb <= 0) return 0;
  return (mobileMb / 1024) * dataPricePerGb;
}

export function computeTimeValueMoney(
  screenMinutes: number,
  hourlyTimeValue: number
): number {
  if (screenMinutes <= 0 || hourlyTimeValue <= 0) return 0;
  return (screenMinutes / 60) * hourlyTimeValue;
}
