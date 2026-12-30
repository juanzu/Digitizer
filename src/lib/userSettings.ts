export interface UserSettings {
  user_id: string;
  monthly_budget: number;
  currency: string;
  alert_threshold: number;
  created_at: string | null;
  updated_at: string | null;
}

export const SETTINGS_SELECT =
  'user_id, monthly_budget, currency, alert_threshold, created_at, updated_at';

export const BUDGET_CURRENCY_OPTIONS = ['COP', 'USD', 'EUR', 'GBP'] as const;
export type BudgetCurrency = (typeof BUDGET_CURRENCY_OPTIONS)[number];

export const CURRENCY_SYMBOL: Record<BudgetCurrency, string> = {
  COP: '$',
  USD: 'US$',
  EUR: '€',
  GBP: '£',
};

export const DEFAULT_MONTHLY_BUDGET = 0;
export const DEFAULT_ALERT_THRESHOLD = 100;
export const MAX_MONTHLY_BUDGET = 999999999999.99;

export function isBudgetCurrency(value: unknown): value is BudgetCurrency {
  return typeof value === 'string' && (BUDGET_CURRENCY_OPTIONS as readonly string[]).includes(value);
}

export function currencySymbol(currency: string | null | undefined): string {
  if (currency && isBudgetCurrency(currency)) return CURRENCY_SYMBOL[currency];
  // Compatibilidad con símbolos heredados almacenados en gastos.
  if (currency === '$' || currency === 'US$' || currency === '€' || currency === '£') return currency;
  return '$';
}

/** Normaliza moneda (código o símbolo heredado) al código cerrado usado por el presupuesto. */
export function normalizeBudgetCurrencyCode(currency: string | null | undefined): BudgetCurrency | null {
  if (isBudgetCurrency(currency)) return currency;
  if (currency === '$') return 'COP';
  if (currency === 'US$') return 'USD';
  if (currency === '€') return 'EUR';
  if (currency === '£') return 'GBP';
  return null;
}

export function defaultUserSettings(userId: string): UserSettings {
  return {
    user_id: userId,
    monthly_budget: DEFAULT_MONTHLY_BUDGET,
    currency: 'COP',
    alert_threshold: DEFAULT_ALERT_THRESHOLD,
    created_at: null,
    updated_at: null,
  };
}