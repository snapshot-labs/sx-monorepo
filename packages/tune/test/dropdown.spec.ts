import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function openStory(page: Page) {
  await page.goto('/iframe.html?id=ui-dropdown--default&viewMode=story');
  await page.waitForLoadState('networkidle');
  return page.getByRole('button', { name: 'Open menu' });
}

test('dropdown opens and closes with the keyboard', async ({ page }) => {
  const trigger = await openStory(page);
  const item = page.getByText('Item 1');

  await page.keyboard.press('Tab');
  await expect(trigger).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(item).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(item).toBeHidden();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toBeFocused();
});

test('dropdown closes on an outside click', async ({ page }) => {
  const trigger = await openStory(page);
  await trigger.click();
  await expect(page.getByText('Item 1')).toBeVisible();

  await page.mouse.click(10, 400);
  await expect(page.getByText('Item 1')).toBeHidden();
});

test('dropdown items run on click and Enter, not when disabled', async ({
  page
}) => {
  await page.goto('/iframe.html?id=ui-dropdown--with-items&viewMode=story');
  await page.waitForLoadState('networkidle');
  const trigger = page.getByRole('button', { name: 'Actions' });

  await trigger.click();
  await page.getByText('Edit').click();
  await expect(page.getByText('Clicked Edit')).toBeVisible();
  await expect(page.getByText('Delete')).toBeHidden();

  await trigger.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Clicked Delete')).toBeVisible();

  await trigger.click();
  await page.getByText('Archive').click({ force: true });
  await expect(page.getByText('Clicked Delete')).toBeVisible();
});

test('dropdown items work with a link component that emits click', async ({
  page
}) => {
  await page.goto(
    '/iframe.html?id=ui-dropdown--with-link-component&viewMode=story'
  );
  await page.waitForLoadState('networkidle');
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));

  await page.getByRole('button', { name: 'Actions' }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  await expect(page.getByText('Clicked Edit')).toBeVisible();
  await expect(page.getByRole('menuitem')).toHaveCount(0);
  expect(errors).toEqual([]);
});

// Like Float's flip: an end-aligned menu wider than its trigger would cross
// the screen's left edge, so it lines up with the trigger's left edge instead
test('a menu that would cross the screen edge flips its alignment', async ({
  page
}) => {
  await page.goto('/iframe.html?id=ui-selectdropdown--default&viewMode=story');
  await page.waitForLoadState('networkidle');
  const trigger = page.locator('#storybook-root button').first();
  await trigger.click();
  const menu = page.getByRole('menu');
  await expect(menu).toHaveAttribute('data-align', 'start');
  // Polls: the menu scales in from 95%
  const { x } = (await trigger.boundingBox())!;
  await expect
    .poll(async () => Math.round((await menu.boundingBox())!.x))
    .toBe(Math.round(x));
});
