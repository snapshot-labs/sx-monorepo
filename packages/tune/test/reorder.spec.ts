import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/iframe.html?id=ui-reorderlist--default&viewMode=story');
  await page.waitForLoadState('networkidle');
});

async function drag(page: Page, from: string, to: string) {
  const [a, b] = await Promise.all([
    page.locator(from).boundingBox(),
    page.locator(to).boundingBox()
  ]);
  await page.mouse.move(a!.x + a!.width / 2, a!.y + a!.height / 2);
  await page.mouse.down();
  await page.mouse.move(a!.x + a!.width / 2, b!.y + b!.height - 2, {
    steps: 12
  });
  await page.mouse.up();
}

test('dragging a handle moves the item', async ({ page }) => {
  await drag(
    page,
    '[aria-label="Move Ethereum"]',
    '[data-slot=reorder-list] span:has-text("Arbitrum")'
  );
  await expect(page.locator('#value')).toHaveText(
    'Value Base,Arbitrum,Ethereum'
  );
});

test('dragging outside the handle does nothing', async ({ page }) => {
  await drag(
    page,
    '[data-slot=reorder-list] span:has-text("Ethereum")',
    '[data-slot=reorder-list] span:has-text("Arbitrum")'
  );
  await expect(page.locator('#value')).toHaveText(
    'Value Ethereum,Base,Arbitrum'
  );
});

test('the keyboard moves an item', async ({ page }) => {
  await page.locator('[aria-label="Move Base"]').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Space');
  await expect(page.locator('#value')).toHaveText(
    'Value Base,Ethereum,Arbitrum'
  );
});

test('Escape puts a picked up item back', async ({ page }) => {
  await page.locator('[aria-label="Move Base"]').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(page.locator('#value')).toHaveText(
    'Value Ethereum,Base,Arbitrum'
  );
});

test('items keyed by objects move too', async ({ page }) => {
  await page.goto('/iframe.html?id=ui-reorderlist--objects&viewMode=story');
  await page.waitForLoadState('networkidle');
  await page.locator('[aria-label="Move Carol"]').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('Home');
  await page.keyboard.press('Space');
  await expect(page.locator('#value')).toHaveText('Value Carol,Alice,Bob');
});

test('dragging from a handle selects no text', async ({ page }) => {
  await page.goto('/iframe.html?id=ui-reorderlist--div-handle&viewMode=story');
  await page.waitForLoadState('networkidle');
  // Up, past the top item's middle
  const [handle, top] = await Promise.all([
    page.locator('[data-slot=reorder-list] .handle').nth(2).boundingBox(),
    page.locator('[data-slot=reorder-list-item]').first().boundingBox()
  ]);
  await page.mouse.move(handle!.x + 4, handle!.y + 8);
  await page.mouse.down();
  await page.mouse.move(handle!.x + 4, top!.y + top!.height / 4, {
    steps: 12
  });
  await page.mouse.up();
  await expect(page.locator('#value')).toHaveText(
    'Value Timelock,Treasury,Cold wallet'
  );
  expect(await page.evaluate(() => getSelection()?.toString())).toBe('');
});

// A touch on the first item: [dy, ms] moves, with no move for a pause
async function touch(page: Page, moves: [number, number][]) {
  await page.goto('/iframe.html?id=ui-reorderlist--touch-delay&viewMode=story');
  await page.waitForLoadState('networkidle');
  const box = (await page
    .locator('[data-slot=reorder-list-item]')
    .first()
    .boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const x = box.x + box.width / 2;
  let y = box.y + box.height / 2;
  const at = () => [{ x, y }];
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: at()
  });
  for (const [dy, ms] of moves) {
    const steps = Math.max(1, Math.round(ms / 16));
    for (let i = 0; i < steps; i++) {
      if (dy) {
        y += dy / steps;
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: at()
        });
      }
      await page.waitForTimeout(ms / steps);
    }
  }
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: []
  });
}

test.describe('touch', () => {
  test.use({ hasTouch: true });

  test('a touch that holds still drags', async ({ page }) => {
    // Past the middle of the last item
    await touch(page, [
      [0, 200],
      [115, 300]
    ]);
    await expect(page.locator('#value')).toHaveText(
      'Value Balancer,Curve,Aave'
    );
  });

  test('a touch that moves while it holds is a swipe', async ({ page }) => {
    await touch(page, [
      [10, 60],
      [0, 200],
      [115, 300]
    ]);
    await expect(page.locator('#value')).toHaveText(
      'Value Aave,Balancer,Curve'
    );
  });
});

const transforms = (page: Page) =>
  page
    .locator('[data-slot=reorder-list-item]')
    .evaluateAll(items => items.map(item => getComputedStyle(item).transform));

test('items slide while one moves, not once it lands', async ({ page }) => {
  await page.locator('[aria-label="Move Ethereum"]').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  expect((await transforms(page)).some(t => t !== 'none')).toBe(true);
  await page.waitForTimeout(300);
  await page.keyboard.press('Space');
  await expect(page.locator('#value')).toHaveText(
    'Value Base,Ethereum,Arbitrum'
  );
  expect(await transforms(page)).toEqual(['none', 'none', 'none']);
});
