import { expect, test } from './fixtures/base';

type CspWindow = { violations: string[]; xss?: boolean };

// The CSP in index.html: every script the app needs still runs, injected ones don't
test('runs the app without CSP violations and blocks injected handlers', async ({
  page,
  explorePage
}) => {
  await page.addInitScript(() => {
    const violations: string[] = [];
    Object.assign(window, { violations });
    document.addEventListener('securitypolicyviolation', e =>
      violations.push(`${e.violatedDirective} ${e.blockedURI}`)
    );
  });

  await explorePage.goto();
  await expect(explorePage.exploreSpacesList).toBeVisible();
  const getViolations = () =>
    page.evaluate(() => (window as unknown as CspWindow).violations);
  expect(await getViolations()).toEqual([]);

  await page.evaluate(() =>
    document.body.insertAdjacentHTML(
      'beforeend',
      '<img src="x" onerror="window.xss = true">'
    )
  );
  await expect.poll(async () => (await getViolations()).length).toBe(1);
  expect(
    await page.evaluate(() => (window as unknown as CspWindow).xss)
  ).toBeUndefined();
});
