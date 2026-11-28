import { expect, test } from './fixtures/base';
import type { Page } from '@playwright/test';

type Tool = { name: string; execute: (input: object) => Promise<unknown> };

// A browser with WebMCP: the page registers its tools on document.modelContext
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const tools: Record<string, Tool> = {};
    Object.assign(window, { tools });
    Object.assign(document, {
      modelContext: {
        registerTool: async (tool: Tool) => {
          tools[tool.name] = tool;
        }
      }
    });
  });
});

function callTool(page: Page, name: string, input: object) {
  return page.evaluate(
    async ([name, input]) => {
      const { tools } = window as unknown as { tools: Record<string, Tool> };
      return JSON.parse(JSON.stringify(await tools[name]!.execute(input)));
    },
    [name, input] as const
  );
}

test('a browser agent reads and uses the page', async ({
  page,
  explorePage
}) => {
  await explorePage.goto();
  await expect(page.getByRole('combobox', { name: 'Network' })).toBeVisible();

  const components = await callTool(page, 'snapshot', {});
  expect(components).toContainEqual(
    expect.objectContaining({ component: 'combobox', label: 'Network' })
  );

  // The networks load after the page: a step that finds no Base changes
  // nothing, so the agent can try again
  await expect
    .poll(() =>
      callTool(page, 'act', {
        steps: [{ ref: 'Network', action: 'setValue', args: ['Base'] }]
      })
    )
    .toMatchObject({ ok: true });
  await expect(page).toHaveURL(/n=8453/);
});

test('a browser agent fills a proposal draft', async ({ page }) => {
  await page.goto(
    '/#/s:arbitrumfoundation.eth/create?as=0x000000000000000000000000000000000000dEaD'
  );
  const title = page.getByRole('textbox', { name: 'Title' });
  await expect(title).toBeVisible();

  await expect
    .poll(() =>
      callTool(page, 'act', {
        steps: [
          { ref: 'Title', action: 'setValue', args: ['Fund the docs'] },
          { ref: 'Body', action: 'setValue', args: ['Two months of work.'] }
        ]
      })
    )
    .toMatchObject({ ok: true });
  await expect(title).toHaveValue('Fund the docs');
  await expect(page.getByRole('textbox', { name: 'Body' })).toHaveValue(
    'Two months of work.'
  );
});

test("a browser agent drafts a proposal with Snapshot's own tool", async ({
  page
}) => {
  await page.goto('/#/explore');
  // The tools load after the app, only in browsers with WebMCP
  await expect
    .poll(() =>
      page.evaluate(() => 'snapshot-draft-proposal' in (window as any).tools)
    )
    .toBe(true);

  await callTool(page, 'snapshot-draft-proposal', {
    space: 'arbitrumfoundation.eth',
    title: 'Fund the docs',
    body: 'Two months of work.'
  });

  await expect(page).toHaveURL(/s:arbitrumfoundation\.eth\/create\//);
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue(
    'Fund the docs'
  );
  await expect(page.getByRole('textbox', { name: 'Body' })).toHaveValue(
    'Two months of work.'
  );
});

test('a browser agent prepares a vote for the person to confirm', async ({
  page
}) => {
  // Pistachio DAO's demo proposal stays open until 2028
  await page.goto(
    '/#/s:pistachiodao.eth?as=0x000000000000000000000000000000000000dEaD'
  );
  await expect
    .poll(() =>
      page.evaluate(() => 'snapshot-prepare-vote' in (window as any).tools)
    )
    .toBe(true);

  await callTool(page, 'snapshot-prepare-vote', {
    space: 'pistachiodao.eth',
    proposal:
      '0x38c654c0f81b63ea1839ec3b221fad6ecba474aa0c4e8b4e8bc957f70100e753',
    choice: 1,
    reason: 'Good demo of basic voting.'
  });

  const dialog = page.getByTestId('modal');
  await expect(dialog).toContainText('Cast your vote');
  await expect(dialog).toContainText('For');
  await expect(dialog.getByRole('textbox', { name: 'Reason' })).toHaveValue(
    'Good demo of basic voting.'
  );
  await expect(dialog.getByRole('button', { name: 'Confirm' })).toBeVisible();
});

test('every component an agent sees has a name', async ({
  page,
  spacePage
}) => {
  await spacePage.goto('s:arbitrumfoundation.eth');
  await expect(spacePage.spaceName).toBeVisible();
  await expect(spacePage.summaryProposalsList).toBeVisible();

  const components: {
    ref: string;
    component: string;
    label?: string;
    offPage?: boolean;
  }[] = await callTool(page, 'snapshot', {});
  expect(components.length).toBeGreaterThan(5);
  // Past 100 entries the last one is "more", which has no label
  const shown = components.filter(
    entry => !entry.offPage && entry.component !== 'more'
  );
  for (const { ref, component, label } of shown) {
    expect(label, `${component} ${ref} has no name`).toBeTruthy();
  }
});
