import { browser } from 'wxt/browser';
import {
  CURRENCIES,
  EXCHANGE_RATE_ORIGIN,
  isCurrency,
  isCurrentRate,
  type ExchangeRates,
} from '@/shared/currency';
import { loadSettings } from '@/shared/storage';

const CACHE_KEY = 'currencyRateCache';
const FRESH_MS = 6 * 60 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;
const ENDPOINT = 'https://api.frankfurter.dev/v2/rates?base=JPY&quotes=' + CURRENCIES.join(',');

interface RateCache {
  fetchedAt: number;
  rates: ExchangeRates;
}

let pending: Promise<ExchangeRates> | undefined;
let retryAfter = 0;

export async function getExchangeRates(): Promise<ExchangeRates> {
  if ((await loadSettings()).currencyMode === 'off') return {};
  if (!(await browser.permissions.contains({ origins: [EXCHANGE_RATE_ORIGIN] }))) return {};
  pending ??= loadRates().finally(() => {
    pending = undefined;
  });
  return pending;
}

async function loadRates(): Promise<ExchangeRates> {
  const stored = await browser.storage.local.get(CACHE_KEY);
  const cache = stored[CACHE_KEY] as RateCache | undefined;
  const now = Date.now();
  if (cache && now - cache.fetchedAt < FRESH_MS) return cache.rates;
  if (now < retryAfter) return cache?.rates ?? {};
  try {
    const response = await fetch(ENDPOINT, {
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error('Rate request failed');
    const rates = parseExchangeRates(await response.json(), now);
    if (Object.keys(rates).length === 0) throw new Error('No current rates');
    await browser.storage.local.set({ [CACHE_KEY]: { fetchedAt: now, rates } });
    return rates;
  } catch {
    retryAfter = now + RETRY_MS;
    return cache?.rates ?? {};
  }
}

export function parseExchangeRates(value: unknown, now: number): ExchangeRates {
  const rates: ExchangeRates = {};
  if (!Array.isArray(value)) return rates;
  for (const row of value) {
    if (!row || typeof row !== 'object') continue;
    const { base, quote, rate, date } = row as Record<string, unknown>;
    if (base !== 'JPY' || typeof quote !== 'string' || !isCurrency(quote)) continue;
    if (typeof date !== 'string' || !isCurrentRate(date, now)) continue;
    if (
      typeof rate !== 'number' ||
      rate <= 0 ||
      !Number.isFinite(rate) ||
      !Number.isFinite(1 / rate)
    )
      continue;
    const current = rates[quote];
    if (!current || current.date <= date) rates[quote] = { yenPerUnit: 1 / rate, date };
  }
  return rates;
}
