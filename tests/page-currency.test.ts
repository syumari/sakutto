// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseExchangeRates } from '@/background/exchange-rates';
import { paintCurrency, sourceAmounts } from '@/dom/currency';
import { PageSession, type SessionPreferences } from '@/dom/session';
import { flowLabels } from './support/page-flow';

const original = 'Pricing is €35 / £29.99 / $63.99 CAD / $44.99 USD.';
const translated = '価格は35ユーロ / 29.99ポンド / 63.99カナダドル / 44.99米ドル。';
const date = new Date().toISOString().slice(0, 10);
const rates = {
  CAD: { yenPerUnit: 110, date },
  EUR: { yenPerUnit: 180, date },
  GBP: { yenPerUnit: 210, date },
  USD: { yenPerUnit: 161, date },
};

const preferences: SessionPreferences = {
  targetLanguage: 'ja',
  targetExplicit: true,
  form: 'polite',
  display: 'replace',
  currencyMode: 'off',
  auto: 'ask',
  host: 'example.com',
  context: false,
  tier: 'c8',
  pace: 'quality',
};

const selector = '[data-sakutto-currency]';

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.removeAttribute('lang');
});

describe('page currency conversion', () => {
  it('converts mixed prices, refreshes both display modes, and restores the original DOM', async () => {
    const block = document.createElement('p');
    block.textContent = original;
    document.body.append(block);
    document.documentElement.lang = 'en';
    const loadCurrencyRates = vi.fn(async () => rates);
    const session = new PageSession(document, {
      engine: {
        async *translate(segments) {
          for (const { id } of segments) yield { id, final: translated, engine: 'plamo' };
        },
      },
      labels: flowLabels,
      preferences,
      loadCurrencyRates,
      scheduleFrame: (write) => write(),
    });
    try {
      await session.translate();
      await vi.waitFor(() => expect(block.textContent).toBe(translated));
      expect(loadCurrencyRates).not.toHaveBeenCalled();

      session.setPreferences({ ...preferences, currencyMode: 'replace' });
      await vi.waitFor(() => expect(block.querySelectorAll(selector)).toHaveLength(4));
      expect(loadCurrencyRates).toHaveBeenCalledTimes(1);
      const dollars = block.querySelectorAll<HTMLElement>(selector)[3];
      expect(dollars?.textContent).toContain('7,243');
      expect(dollars?.title).toContain('$44.99 USD');
      expect(dollars?.title).toContain('161');
      expect(dollars?.title).toContain(date);

      session.setPreferences({ ...preferences, currencyMode: 'append', display: 'bilingual' });
      await vi.waitFor(() => expect(block.querySelectorAll(selector)).toHaveLength(4));
      expect(block.firstChild?.textContent).toBe(original);
      expect(block.querySelectorAll(selector)[2]?.textContent).toContain('$63.99 CAD');

      session.setPreferences(preferences);
      await vi.waitFor(() => expect(block.textContent).toBe(translated));
      expect(block.querySelectorAll(selector)).toHaveLength(0);
      session.restore();
      expect(block.textContent).toBe(original);
    } finally {
      session.restore();
    }
  });

  it('validates the direction, rate, and publication date of API rows', () => {
    const input = [
      { base: 'JPY', quote: 'USD', rate: 0.00625, date: '2026-12-03' },
      { base: 'JPY', quote: 'USD', rate: 0.006, date: '2026-12-02' },
      { base: 'JPY', quote: 'CAD', rate: 0.01, date: '2026-11-20' },
      { base: 'EUR', quote: 'GBP', rate: 0.8, date: '2026-12-03' },
      { base: 'JPY', quote: 'EUR', rate: 0, date: '2026-12-03' },
    ];
    expect(parseExchangeRates(input, Date.parse('2026-12-03T16:00:00Z'))).toEqual({
      USD: { yenPerUnit: 160, date: '2026-12-03' },
    });
  });

  it('leaves ambiguous, changed, and unpriced amounts alone', () => {
    const text = document.createTextNode('$20 / 45 USD / 40,000 Hz / 15 GBP');
    document.body.append(text);
    const source = sourceAmounts('$20 / 44.99 USD / 40,000 Hz / 15 GBP');
    const created: ChildNode[] = [];
    paintCurrency([text], source, 'replace', { USD: rates.USD }, created);
    expect(document.body.textContent).toBe('$20 / 45 USD / 40,000 Hz / 15 GBP');
    expect(created).toHaveLength(0);
  });
});
