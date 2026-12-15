import { expect, test, type Page } from '@playwright/test';

// Google is mocked: these check the app's side of the Gemini options.
const GOOGLE = 'https://generativelanguage.googleapis.com/v1beta';
const MODELS = {
  models: [
    { name: 'models/gemini-x-flash', displayName: 'Gemini X Flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-transcribe-live-1', supportedGenerationMethods: ['bidiGenerateContent'] },
    { name: 'models/gemini-decision-1', supportedGenerationMethods: ['decide'] },
    { name: 'models/gemini-4-live', supportedGenerationMethods: ['bidiGenerateContent'] },
    { name: 'models/text-embedding-9', supportedGenerationMethods: ['embedContent'] },
  ],
};

const settingsWith = (page: Page, ai: object) => page.addInitScript(stored => {
  localStorage.setItem('pace-ai', JSON.stringify(stored));
}, { openrouterKey: '', model: 'openrouter/free', visionModel: 'openrouter/free', deepgramKey: '', voiceLanguage: 'en', ...ai });

async function openTell(page: Page) {
  await page.goto('/');
  await page.getByRole('complementary', { name: 'Primary' }).getByRole('button', { name: 'Add' }).click();
  await page.getByRole('dialog', { name: 'Add expense' }).getByRole('button', { name: 'Paste SMS' }).click();
  return page.getByRole('dialog', { name: 'Tell Pace' });
}

test('a Google key is checked, and opens Gemini voice, models, quick checks and Talk', async ({ page }) => {
  await settingsWith(page, {});
  let key = '';
  await page.route(`${GOOGLE}/models?pageSize=1000`, route => {
    key = route.request().headers()['x-goog-api-key'];
    return route.fulfill({ json: MODELS });
  });
  await page.goto('/settings');
  const ai = page.getByRole('region', { name: 'AI' });
  await expect(ai.getByRole('region', { name: 'Models' })).toHaveCount(0);
  await expect(ai.getByRole('radio', { name: 'Gemini' })).toHaveCount(0);
  await ai.getByRole('button', { name: 'Add the Google AI Studio key' }).click();
  await ai.getByLabel('Paste your Google AI Studio key.').fill('AIza-test1234');
  await ai.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(ai.getByText('Saved. It works.')).toBeVisible();
  await expect(ai.getByText('•••• 1234')).toBeVisible();
  expect(key).toBe('AIza-test1234');
  await expect(ai.getByText(/Google may use what you send to improve its products/)).toBeVisible();

  // Google is the only key, so answers come from Google once a model is picked.
  const answers = ai.getByRole('combobox', { name: 'Model for answers' });
  await expect(answers.locator('option')).toHaveText(['Pick a Google model', 'Gemini X Flash']);
  await answers.selectOption('google:gemini-x-flash');
  await ai.getByRole('radiogroup', { name: 'Dictation' }).getByRole('radio', { name: 'Gemini' }).click();
  await ai.getByRole('radiogroup', { name: 'Pick the category' }).getByRole('radio', { name: 'On' }).click();
  await expect(ai.getByRole('combobox', { name: 'Talk voice' })).toHaveValue('Kore');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('pace-ai')!))).toMatchObject({
    geminiKey: 'AIza-test1234', voiceEngine: 'gemini', textProvider: 'google', geminiModel: 'gemini-x-flash', decideCategory: true, decideReceipt: false,
  });

  // Removing the key puts everything back.
  await ai.getByRole('button', { name: 'Remove the Google AI Studio key' }).click();
  await ai.getByRole('group', { name: 'Remove the Google AI Studio key?' }).getByRole('button', { name: 'Remove the Google AI Studio key' }).click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('pace-ai')!))).toMatchObject({ geminiKey: '', voiceEngine: 'browser', textProvider: 'openrouter', decideCategory: false });
  await expect(ai.getByRole('region', { name: 'Quick checks' })).toHaveCount(0);
});

test("a refused Google key isn't saved and shows Google's own words", async ({ page }) => {
  await settingsWith(page, {});
  await page.route(`${GOOGLE}/models?pageSize=1000`, route => route.fulfill({ status: 400, json: { error: { code: 400, message: 'API key not valid. Please pass a valid API key.' } } }));
  await page.goto('/settings');
  const ai = page.getByRole('region', { name: 'AI' });
  await ai.getByRole('button', { name: 'Add the Google AI Studio key' }).click();
  await ai.getByLabel('Paste your Google AI Studio key.').fill('AIza-wrong');
  await ai.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(ai.getByRole('alert')).toContainText('API key not valid');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('pace-ai')!).geminiKey ?? '')).toBe('');
});

test('Gemini Decision picks the category and no model is called', async ({ page }) => {
  await settingsWith(page, { geminiKey: 'AIza-test', decideCategory: true });
  let question: { criteria?: Record<string, string> } = {};
  await page.route(`${GOOGLE}/decisions`, route => {
    question = route.request().postDataJSON().questions.q;
    return route.fulfill({ json: { answers: { q: { choice: 'Food & Dining', confidence: 0.82 } } } });
  });
  await page.route('https://openrouter.ai/**', route => route.abort());
  const tell = await openTell(page);
  await tell.getByLabel('Message').fill('zorbix 120');
  await tell.getByRole('button', { name: 'Read it' }).click();
  const review = page.getByRole('dialog', { name: 'Review 1 entry' });
  await expect(review).toBeVisible();
  await expect(review.getByRole('combobox').filter({ hasText: 'Food & Dining' }).first()).toBeVisible();
  expect(Object.keys(question.criteria ?? {})).toContain('Food & Dining');
});

test('a used-up Decision limit is said where the entry is read', async ({ page }) => {
  await settingsWith(page, { geminiKey: 'AIza-test', decideCategory: true });
  await page.route(`${GOOGLE}/decisions`, route => route.fulfill({ status: 429, json: { error: { code: 429, message: 'Quota exceeded.' } } }));
  const tell = await openTell(page);
  await tell.getByLabel('Message').fill('zorbix 120');
  await tell.getByRole('button', { name: 'Read it' }).click();
  await expect(page.getByText(/Gemini Decision couldn't pick the category: Google's free limit/)).toBeVisible();
});

test('a photo that is not a receipt is not read, unless asked', async ({ page }) => {
  await settingsWith(page, { openrouterKey: 'sk-or-test', geminiKey: 'AIza-test', decideReceipt: true });
  let read = 0;
  await page.route(`${GOOGLE}/decisions`, route => route.fulfill({ json: { answers: { q: { noul: 0.05 } } } }));
  await page.route('https://openrouter.ai/api/v1/chat/completions', route => {
    read++;
    return route.fulfill({ json: { choices: [{ message: { content: JSON.stringify({ drafts: [{ amount: 640, type: 'expense', description: 'Cafe', dateISO: '', categoryId: null, confidence: 'low', sourceLine: '' }] }) }, finish_reason: 'stop' }] } });
  });
  const tell = await openTell(page);
  const chooser = page.waitForEvent('filechooser');
  await tell.getByRole('button', { name: 'Photo' }).click();
  await (await chooser).setFiles({ name: 'cat.png', mimeType: 'image/png', buffer: await page.screenshot() });
  await expect(tell.getByText("This doesn't look like a receipt, bill or payment screenshot, so it wasn't read.")).toBeVisible();
  expect(read).toBe(0);
  await tell.getByRole('button', { name: 'Read it anyway' }).click();
  await expect(page.getByRole('dialog', { name: 'Review 1 entry' })).toBeVisible();
  expect(read).toBe(1);
});
