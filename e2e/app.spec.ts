import { expect, test } from '@playwright/test';

test('deep links render their page', async ({ page }) => {
  await page.goto('/transactions');
  await expect(page.getByRole('heading', { name: 'Spend', level: 1 })).toBeVisible();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`native controls follow a ${scheme} system on the Auto theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(scheme);
  });
}

test('legacy hash links move to path routes', async ({ page }) => {
  await page.goto('/#transactions');
  await expect(page).toHaveURL(/\/transactions$/);
  await expect(page.getByRole('heading', { name: 'Spend', level: 1 })).toBeVisible();
});

test('unknown paths fall back to the dashboard', async ({ page }) => {
  await page.goto('/no-such-page');
  await expect(page).toHaveURL(/\/$/);
});

test('sidebar navigation changes the URL', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('complementary', { name: 'Primary' }).getByRole('button', { name: 'Insights' }).click();
  await expect(page).toHaveURL(/\/analytics$/);
});

test('adding an expense shows it in the list and the exact total', async ({ page }) => {
  await page.goto('/transactions');
  await expect(page.getByRole('heading', { name: 'Spend', level: 1 })).toBeVisible();

  for (const [description, amount] of [['Coffee beans', '0.10'], ['Coffee filter', '0.20']]) {
    await page.getByRole('button', { name: 'Add entry' }).click();
    await page.getByLabel(/^Amount/).fill(amount);
    await page.getByLabel('What for').fill(description);
    await page.getByRole('group', { name: 'Category', exact: true }).getByRole('button', { name: 'Food & Dining' }).click();
    await page.getByRole('button', { name: 'Add expense' }).click();
    await expect(page.getByRole('table', { name: 'Transactions' }).getByText(description)).toBeVisible();
  }

  await expect(page.getByRole('row', { name: /Open to edit$/ })).toHaveCount(2);
  // The day's total.
  await expect(page.getByText('₹0.30', { exact: true })).toHaveCount(1);
});

test('data survives a reload (IndexedDB persistence)', async ({ page }) => {
  await page.goto('/transactions');
  await page.getByRole('button', { name: 'Add entry' }).click();
  await page.getByLabel(/^Amount/).fill('42');
  await page.getByLabel('What for').fill('Persisted lunch');
  await page.getByRole('group', { name: 'Category', exact: true }).getByRole('button', { name: 'Food & Dining' }).click();
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expect(page.getByRole('table', { name: 'Transactions' }).getByText('Persisted lunch')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('table', { name: 'Transactions' }).getByText('Persisted lunch')).toBeVisible();
});

test('the entry form loads the row being edited and resets for a new one', async ({ page }) => {
  await page.goto('/transactions');
  await page.getByRole('button', { name: 'Add entry' }).click();
  await page.getByLabel(/^Amount/).fill('12.5');
  await page.getByLabel('What for').fill('Edit me');
  await page.getByRole('group', { name: 'Category', exact: true }).getByRole('button', { name: 'Food & Dining' }).click();
  await page.getByRole('button', { name: 'Add expense' }).click();
  const table = page.getByRole('table', { name: 'Transactions' });
  await expect(table.getByText('Edit me')).toBeVisible();

  await page.getByRole('button', { name: 'Edit Edit me' }).click();
  await expect(page.getByLabel(/^Amount/)).toHaveValue('12.5');
  await expect(page.getByLabel('What for')).toHaveValue('Edit me');
  await page.getByLabel('What for').fill('Edited');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(table.getByText('Edited', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Add entry' }).click();
  await expect(page.getByLabel(/^Amount/)).toHaveValue('');
  await expect(page.getByLabel('What for')).toHaveValue('');
});

test('the add sheet logs an amount-first entry and undo removes it', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Add expense' });
  await page.keyboard.type('120');
  await sheet.getByRole('button', { name: 'Food & Dining' }).click();
  await sheet.getByLabel('Description').fill('Keypad lunch');
  await sheet.getByRole('button', { name: 'Save ₹120 to Food & Dining' }).click();
  await expect(page.getByRole('region', { name: 'Recent' }).getByText('Keypad lunch')).toBeVisible();

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('region', { name: 'Recent' }).getByText('Keypad lunch')).toHaveCount(0);
});

test('deleting an entry can be undone', async ({ page }) => {
  await page.goto('/transactions');
  await page.getByRole('button', { name: 'Add entry' }).click();
  await page.getByLabel(/^Amount/).fill('9');
  await page.getByLabel('What for').fill('Undo me');
  await page.getByRole('group', { name: 'Category', exact: true }).getByRole('button', { name: 'Food & Dining' }).click();
  await page.getByRole('button', { name: 'Add expense' }).click();
  const table = page.getByRole('table', { name: 'Transactions' });
  await expect(table.getByText('Undo me')).toBeVisible();

  await page.getByRole('button', { name: 'Delete Undo me' }).click();
  await expect(table.getByText('Undo me')).toHaveCount(0);
  await page.getByText('Deleted "Undo me"').locator('..').getByRole('button', { name: 'Undo' }).click();
  await expect(table.getByText('Undo me')).toBeVisible();
});

test('one amount on Home sets up a monthly budget', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('How much do you want to spend this month?', { exact: false }).fill('20000');
  await page.getByRole('button', { name: 'Set budget' }).click();
  await expect(page.getByText('Left to spend')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Budgets' }).getByText('Everyday spending')).toBeVisible();
});

test('a category in Insights opens Spend filtered to it', async ({ page }) => {
  await page.goto('/transactions');
  await page.getByRole('button', { name: 'Add entry' }).click();
  await page.getByLabel(/^Amount/).fill('75');
  await page.getByLabel('What for').fill('Insight lunch');
  await page.getByRole('group', { name: 'Category', exact: true }).getByRole('button', { name: 'Food & Dining' }).click();
  await page.getByRole('button', { name: 'Add expense' }).click();
  await page.getByRole('complementary', { name: 'Primary' }).getByRole('button', { name: 'Insights' }).click();
  await page.getByRole('region', { name: 'Where it went' }).getByRole('button', { name: /Food & Dining/ }).click();
  await expect(page).toHaveURL(/\/transactions\?category=.+&month=\d{4}-\d{2}/);
  await expect(page.getByRole('button', { name: 'Remove category filter' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove date filter' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Transactions' }).getByText('Insight lunch')).toBeVisible();
});

test('Spend sorts by amount and a chip puts it back', async ({ page }) => {
  await page.goto('/transactions');
  for (const [amount, description] of [['5', 'Small one'], ['500', 'Big one']]) {
    await page.getByRole('button', { name: 'Add entry' }).click();
    await page.getByLabel(/^Amount/).fill(amount);
    await page.getByLabel('What for').fill(description);
    await page.getByRole('group', { name: 'Category', exact: true }).getByRole('button', { name: 'Food & Dining' }).click();
    await page.getByRole('button', { name: 'Add expense' }).click();
  }
  await page.getByRole('button', { name: 'Filters' }).click();
  await page.getByLabel('Sort').selectOption('smallest');
  const rows = page.getByRole('table', { name: 'Transactions' }).getByRole('row', { name: /Open to edit/ });
  await expect(rows.first()).toContainText('Small one');
  await page.getByRole('button', { name: 'Back to newest first' }).click();
  await expect(rows.first()).toContainText('Big one');
});

test('a budget row opens its editor, which can delete it', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('How much do you want to spend this month?', { exact: false }).fill('9000');
  await page.getByRole('button', { name: 'Set budget' }).click();
  await expect(page.getByText('Left to spend')).toBeVisible();
  await page.goto('/budgets');
  await page.getByRole('button', { name: /^Everyday spending: .* Edit$/ }).click();
  await expect(page.getByRole('dialog', { name: 'Edit budget' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete Everyday spending' }).click();
  await page.getByRole('dialog', { name: 'Delete budget?' }).getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText(/No budgets for/)).toBeVisible();
});

test("first run sets a payday month and keeps this month's budget current", async ({ page }) => {
  await page.goto('/');
  const setup = page.getByRole('region', { name: 'Getting started' });
  await expect(setup).toBeVisible();
  await page.getByLabel('How much do you want to spend this month?', { exact: false }).fill('9000');
  await page.getByRole('button', { name: 'Set budget' }).click();
  await expect(page.getByText('Left to spend')).toBeVisible();

  await setup.getByRole('radio', { name: 'Payday' }).click();
  await setup.getByLabel('Paid on the').selectOption('25');
  await expect(page.getByText(/^\d{2} [A-Z]{3} – 24 [A-Z]{3} · Day \d+\/\d+$/)).toBeVisible();
  await expect(page.getByText('Left to spend')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Budgets' }).getByText('Everyday spending')).toBeVisible();

  await setup.getByRole('button', { name: 'Add an expense' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('a recent entry on Home opens its editor', async ({ page }) => {
  await page.goto('/transactions');
  await page.getByRole('button', { name: 'Add entry' }).click();
  await page.getByLabel(/^Amount/).fill('42');
  await page.getByLabel('What for').fill('Home edit check');
  await page.getByRole('group', { name: 'Category', exact: true }).getByRole('button', { name: 'Food & Dining' }).click();
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expect(page.getByText('Added "Home edit check"')).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Getting started' })).toHaveCount(0);
  await page.getByRole('region', { name: 'Recent' }).getByRole('button', { name: 'Edit Home edit check' }).click();
  const editor = page.getByRole('dialog', { name: 'Edit entry' });
  await expect(editor).toBeVisible();
  await editor.getByRole('button', { name: 'Close' }).click();
  await expect(editor).toHaveCount(0);
});

async function addEntry(page: import('@playwright/test').Page, amount: string, description: string) {
  await page.goto('/transactions');
  await page.getByRole('button', { name: 'Add entry' }).click();
  await page.getByLabel(/^Amount/).fill(amount);
  await page.getByLabel('What for').fill(description);
  await page.getByRole('group', { name: 'Category', exact: true }).getByRole('button', { name: 'Food & Dining' }).click();
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expect(page.getByRole('table', { name: 'Transactions' }).getByText(description)).toBeVisible();
}

test('a backup file restores the data it holds, and the restore can be undone', async ({ page }, testInfo) => {
  await addEntry(page, '40', 'Kept in the backup');
  await page.goto('/settings');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Back up now' }).click();
  const file = testInfo.outputPath('backup.json');
  await (await download).saveAs(file);
  await expect(page.getByText(/^Downloaded pace-backup-/)).toBeVisible();

  await addEntry(page, '75', 'Added after the backup');
  await page.goto('/settings');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Restore from a file' }).click();
  await (await chooser).setFiles(file);
  const sheet = page.getByRole('dialog', { name: 'Restore this backup?' });
  await sheet.getByRole('button', { name: 'Replace with this backup' }).click();
  await expect(page.getByText(/^Restored the backup from/)).toBeVisible();

  await page.goto('/transactions');
  const table = page.getByRole('table', { name: 'Transactions' });
  await expect(table.getByText('Kept in the backup')).toBeVisible();
  await expect(table.getByText('Added after the backup')).toHaveCount(0);

  await page.goto('/settings');
  await page.getByRole('list', { name: 'Snapshots on this device' }).getByRole('button', { name: /^Restore the copy/ }).first().click();
  await page.getByRole('dialog', { name: 'Go back to this copy?' }).getByRole('button', { name: 'Restore this copy' }).click();
  await expect(page.getByText(/^Restored the copy from/)).toBeVisible();
  await page.goto('/transactions');
  await expect(table.getByText('Added after the backup')).toBeVisible();
});

test('clearing all data keeps a copy that brings it back', async ({ page }) => {
  await addEntry(page, '60', 'Survives a clear');
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Clear data' }).click();
  await page.getByRole('dialog', { name: 'Clear entries, budgets and goals?' }).getByRole('button', { name: 'Clear data' }).click();
  await page.getByText('Entries, budgets and goals cleared.').locator('..').getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText(/^Restored the copy from/)).toBeVisible();
  await page.goto('/transactions');
  await expect(page.getByRole('table', { name: 'Transactions' }).getByText('Survives a clear')).toBeVisible();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

  test('the add sheet fits, and a tapped row opens an editor that deletes with undo', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Add expense or income' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add expense' });
    await expect(sheet.getByRole('button', { name: 'Delete last digit' })).toBeInViewport();
    for (const k of ['6', '5']) await sheet.getByRole('button', { name: k, exact: true }).tap();
    await sheet.getByRole('button', { name: 'Food & Dining' }).tap();
    await sheet.getByLabel('Description').fill('Phone tea');
    await sheet.getByRole('button', { name: 'Save ₹65 to Food & Dining' }).tap();
    await expect(page.getByText('Added "Phone tea"')).toBeVisible();

    await page.goto('/transactions');
    const table = page.getByRole('table', { name: 'Transactions' });
    await table.getByRole('row', { name: /^Phone tea, expense/ }).tap();
    const editor = page.getByRole('dialog', { name: 'Edit entry' });
    await expect(page.getByLabel(/^Amount/)).not.toBeFocused();
    await editor.getByRole('button', { name: 'Delete Phone tea' }).tap();
    await expect(table.getByText('Phone tea')).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).tap();
    await expect(table.getByText('Phone tea')).toBeVisible();
  });

  test('pasting a message from the add sheet goes to review', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Add expense or income' }).click();
    await page.getByRole('dialog', { name: 'Add expense' }).getByRole('button', { name: 'Paste SMS' }).tap();
    const paste = page.getByRole('dialog', { name: 'Tell Pace' });
    await paste.getByLabel('Message').fill('chai 40 yesterday');
    await paste.getByRole('button', { name: 'Read it' }).tap();
    await expect(page.getByRole('dialog', { name: /^Review 1 entry$/ })).toBeVisible();
  });
});
