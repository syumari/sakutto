import { expect, test } from '@playwright/test';
import { loadExtension } from './extension';
import { commandPage, FIXTURE_ORIGIN, resetExtensionStorage, waitTranslated } from './page';

const baseUrl = 'https://api.frankfurter.dev/v2/rates';
const prices = 'Pricing is €35 / £29.99 / $63.99 CAD / $44.99 USD.';

test('page currency settings control conversions and per-price tooltips', async () => {
  const extension = await loadExtension('en-US');
  try {
    await resetExtensionStorage(extension.worker, { targetLanguage: 'ja' });
    // The fixture build grants the provider origin so this test can stub only the response.
    await extension.worker.evaluate((baseUrl) => {
      const originalFetch = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (!url.startsWith(baseUrl)) return originalFetch(input, init);
        const query = new URL(url).searchParams;
        if (query.get('base') !== 'JPY' || query.size !== 2 || init?.credentials !== 'omit') {
          throw new Error('Unexpected exchange rate request');
        }
        const date = new Date().toISOString().slice(0, 10);
        return Response.json(
          Object.entries({ EUR: 180, GBP: 210, CAD: 110, USD: 161 }).map(([quote, value]) => ({
            date,
            base: 'JPY',
            quote,
            rate: 1 / value,
          })),
        );
      };
    }, baseUrl);

    const options = await extension.context.newPage();
    await options.goto('chrome-extension://' + extension.extensionId + '/options.html');
    const mode = options.getByRole('combobox', { name: 'Convert prices to Japanese yen' });
    await expect(mode).toHaveValue('off');

    const page = await extension.context.newPage();
    const fixture = FIXTURE_ORIGIN + '/currency.html';
    await page.route(fixture, (route) =>
      route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><html lang="en"><main><p id="lead"></p></main></html>',
      }),
    );
    await page.goto(fixture);
    const lead = page.locator('#lead');
    await lead.evaluate((element, text) => {
      element.textContent = text;
    }, prices);
    await commandPage(extension.worker, page, 'toggle');
    await waitTranslated(page);
    const converted = lead.locator('[data-sakutto-currency]');
    await expect(converted).toHaveCount(0);

    await mode.selectOption('replace');
    await expect(converted).toHaveCount(4);
    await expect(converted.nth(3)).toHaveText('About ¥7,243');
    await expect(converted.nth(3)).toHaveAttribute(
      'title',
      /\$44\.99 USD.*1 USD = 161 JPY.*\d{4}-\d{2}-\d{2}/u,
    );

    await mode.selectOption('append');
    await expect(converted.nth(2)).toHaveText('$63.99 CAD (About ¥7,039)');

    await mode.selectOption('off');
    await expect(converted).toHaveCount(0);
    await expect(lead).toContainText(prices);
    await commandPage(extension.worker, page, 'restore');
    await expect(lead).toHaveText(prices);
  } finally {
    await extension.close();
  }
});
