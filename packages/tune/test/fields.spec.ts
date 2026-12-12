import { expect, test } from '@playwright/test';

for (const [id, role, name] of [
  ['ui-inputstring--with-error', 'textbox', 'Name'],
  ['ui-textarea--with-error', 'textbox', 'About'],
  ['ui-select--with-error', 'combobox', 'Voting type'],
  ['ui-inputnumber--with-error', 'spinbutton', 'Quorum']
] as const) {
  test(`${id}: the label names the control, the error describes it`, async ({
    page
  }) => {
    await page.goto(`/iframe.html?id=${id}&viewMode=story`);
    await page.waitForLoadState('networkidle');
    const control = page.getByRole(role, { name });
    await expect(control).toHaveAttribute('aria-invalid', 'true');
    const error = await page.locator('.s-input-error-message').innerText();
    await expect(control).toHaveAccessibleDescription(error);

    await page.locator('label').first().click();
    await expect(control).toBeFocused();
  });
}

test('a string field trims its value as you type and its text on blur', async ({
  page
}) => {
  await page.goto('/iframe.html?id=ui-inputstring--empty&viewMode=story');
  await page.waitForLoadState('networkidle');
  const field = page.getByRole('textbox', { name: 'Name' });
  const count = page.locator('.s-label-char-count');

  await field.pressSequentially('  ab  ');
  await expect(count).toHaveText('2 / 32');
  await expect(field).toHaveValue('  ab  ');
  await field.blur();
  await expect(field).toHaveValue('ab');
});

// Like v-model: the value waits for an input method (IME) to finish composing
test('a string field takes composed text once it is committed', async ({
  page
}) => {
  await page.goto('/iframe.html?id=ui-inputstring--empty&viewMode=story');
  await page.waitForLoadState('networkidle');
  await page.getByRole('textbox', { name: 'Name' }).focus();
  const count = page.locator('.s-label-char-count');
  const cdp = await page.context().newCDPSession(page);

  await cdp.send('Input.imeSetComposition', {
    text: 'ni hao',
    selectionStart: 6,
    selectionEnd: 6
  });
  await expect(count).toHaveText('0 / 32');
  await cdp.send('Input.insertText', { text: '你好' });
  await expect(count).toHaveText('2 / 32');
});

// Like v-model on a number input
test('a number field shows the parsed number on blur, without leading zeros', async ({
  page
}) => {
  await page.goto('/iframe.html?id=ui-inputnumber--empty&viewMode=story');
  await page.waitForLoadState('networkidle');
  const field = page.getByRole('spinbutton');

  await field.pressSequentially('1.50');
  await expect(field).toHaveValue('1.50');
  await field.blur();
  await expect(field).toHaveValue('1.5');

  await field.fill('');
  await field.pressSequentially('007');
  await expect(field).toHaveValue('7');
});
