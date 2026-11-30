import { expect, test } from '@playwright/test';

// Without the app's link component (like in Storybook), Learn more is a real link
test('Learn more links with an href', async ({ page }) => {
  await page.goto(
    '/iframe.html?id=ui-message--info-with-learn-more&viewMode=story'
  );
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('link', { name: 'Learn more' })).toHaveAttribute(
    'href',
    'https://docs.snapshot.box'
  );
});
