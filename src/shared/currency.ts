export const EXCHANGE_RATE_ORIGIN = 'https://api.frankfurter.dev/*';
export const EXCHANGE_RATE_REQUEST = 'sakutto:exchange-rates';
export const CURRENCIES = [
  'AUD',
  'CAD',
  'CHF',
  'CNY',
  'EUR',
  'GBP',
  'HKD',
  'INR',
  'KRW',
  'NZD',
  'SGD',
  'TWD',
  'USD',
] as const;

export type Currency = (typeof CURRENCIES)[number];
export type CurrencyMode = 'off' | 'replace' | 'append';

export interface ExchangeRate {
  yenPerUnit: number;
  date: string;
}

export type ExchangeRates = Partial<Record<Currency, ExchangeRate>>;

export function normalizeCurrencyMode(value: unknown): CurrencyMode {
  return value === 'replace' || value === 'append' ? value : 'off';
}

export function isCurrency(value: string): value is Currency {
  return (CURRENCIES as readonly string[]).includes(value);
}

export function isCurrentRate(date: string, now = Date.now()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const age = now - Date.parse(date);
  // Allow weekends and bank holidays, including a reference date ahead in another time zone.
  return age >= -86_400_000 && age <= 5 * 86_400_000;
}
