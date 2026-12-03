import {
  CURRENCIES,
  isCurrency,
  isCurrentRate,
  type Currency,
  type CurrencyMode,
  type ExchangeRates,
} from '@/shared/currency';
import { t } from '@/shared/i18n';

interface Amount {
  start: number;
  original: string;
  value: number;
  currency: Currency | undefined;
}

const codes = CURRENCIES.join('|');
const names: Record<string, Currency> = {
  米ドル: 'USD',
  米国ドル: 'USD',
  カナダドル: 'CAD',
  豪ドル: 'AUD',
  ユーロ: 'EUR',
  英ポンド: 'GBP',
  ポンド: 'GBP',
  US$: 'USD',
  C$: 'CAD',
  CA$: 'CAD',
  A$: 'AUD',
  AU$: 'AUD',
  NZ$: 'NZD',
  HK$: 'HKD',
  S$: 'SGD',
  NT$: 'TWD',
  '€': 'EUR',
  '£': 'GBP',
  '₩': 'KRW',
  '₹': 'INR',
};
const amountPattern = new RegExp(
  '(?<![A-Za-z0-9_.,+\\-$])' +
    '(?<prefix>US\\$|CA?\\$|AU?\\$|NZ\\$|HK\\$|S\\$|NT\\$|[€£₩₹$]|(?:' +
    codes +
    ')(?![A-Za-z_]))?' +
    '[\\t \\u00a0\\u202f]*(?<value>-?\\d+(?:[.,\\u00a0\\u202f]\\d+)*)' +
    '(?:[\\t \\u00a0\\u202f]*(?<suffix>(?:' +
    codes +
    ')(?![A-Za-z_])|米国ドル|米ドル|カナダドル|豪ドル|ユーロ|英ポンド|ポンド|[€£₩₹]|ドル))?' +
    '(?![A-Za-z0-9_]|[.,]\\d)',
  'gu',
);
const yen = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 0 });
const rateFormat = new Intl.NumberFormat('ja-JP', { maximumSignificantDigits: 8 });

function currencyOf(marker: string | undefined): Currency | undefined {
  if (!marker) return undefined;
  return isCurrency(marker) ? marker : names[marker];
}

function numericValue(text: string): number {
  const grouped = text.replace(/[\u00a0\u202f]/g, '');
  if (grouped.includes(',')) {
    if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(grouped)) return Number(grouped.replaceAll(',', ''));
    if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(grouped)) {
      return Number(grouped.replaceAll('.', '').replace(',', '.'));
    }
    if (/^-?\d+,\d{1,2}$/.test(grouped)) return Number(grouped.replace(',', '.'));
    return NaN;
  }
  return Number(grouped);
}

function amounts(text: string, allowAmbiguous: boolean): Amount[] {
  // Fold only one-code-unit characters so match offsets still address the original DOM text.
  const normalized = text.replace(/[＄０-９，．]/g, (character) => character.normalize('NFKC'));
  const found: Amount[] = [];
  for (const match of normalized.matchAll(amountPattern)) {
    const { prefix, suffix, value } = match.groups ?? {};
    if (!value || (!prefix && !suffix)) continue;
    const prefixCurrency = currencyOf(prefix);
    const suffixCurrency = currencyOf(suffix);
    if (prefixCurrency && suffixCurrency && prefixCurrency !== suffixCurrency) continue;
    const currency = suffixCurrency ?? prefixCurrency;
    if (!currency && !allowAmbiguous) continue;
    const numeric = numericValue(value);
    if (!Number.isFinite(numeric)) continue;
    const start = match.index + (match[0].length - match[0].trimStart().length);
    found.push({
      start,
      original: text.slice(start, match.index + match[0].length),
      value: numeric,
      currency,
    });
  }
  return found;
}

export function sourceAmounts(text: string): Amount[] {
  return amounts(text, false);
}

export function paintCurrency(
  nodes: readonly Text[],
  original: readonly Amount[],
  mode: Exclude<CurrencyMode, 'off'>,
  rates: ExchangeRates,
  created: ChildNode[],
): void {
  for (const node of nodes) {
    const text = node.data;
    const fragments: ChildNode[] = [];
    let cursor = 0;
    for (const amount of amounts(text, true)) {
      const candidates = original.filter(
        (source) =>
          source.value === amount.value &&
          (!amount.currency || source.currency === amount.currency),
      );
      const source = candidates[0];
      if (
        !source?.currency ||
        candidates.some((candidate) => candidate.original !== source.original)
      )
        continue;
      const rate = rates[source.currency];
      if (!rate || !isCurrentRate(rate.date)) continue;
      const estimate = t('currencyEstimate', yen.format(source.value * rate.yenPerUnit));
      const doc = node.ownerDocument;
      const span = doc.createElement('span');
      span.setAttribute('data-sakutto-currency', '');
      span.title = t('currencyRateDetails', [
        source.original,
        source.currency,
        rateFormat.format(rate.yenPerUnit),
        rate.date,
      ]);
      span.textContent =
        mode === 'replace' ? estimate : t('currencyAppendAmount', [source.original, estimate]);
      const before = text.slice(cursor, amount.start);
      if (fragments.length === 0) node.data = before;
      else if (before) fragments.push(doc.createTextNode(before));
      fragments.push(span);
      cursor = amount.start + amount.original.length;
    }
    if (fragments.length === 0) continue;
    if (cursor < text.length) fragments.push(node.ownerDocument.createTextNode(text.slice(cursor)));
    node.after(...fragments);
    created.push(...fragments);
  }
}
