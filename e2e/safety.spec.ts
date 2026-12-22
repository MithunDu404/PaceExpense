import { expect, test, type Page } from '@playwright/test';

// Ways data could be lost or doubled. The backup file is a real one in the
// browser's private storage, standing in for the save dialog.
const withFilePicker = (page: Page) => page.addInitScript(() => {
  Object.assign(window, {
    showSaveFilePicker: async () => (await navigator.storage.getDirectory()).getFileHandle('pace-backup.json', { create: true }),
  });
});
// The app may be swapping in a new copy of the file at that moment, and Chrome then refuses the read.
const readFile = (page: Page) => page.evaluate(async () => {
  for (let tries = 1; ; tries++) {
    try {
      return await (await (await (await navigator.storage.getDirectory()).getFileHandle('pace-backup.json', { create: true })).getFile()).text();
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'NotReadableError') || tries === 20) throw err;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }
});
const writeFile = (page: Page, text: string) => page.evaluate(async content => {
  const stream = await (await (await navigator.storage.getDirectory()).getFileHandle('pace-backup.json', { create: true })).createWritable();
  await stream.write(content);
  await stream.close();
}, text);
const names = async (page: Page) => (JSON.parse(await readFile(page)) as { transactions: { description: string }[] }).transactions.map(t => t.description);

async function addEntry(page: Page, amount: string, description: string) {
  await page.goto('/transactions');
  await page.getByRole('button', { name: 'Add entry' }).click();
  const form = page.getByRole('dialog', { name: 'New entry' });
  await form.getByLabel(/^Amount/).fill(amount);
  await form.getByLabel(/^What for/).fill(description);
  await form.getByRole('group', { name: 'Category', exact: true }).getByRole('button', { name: 'Food & Dining' }).click();
  await form.getByRole('button', { name: 'Add expense' }).click();
  await expect(page.getByRole('table', { name: 'Transactions' }).getByText(description)).toBeVisible();
}

const old = (extra: object = {}) => JSON.stringify({
  app: 'pace', version: '2', exportDate: '2026-12-01T00:00:00Z', goals: [], settings: { currency: 'INR', currencySymbol: '₹', cycleStartDay: 1 },
  categories: [{ id: 'c', name: 'Food & Dining', icon: 'food', color: '#f97316', type: 'expense' }],
  budgets: [], transactions: [{ id: 'old', amount: 10, type: 'expense', categoryId: 'c', description: 'From before', date: '2026-12-01' }], ...extra,
});

test('a failed read never writes an empty backup over a good one', async ({ page }) => {
  await withFilePicker(page);
  await page.addInitScript(() => {
    const failing = (real: (...args: never[]) => IDBRequest) => function (this: IDBObjectStore | IDBIndex, ...args: never[]) {
      const store = 'objectStore' in this ? (this as IDBIndex).objectStore.name : this.name;
      if (store === 'transactions' && sessionStorage.getItem('fail')) throw new DOMException('read failed', 'UnknownError');
      return real.apply(this, args);
    };
    IDBIndex.prototype.getAll = failing(IDBIndex.prototype.getAll as never) as never;
    IDBObjectStore.prototype.getAll = failing(IDBObjectStore.prototype.getAll as never) as never;
  });
  await addEntry(page, '40', 'Precious');
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Choose a file' }).click();
  await expect(page.getByText(/^Backing up to pace-backup.json/)).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem('fail', '1'));
  await page.reload();
  await expect(page.getByText("Couldn't load your data")).toBeVisible();
  await page.waitForTimeout(3000);
  expect(await names(page)).toEqual(['Precious']);

  await page.evaluate(() => sessionStorage.removeItem('fail'));
  await addEntry(page, '50', 'Later');
  await expect.poll(() => names(page), { timeout: 10_000 }).toEqual(['Later', 'Precious']);
});

test('choosing a file that holds other entries leaves it alone', async ({ page }) => {
  await withFilePicker(page);
  await page.goto('/settings');
  await writeFile(page, old());
  await page.getByRole('button', { name: 'Choose a file' }).click();
  await expect(page.getByText(/nothing here to back up yet/)).toBeVisible();
  expect(await readFile(page)).toBe(old());

  await addEntry(page, '40', 'New phone');
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Choose a file' }).click();
  await expect(page.getByText(/holds 1 entry that is not here/)).toBeVisible();
  expect(await readFile(page)).toBe(old());
  await page.getByRole('button', { name: 'Replace it' }).click();
  await expect.poll(() => names(page)).toEqual(['New phone']);
});

test('a deleted default category stays deleted, and a reset brings it back', async ({ page }) => {
  await page.goto('/categories');
  await page.getByRole('button', { name: /Travel/ }).first().click();
  await page.getByRole('button', { name: /^Delete/ }).last().click();
  await page.getByRole('dialog', { name: 'Delete category?' }).getByRole('button', { name: /^Delete/ }).click();
  await expect(page.getByText('Category deleted')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Food & Dining').first()).toBeVisible();
  await expect(page.getByText('Travel', { exact: true })).toHaveCount(0);

  await page.goto('/settings');
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await page.getByRole('dialog', { name: 'Reset everything?' }).getByRole('button', { name: 'Reset' }).click();
  const toast = page.getByText('Back to the default categories.').locator('..');
  await expect(toast.getByRole('button', { name: 'Undo' })).toBeVisible();
  await page.goto('/categories');
  await expect(page.getByText('Travel', { exact: true }).first()).toBeVisible();
});

test('a change in one tab reaches the other', async ({ page, context }) => {
  await page.goto('/transactions');
  const other = await context.newPage();
  await other.goto('/transactions');
  await expect(other.getByRole('heading', { name: 'Spend', level: 1 })).toBeVisible();
  await addEntry(page, '40', 'Seen everywhere');
  await expect(other.getByRole('table', { name: 'Transactions' }).getByText('Seen everywhere')).toBeVisible();
});

test('adding a backup keeps this month start and the budget links', async ({ page }) => {
  await page.goto('/settings');
  const month = await page.evaluate(() => {
    const d = new Date();
    if (d.getDate() < 25) d.setMonth(d.getMonth() - 1, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const file = old({
    settings: { currency: 'INR', currencySymbol: '₹', cycleStartDay: 25 },
    budgets: [{ id: 'b', name: 'Gifts pot', categoryIds: [], amount: 500, month, timelineType: 'monthly' }],
    transactions: [{ id: 'old', amount: 10, type: 'expense', categoryId: 'c', description: 'Linked', date: '2026-12-01', budgetId: 'b' }],
  });
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Restore from a file' }).click();
  await (await chooser).setFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(file) });
  const sheet = page.getByRole('dialog', { name: 'Restore this backup?' });
  await sheet.getByRole('radio', { name: 'Add to it' }).or(sheet.getByRole('button', { name: 'Add to it' })).click();
  await sheet.getByRole('button', { name: 'Add 1 entry' }).click();
  await expect(page.getByText(/^Added 1 entry/)).toBeVisible();
  const saved = await page.evaluate(() => new Promise<{ day: number; month: string; linked: boolean }>(resolve => {
    const open = indexedDB.open('pace_local_db');
    open.onsuccess = () => {
      const tx = open.result.transaction(['settings', 'budgets', 'transactions']);
      const [s, b, t] = ['settings', 'budgets', 'transactions'].map(name => tx.objectStore(name).getAll());
      tx.oncomplete = () => resolve({ day: s.result[0].cycleStartDay, month: b.result[0].month, linked: t.result[0].budgetId === b.result[0].id });
    };
  }));
  const now = new Date();
  expect(saved).toEqual({ day: 1, month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`, linked: true });
});

test('an entry the app cannot show breaks its page, not the app', async ({ page }) => {
  await addEntry(page, '40', 'Fine');
  await page.evaluate(() => new Promise<void>(resolve => {
    const open = indexedDB.open('pace_local_db');
    open.onsuccess = () => {
      const tx = open.result.transaction('transactions', 'readwrite');
      const store = tx.objectStore('transactions');
      const all = store.getAll();
      all.onsuccess = () => store.put({ ...all.result[0], date: 'garbage' });
      tx.oncomplete = () => resolve();
    };
  }));
  await page.reload();
  await expect(page.getByText('This page ran into a problem')).toBeVisible();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Back up now' })).toBeVisible();
});

test('an entry needs an amount above zero', async ({ page }) => {
  await page.goto('/transactions');
  await page.getByRole('button', { name: 'Add entry' }).click();
  const form = page.getByRole('dialog', { name: 'New entry' });
  await form.getByLabel(/^Amount/).fill('0');
  await form.getByLabel(/^What for/).fill('Nothing');
  await form.getByRole('group', { name: 'Category', exact: true }).getByRole('button', { name: 'Food & Dining' }).click();
  await form.getByRole('button', { name: 'Add expense' }).click();
  await expect(form).toBeVisible();
  await expect(page.getByText('Nothing logged yet')).toBeVisible();
});

test('an entry deleted elsewhere is not brought back by saving it', async ({ page }) => {
  await addEntry(page, '40', 'Short lived');
  await page.getByRole('table', { name: 'Transactions' }).getByText('Short lived').click();
  const form = page.getByRole('dialog', { name: 'Edit entry' });
  await expect(form).toBeVisible();
  await page.evaluate(() => new Promise<void>(resolve => {
    const open = indexedDB.open('pace_local_db');
    open.onsuccess = () => {
      const tx = open.result.transaction('transactions', 'readwrite');
      tx.objectStore('transactions').clear();
      tx.oncomplete = () => resolve();
    };
  }));
  await form.getByLabel(/^Amount/).fill('50');
  await form.getByRole('button', { name: /^Save/ }).click();
  await expect(page.getByText(/deleted somewhere else/)).toBeVisible();
  await page.reload();
  await expect(page.getByText('Nothing logged yet')).toBeVisible();
});

test('backups made before they had an owner stay, and another account’s are left alone', async ({ page }) => {
  await withFilePicker(page);
  await addEntry(page, '40', 'Precious');
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Choose a file' }).click();
  await expect(page.getByText(/^Backing up to pace-backup.json/)).toBeVisible();
  const stored = (asBefore: boolean) => page.evaluate(change => new Promise<{ owners: (string | undefined)[]; files: string[] }>(resolve => {
    const open = indexedDB.open('pace_backups');
    open.onsuccess = () => {
      const tx = open.result.transaction(['snapshots', 'handles'], 'readwrite');
      const [snapshots, handles] = [tx.objectStore('snapshots'), tx.objectStore('handles')];
      const rows = snapshots.getAll();
      const files = handles.getAll();
      files.onsuccess = () => {
        if (!change) return;
        handles.clear();
        handles.put({ ...files.result[0], key: 'auto' });
        for (const row of rows.result) snapshots.put({ ...row, userId: undefined });
        snapshots.put({ ...rows.result[0], id: 1000, userId: 'someone-else' });
      };
      tx.oncomplete = () => {
        open.result.close();
        resolve({ owners: rows.result.map(r => r.userId), files: files.result.map(f => f.key) });
      };
    };
  }), asBefore);
  await expect.poll(async () => (await stored(false)).owners).toEqual(['local-user']);
  await stored(true);
  await page.reload();
  await expect(page.getByText('Writes pace-backup.json now.')).toBeVisible();
  expect(await stored(false)).toEqual({ owners: ['local-user', 'someone-else'], files: ['local-user'] });
});
