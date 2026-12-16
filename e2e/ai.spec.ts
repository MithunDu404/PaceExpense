import { expect, test, type Page, type Route } from '@playwright/test';

// OpenRouter is mocked: these check the app's side of each AI feature (what it
// sends, how it validates and applies the answer), not a real model.
type Body = { messages: { role: string; content: string }[] };

async function mockOpenRouter(page: Page, answer: (body: Body, call: number) => object) {
  let calls = 0;
  await page.route('https://openrouter.ai/api/v1/chat/completions', async (route: Route) => {
    const body = route.request().postDataJSON() as Body;
    const content = JSON.stringify(answer(body, calls++));
    await route.fulfill({ json: { choices: [{ message: { content }, finish_reason: 'stop' }] } });
  });
  return () => calls;
}

const categoryId = (body: Body, name: string) => {
  const id = body.messages[0].content.match(new RegExp(`"id":"([^"]+)","name":"${name}"`))?.[1];
  if (!id) throw new Error(`no ${name} category in the prompt`);
  return id;
};

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

test.use({ permissions: ['microphone'], launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('pace-ai', JSON.stringify({ openrouterKey: 'sk-or-test', model: 'openrouter/free', visionModel: 'openrouter/free', deepgramKey: '', voiceLanguage: 'en' }));
  });
});

test('Tell Pace reads free text into entries to review', async ({ page }) => {
  const calls = await mockOpenRouter(page, body => ({
    drafts: [
      { amount: 1200, type: 'expense', description: 'Plumber', dateISO: today(), categoryId: null, confidence: 'high', sourceLine: 'plumbing' },
      { amount: 100, type: 'expense', description: 'Plumber tip', dateISO: today(), categoryId: categoryId(body, 'Food & Dining'), confidence: 'low', sourceLine: 'tipped' },
    ],
  }));
  await page.goto('/');
  await page.getByRole('complementary', { name: 'Primary' }).getByRole('button', { name: 'Add' }).click();
  await page.getByRole('dialog', { name: 'Add expense' }).getByRole('button', { name: 'Paste SMS' }).click();
  const tell = page.getByRole('dialog', { name: 'Tell Pace' });
  await tell.getByLabel('Message').fill('Paid Ramesh for the plumbing work, twelve hundred, and tipped him a hundred');
  await tell.getByRole('button', { name: 'Read it' }).click();
  await expect(page.getByRole('dialog', { name: 'Review 2 entries' })).toBeVisible();
  expect(calls()).toBe(1);
});

test('Ask Pace adds an entry on Apply and takes it back on Undo', async ({ page }) => {
  await mockOpenRouter(page, body => ({
    reply: 'Tap Apply to add it.',
    lookups: [],
    actions: [{ kind: 'add_transaction', type: 'expense', amount: 300, description: 'Team lunch', categoryId: categoryId(body, 'Food & Dining'), date: today() }],
  }));
  await page.goto('/transactions');
  await expect(page.getByRole('heading', { name: 'Spend', level: 1 })).toBeVisible();
  await page.keyboard.press('/');
  const ask = page.getByRole('dialog', { name: 'Ask Pace' });
  await ask.getByLabel('Ask about your money').fill('add 300 for team lunch');
  await ask.getByLabel('Ask about your money').press('Enter');
  await expect(ask.getByText('Tap Apply to add it.')).toBeVisible();
  await ask.getByRole('button', { name: 'Apply' }).click();
  await expect(ask.getByText('Done')).toBeVisible();
  await expect(page.getByRole('table', { name: 'Transactions' }).getByText('Team lunch')).toBeAttached();
  await ask.getByRole('button', { name: 'Undo' }).click();
  await expect(ask.getByText('Undone')).toBeVisible();
  await expect(page.getByRole('table', { name: 'Transactions' }).getByText('Team lunch')).toHaveCount(0);
});

test('Ask Pace answers from an exact lookup the app runs', async ({ page }) => {
  let sent = '';
  await mockOpenRouter(page, (body, call) => {
    if (call === 0) return { reply: '', lookups: [{ type: 'expense', text: 'chai', categoryId: null, from: '2000-01-01', to: '2100-01-01', list: false }], actions: [] };
    sent = body.messages.at(-1)!.content;
    const total = JSON.parse(sent.slice(sent.indexOf('['), sent.lastIndexOf(']') + 1))[0].total;
    return { reply: `Chai came to ${total} in all.`, lookups: [], actions: [] };
  });
  await page.goto('/transactions');
  for (const amount of ['40', '35.5']) {
    await page.getByRole('button', { name: 'Add entry' }).click();
    await page.getByLabel(/^Amount/).fill(amount);
    await page.getByLabel('What for').fill('Chai');
    await page.getByRole('group', { name: 'Category', exact: true }).getByRole('button', { name: 'Food & Dining' }).click();
    await page.getByRole('button', { name: 'Add expense' }).click();
  }
  await page.getByRole('button', { name: 'Ask Pace' }).click();
  const ask = page.getByRole('dialog', { name: 'Ask Pace' });
  await ask.getByLabel('Ask about your money').fill('how much on chai?');
  await ask.getByRole('button', { name: 'Send' }).click();
  await expect(ask.getByText('Chai came to 75.5 in all.')).toBeVisible();
  expect(sent).toContain('Lookup results (exact)');
});

test('Tidy up renames bank entries, drops a copy, and undoes in one go', async ({ page }) => {
  const vague = 'UPI/DR/412345678901/ZOMATO';
  await mockOpenRouter(page, body => ({
    items: (JSON.parse(body.messages[1].content) as { key: string }[]).map(i => ({ key: i.key, name: 'Zomato', categoryId: null })),
  }));
  await page.goto('/transactions');
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'Add entry' }).click();
    await page.getByLabel(/^Amount/).fill('412');
    await page.getByLabel('What for').fill(vague);
    await page.getByRole('group', { name: 'Category', exact: true }).getByRole('button', { name: 'Food & Dining' }).click();
    await page.getByRole('button', { name: 'Add expense' }).click();
  }
  const table = page.getByRole('table', { name: 'Transactions' });
  await expect(table.getByText(vague)).toHaveCount(2);

  await page.getByRole('button', { name: 'Tidy up' }).click();
  const tidy = page.getByRole('dialog', { name: 'Tidy up' });
  await expect(tidy.getByRole('button', { name: 'Nothing selected' })).toBeDisabled();
  await tidy.getByRole('checkbox', { name: /2 times, delete 1/ }).check();
  await tidy.getByRole('button', { name: 'Suggest names and categories' }).click();
  await expect(tidy.getByLabel('New name')).toHaveCount(2);
  await tidy.getByRole('button', { name: 'Apply 2 changes' }).click();
  await expect(tidy).toHaveCount(0);
  await expect(table.getByText('Zomato', { exact: true })).toHaveCount(1);
  await expect(table.getByText(vague)).toHaveCount(0);

  await page.getByRole('button', { name: 'Undo' }).last().click();
  await expect(table.getByText(vague)).toHaveCount(2);
});

test('a question asked from Plan can be followed up', async ({ page }) => {
  await mockOpenRouter(page, (_body, call) => ({ reply: `Answer ${call + 1}`, lookups: [], actions: [] }));
  await page.goto('/budgets');
  await page.getByRole('button', { name: 'Plan it for me' }).click();
  const ask = page.getByRole('dialog', { name: 'Ask Pace' });
  await expect(ask.getByText('Answer 1')).toBeVisible();
  await ask.getByLabel('Ask about your money').fill('and next month?');
  await ask.getByRole('button', { name: 'Send' }).click();
  await expect(ask.getByText('Answer 2')).toBeVisible();
});

async function openTell(page: Page) {
  await page.goto('/');
  await page.getByRole('complementary', { name: 'Primary' }).getByRole('button', { name: 'Add' }).click();
  await page.getByRole('dialog', { name: 'Add expense' }).getByRole('button', { name: 'Paste SMS' }).click();
  return page.getByRole('dialog', { name: 'Tell Pace' });
}

test('a photo of a bill is sent as an image and comes back to review', async ({ page }) => {
  let image = '';
  await mockOpenRouter(page, body => {
    image = JSON.stringify(body.messages.at(-1)!.content);
    return { drafts: [{ amount: 640, type: 'expense', description: 'Cafe bill', dateISO: today(), categoryId: null, confidence: 'high', sourceLine: 'Total 640' }] };
  });
  const tell = await openTell(page);
  const chooser = page.waitForEvent('filechooser');
  await tell.getByRole('button', { name: 'Photo' }).click();
  await (await chooser).setFiles({ name: 'bill.png', mimeType: 'image/png', buffer: await page.screenshot() });
  await expect(page.getByRole('dialog', { name: 'Review 1 entry' })).toBeVisible();
  expect(image).toContain('data:image/jpeg;base64,');
});

test('a bank statement goes to review without its account columns leaving the device', async ({ page }) => {
  const sent: string[] = [];
  await mockOpenRouter(page, body => {
    sent.push(JSON.stringify(body));
    return { items: (JSON.parse(body.messages[1].content) as { key: string }[]).map(i => ({ key: i.key, name: 'Swiggy', categoryId: null })) };
  });
  const csv = [
    'Account No,XX99887766',
    'Date,Narration,Withdrawal Amt,Deposit Amt,Closing Balance',
    '01/12/2026,UPI-SWIGGY-412345678901,"1,250.00",,55443.21',
    '02/12/2026,NEFT-ACME-SALARY,,"50,000.00",105443.21',
  ].join('\n');
  const tell = await openTell(page);
  const chooser = page.waitForEvent('filechooser');
  await tell.getByRole('button', { name: /^Statement/ }).click();
  await (await chooser).setFiles({ name: 'dec.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.getByRole('dialog', { name: 'Review 2 entries' })).toBeVisible();
  expect(sent.join('')).not.toContain('99887766');
  expect(sent.join('')).not.toContain('55443.21');
});

test('a longer statement opens as short rows, adds what is ready, and undoes it', async ({ page }) => {
  await mockOpenRouter(page, body => ({
    items: (JSON.parse(body.messages[1].content) as { key: string; text: string }[]).map(i => ({
      key: i.key, name: i.text.replace('POS ', ''), categoryId: i.text.includes('MYSTERY') ? null : categoryId(body, 'Food & Dining'),
    })),
  }));
  const csv = ['Date,Transaction Description,Amount (in Rs.)', '01/12/2026,POS A1,100', '02/12/2026,POS B2,200', '03/12/2026,POS C3,300', '04/12/2026,POS D4,400', '05/12/2026,POS MYSTERY,500'].join('\n');
  const tell = await openTell(page);
  const chooser = page.waitForEvent('filechooser');
  await tell.getByRole('button', { name: /^Statement/ }).click();
  await (await chooser).setFiles({ name: 'card.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  const review = page.getByRole('dialog', { name: 'Review 5 entries' });
  await expect(review.getByText('1 entry still needs')).toBeVisible();
  await review.getByRole('button', { name: 'Add 4 entries' }).click();
  const rest = page.getByRole('dialog', { name: 'Review 1 entry' });
  await rest.getByLabel(/^Category/).selectOption({ label: 'Shopping' });
  await rest.getByRole('button', { name: 'Add 1 entry' }).click();
  await page.getByRole('button', { name: 'Spend', exact: true }).click();
  const table = page.getByRole('table', { name: 'Transactions' });
  await expect(table.getByText('MYSTERY')).toBeVisible();
  await expect(table.getByText('D4')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).first().click();
  await expect(table.getByText('D4')).toHaveCount(0);
});

test('with the model unreachable, Tell Pace still offers what it read itself', async ({ page }) => {
  await page.route('https://openrouter.ai/**', route => route.abort());
  const tell = await openTell(page);
  await tell.getByLabel('Message').fill('lunch 250, auto 80 yesterday');
  await tell.getByRole('button', { name: 'Read it' }).click();
  const review = page.getByRole('dialog', { name: 'Review 2 entries' });
  await expect(review.getByLabel(/^Description/).first()).toHaveValue('Lunch');
  await expect(review.getByLabel(/^Description/).last()).toHaveValue('Auto');
  await expect(page.getByText(/Showing what Pace read on its own/)).toBeVisible();
});

test('Ask Pace draws a breakdown, and a failed answer can be retried', async ({ page }) => {
  let calls = 0;
  await page.route('https://openrouter.ai/api/v1/chat/completions', route => {
    calls++;
    if (calls === 1) return route.fulfill({ status: 500, json: { error: { message: 'oops', code: 500 } } });
    const content = JSON.stringify({ reply: 'Here it is.', chart: { data: [{ name: 'Food', value: 1200 }, { name: 'Travel', value: 300 }] } });
    return route.fulfill({ json: { choices: [{ message: { content }, finish_reason: 'stop' }] } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Ask Pace' }).click();
  const ask = page.getByRole('dialog', { name: 'Ask Pace' });
  await ask.getByRole('button', { name: 'How am I doing this month?' }).click();
  await ask.getByRole('button', { name: 'Try again' }).click();
  await expect(ask.getByRole('list', { name: 'Breakdown' }).getByText('Travel')).toBeVisible();
  await expect(ask.getByText('How am I doing this month?')).toHaveCount(1);
});

test('an answer can be stopped', async ({ page }) => {
  await page.route('https://openrouter.ai/api/v1/chat/completions', () => {});
  await page.goto('/');
  await page.getByRole('button', { name: 'Ask Pace' }).click();
  const ask = page.getByRole('dialog', { name: 'Ask Pace' });
  await ask.getByRole('button', { name: 'Where could I cut back?' }).click();
  await ask.getByRole('button', { name: 'Stop answering' }).click();
  await expect(ask.getByText('Stopped.')).toBeVisible();
});

test.describe('voice', () => {
  const withDeepgram = (page: Page) => page.addInitScript(() => {
    localStorage.setItem('pace-ai', JSON.stringify({ openrouterKey: 'sk-or-test', deepgramKey: 'dg-test', voiceLanguage: 'en-IN' }));
  });
  const results = (transcript: string, is_final: boolean) => JSON.stringify({ type: 'Results', is_final, channel: { alternatives: [{ transcript }] } });

  test('Deepgram hears from the first moment and the words go to review', async ({ page }) => {
    await withDeepgram(page);
    let url = '';
    let audio = 0;
    await page.routeWebSocket(/api\.deepgram\.com/, ws => {
      url = ws.url();
      ws.onMessage(message => {
        if (typeof message !== 'string') {
          if (++audio === 1) ws.send(results('lunch two', false));
          if (audio === 3) ws.send(results('lunch 250', true));
        } else if (message.includes('CloseStream')) {
          ws.send(results('and auto 80.', true));
          void ws.close({ code: 1000 });
        }
      });
    });
    const tell = await openTell(page);
    await tell.getByRole('button', { name: 'Speak' }).click();
    await expect(tell.getByLabel('Message')).toHaveValue('lunch 250');
    await page.route('https://openrouter.ai/**', route => route.abort());
    await tell.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByRole('dialog', { name: 'Review 2 entries' })).toBeVisible();
    expect(url).toContain('model=nova-3');
    expect(url).toContain('language=en-IN');
  });

  test('a dropped connection keeps what was said', async ({ page }) => {
    await withDeepgram(page);
    await page.routeWebSocket(/api\.deepgram\.com/, ws => {
      ws.onMessage(() => {
        ws.send(results('petrol 500', true));
        void ws.close({ code: 1011, reason: 'timeout' });
      });
    });
    const tell = await openTell(page);
    await tell.getByRole('button', { name: 'Speak' }).click();
    await expect(tell.getByRole('alert')).toContainText('1011');
    await expect(tell.getByLabel('Message')).toHaveValue('petrol 500');
  });

  test('closing while the microphone is still opening leaves it off', async ({ page }) => {
    await withDeepgram(page);
    await page.addInitScript(() => {
      const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async constraints => {
        await new Promise(r => setTimeout(r, 600));
        const stream = await open(constraints);
        (window as unknown as { mic: MediaStream }).mic = stream;
        return stream;
      };
    });
    await page.routeWebSocket(/api\.deepgram\.com/, () => {});
    const tell = await openTell(page);
    await tell.getByRole('button', { name: 'Speak' }).click();
    await tell.getByRole('button', { name: 'Close' }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { mic?: MediaStream }).mic?.getTracks().map(t => t.readyState).join())).toBe('ended');
  });

  test('browser recognition carries on after a pause', async ({ page }) => {
    await page.addInitScript(() => {
      let round = 0;
      class Fake {
        onresult?: (e: object) => void; onend?: () => void; onerror?: (e: object) => void;
        start() {
          const phrase = ['lunch 250', 'auto 80'][round++];
          if (!phrase) return;
          setTimeout(() => {
            this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: phrase } }] });
            this.onend?.();
          }, 1100);
        }
        stop() { this.onend?.(); }
        abort() {}
      }
      Object.assign(window, { SpeechRecognition: Fake, webkitSpeechRecognition: Fake });
    });
    const tell = await openTell(page);
    await tell.getByRole('button', { name: 'Speak' }).click();
    await expect(tell.getByLabel('Message')).toHaveValue('lunch 250 auto 80');
  });
});

test('a double tap on Apply all applies each change once', async ({ page }) => {
  await mockOpenRouter(page, () => ({
    reply: 'Three goals.', actions: ['Bike', 'Trip', 'Phone'].map(name => ({ kind: 'add_goal', name, targetAmount: 100, deadline: '2030-01-01' })),
  }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Ask Pace' }).click();
  const ask = page.getByRole('dialog', { name: 'Ask Pace' });
  await ask.getByRole('button', { name: 'How am I doing this month?' }).click();
  await ask.getByRole('button', { name: 'Apply all 3' }).evaluate((el: HTMLElement) => { el.click(); el.click(); });
  await expect(ask.getByText('Done')).toHaveCount(3);
  await page.goto('/goals');
  await expect(page.getByText('Bike')).toHaveCount(1);
  await expect(page.getByText('Phone')).toHaveCount(1);
});
