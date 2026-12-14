import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// The card an agent's app shows in the chat (src/agent/card.html), in a frame as
// strict as MCP Apps hosts use: no forms, no network. The host and server are
// played here; supabase/tests/agent.test.ts covers the real server's side.

const entry = (over = {}) => ({
    id: 'aaaaaaa1', type: 'expense', amount: 200, shown: '₹200', description: 'Auto <b>to</b> office',
    date: '2026-12-14', day: 'today', category: 'Transport', ...over,
});
const card = (...entries: object[]) => ({
    entries, budgets: ['Transport budget: ₹2,800 left of ₹3,000'], symbol: '₹', today: '2026-12-14', yesterday: '2026-12-13',
    categories: { expense: ['Food & Dining', 'Transport'], income: ['Salary'] },
});

const HOST = `<!DOCTYPE html><meta charset="utf-8"><iframe sandbox="allow-scripts allow-same-origin" style="width:360px;height:700px"></iframe><script>
  const frame = document.querySelector('iframe');
  const post = m => frame.contentWindow.postMessage({ jsonrpc: '2.0', ...m }, '*');
  window.calls = []; window.told = []; window.height = null;
  addEventListener('message', ({ data }) => {
    if (data.method === 'ui/initialize') post({ id: data.id, result: { hostContext: { theme: 'light' } } });
    if (data.method === 'ui/notifications/initialized') post({ method: 'ui/notifications/tool-result', params: window.first });
    if (data.method === 'ui/notifications/size-changed') window.height = data.params.height;
    if (data.method === 'ui/update-model-context') { window.told.push(data.params.content[0].text); post({ id: data.id, result: {} }); }
    if (data.method === 'tools/call') {
      if (data.params.name !== 'entry_card') window.calls.push(data.params);
      post({ id: data.id, result: window.answers[data.params.name] });
    }
  });
</script>`;

async function open(page: Page, first: object, answers: Record<string, object>) {
    await page.addInitScript(([f, a]) => Object.assign(window, { first: f, answers: a }), [first, answers] as const);
    await page.route('**/card-host', r => r.fulfill({ contentType: 'text/html', body: HOST }));
    await page.route('**/card-page', r => r.fulfill({
        contentType: 'text/html', body: readFileSync('src/agent/card.html', 'utf8'),
        headers: { 'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'" },
    }));
    await page.goto('/card-host');
    await page.evaluate(() => { document.querySelector('iframe')!.src = '/card-page'; });
    return page.frameLocator('iframe');
}
const seen = <T>(page: Page, name: string) => page.evaluate(n => (window as unknown as Record<string, T>)[n], name);
const answer = (page: Page, over: Record<string, object>) => page.evaluate(o => { Object.assign((window as unknown as { answers: object }).answers, o); }, over);
const text = (t: string) => [{ type: 'text', text: t }];

test('shows what was saved, edits it, deletes it and puts it back', async ({ page }) => {
    const ui = await open(page, { content: text('added: …'), _meta: { card: card(entry()) } }, {
        entry_card: { structuredContent: card(entry()) },
        update_entries: { content: text('done: Changed it\nnow: …') },
        delete: { content: text('done: Deleted it'), _meta: { change: 'c1' } },
        undo: { content: text('undone: Deleted it') },
    });
    await expect(ui.getByText('Auto <b>to</b> office')).toBeVisible();
    await expect(ui.getByText('Transport budget: ₹2,800 left')).toBeVisible();

    await ui.getByRole('button', { name: 'Edit Auto' }).click();
    await ui.getByLabel('Amount').fill('1,250');
    await ui.getByRole('button', { name: 'Food & Dining' }).click();
    await answer(page, { entry_card: { structuredContent: card(entry({ amount: 1250, shown: '₹1,250', category: 'Food & Dining' })) } });
    await ui.getByRole('button', { name: 'Save' }).click();
    await expect(ui.getByText('₹1,250')).toBeVisible();

    await answer(page, { entry_card: { structuredContent: card() } });
    await ui.getByRole('button', { name: 'Edit Auto' }).click();
    await ui.getByRole('button', { name: 'Delete' }).click();
    await expect(ui.getByText('Deleted')).toBeVisible();
    await answer(page, { entry_card: { structuredContent: card(entry()) } });
    await ui.getByRole('button', { name: 'Put back' }).click();
    await expect(ui.getByText('₹200')).toBeVisible();

    // Only what changed is sent, and the model is told in a few words.
    expect(await seen(page, 'calls')).toEqual([
        { name: 'update_entries', arguments: { ids: ['aaaaaaa1'], amount: 1250, category: 'Food & Dining' } },
        { name: 'delete', arguments: { what: 'entries', ids: ['aaaaaaa1'], confirm: true } },
        { name: 'undo', arguments: { change: 'c1' } },
    ]);
    expect((await seen<string[]>(page, 'told')).at(-1)).toMatch(/Changed it; Deleted it; undone: Deleted it$/);
});

test('says why a change was refused and keeps what was typed', async ({ page }) => {
    const ui = await open(page, { content: text('added: ₹200 Auto [aaaaaaa1] (Transport, today)') }, {
        entry_card: { structuredContent: card(entry()) },
        update_entries: { isError: true, content: text('The amount is too large to be right.') },
    });
    await ui.getByRole('button', { name: 'Edit Auto' }).click();
    await ui.getByLabel('Amount').fill('x');
    await ui.getByLabel('Amount').press('Enter');
    await expect(ui.getByRole('alert')).toContainText('above zero');
    await ui.getByLabel('Amount').fill('99999999999');
    await ui.getByLabel('Amount').press('Enter');
    await expect(ui.getByRole('alert')).toContainText('too large');
    await expect(ui.getByLabel('Amount')).toHaveValue('99999999999');
});

test('takes no room when nothing was saved', async ({ page }) => {
    await open(page, { isError: true, content: text('Which category?') }, {});
    await expect.poll(() => seen(page, 'height')).toBe(0);
});
