// Screenshots of the real app for the landing page.
// Start the offline dev server first (npm run dev), then:
//   node landing/tools/capture.mjs http://localhost:5173
// It fills a fresh browser profile with sample data (the same each run), writes PNGs to landing/tools/out/
// and the same entries to landing/js/entries.js, so the page's live demos and its screenshots agree.
// `dark` or `light` as a second argument shoots one theme only (the two can run side by side).
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const base = process.argv[2] ?? 'http://localhost:5173';
// The page's figures are written for this day of the sample data.
const SAMPLE_DAY = new Date('2026-12-16T11:00:00');
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out');
await mkdir(out, { recursive: true });

async function seed(page) {
    return page.evaluate(async () => {
        const { restoreUserData } = await import('/src/shared/data/local.ts');
        const { DEFAULT_CATEGORIES } = await import('/src/shared/data/types.ts');
        // The oldest month draws from its own stream, so adding it doesn't change the later months.
        const seq = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
        const recent = seq(7), oldest = seq(11);
        let inOldest = true;
        const rnd = () => (inOldest ? oldest() : recent());
        const pick = a => a[Math.floor(rnd() * a.length)];
        const cats = DEFAULT_CATEGORIES.map((c, i) => ({ ...c, id: 'c' + i }));
        const C = Object.fromEntries(cats.map(c => [c.name, c.id]));
        const tx = [];
        let n = 0;
        const add = (date, amount, cat, description, type = 'expense') =>
            tx.push({ id: 't' + n++, amount: Math.round(amount), type, categoryId: C[cat], description, date, currency: 'INR' });
        const pad = x => String(x).padStart(2, '0');
        const today = new Date();
        const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
        const start = new Date(end.getFullYear(), end.getMonth() - 5, 1);
        const oldestMonth = start.getMonth();
        for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
            const iso = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
            inOldest = d.getMonth() === oldestMonth;
            const day = d.getDate(), wd = d.getDay();
            if (day === 1) add(iso, 68000, 'Salary', 'Salary · Northwind Labs', 'income');
            if (day === 3) add(iso, 16500, 'Rent & Housing', 'Rent, Indiranagar flat');
            if (day === 5) add(iso, 649, 'Entertainment', 'Netflix');
            if (day === 7) add(iso, 299, 'Bills & Utilities', 'Jio recharge');
            if (day === 12) add(iso, 1180 + rnd() * 600, 'Bills & Utilities', 'BESCOM electricity');
            if (day === 15) add(iso, 1499, 'Health & Medical', 'Cult.fit membership');
            if (day === 20 && d.getMonth() % 2 === 0) add(iso, 12000 + Math.round(rnd() * 6) * 1000, 'Freelance', 'Logo project, Kavya Studio', 'income');
            if (rnd() < 0.85) add(iso, pick([20, 30, 40, 40, 60]), 'Food & Dining', pick(['Chai', 'Chai and bun', 'Filter coffee']));
            if (wd >= 1 && wd <= 5 && rnd() < 0.7) add(iso, pick([60, 80, 110, 140, 180]), 'Transport', pick(['Auto to office', 'Metro card top-up', 'Rapido bike', 'Auto']));
            if (rnd() < 0.45) add(iso, 180 + rnd() * 420, 'Food & Dining', pick(['Swiggy dinner', 'Zomato lunch', 'Meghana biryani', 'Dosa at CTR']));
            if (rnd() < 0.22) add(iso, 400 + rnd() * 1400, 'Food & Dining', pick(['BigBasket groceries', 'Blinkit order', 'Zepto groceries', 'Vegetables, market']));
            if ((wd === 0 || wd === 6) && rnd() < 0.5) add(iso, 300 + rnd() * 900, 'Entertainment', pick(['PVR, two tickets', 'Bowling with Arjun', 'Toit with friends', 'Concert pass']));
            if (rnd() < 0.08) add(iso, 600 + rnd() * 2600, 'Shopping', pick(['Amazon order', 'Decathlon shoes', 'Uniqlo shirt', 'Myntra']));
            if (rnd() < 0.05) add(iso, 120 + rnd() * 500, 'Health & Medical', pick(['Apollo pharmacy', 'Doctor visit']));
            if (rnd() < 0.04) add(iso, 250 + rnd() * 300, 'Personal Care', pick(['Haircut', 'Salon']));
            if (rnd() < 0.05) add(iso, 220 + rnd() * 380, 'Transport', pick(['Uber to airport', 'Uber home late', 'Ola']));
        }
        const months = [...Array(6)].map((_, i) => {
            const m = new Date(end.getFullYear(), end.getMonth() - 5 + i, 1);
            return `${m.getFullYear()}-${pad(m.getMonth() + 1)}`;
        });
        add(`${months[4]}-22`, 7800, 'Travel', 'Flights to Goa, Indigo');
        const budgets = months.flatMap(m => [
            { id: 'b-ev-' + m, name: 'Everyday', categoryIds: [C['Food & Dining'], C['Transport'], C['Personal Care']], amount: 18000, month: m, timelineType: 'monthly' },
            { id: 'b-fun-' + m, name: 'Going out', categoryIds: [C['Entertainment'], C['Shopping']], amount: 6000, month: m, timelineType: 'monthly' },
            { id: 'b-bills-' + m, name: 'Bills', categoryIds: [C['Bills & Utilities'], C['Health & Medical']], amount: 3500, month: m, timelineType: 'monthly' },
        ]);
        const goals = [
            { id: 'g1', name: 'Goa trip', targetAmount: 30000, currentAmount: 21500, deadline: `${end.getFullYear() + 1}-01-20`, status: 'active', createdAt: start.toISOString(), updatedAt: start.toISOString() },
            { id: 'g2', name: 'Emergency fund', targetAmount: 150000, currentAmount: 96000, deadline: `${end.getFullYear() + 1}-06-30`, status: 'active', createdAt: start.toISOString(), updatedAt: start.toISOString() },
        ];
        tx.sort((a, b) => b.date.localeCompare(a.date));
        await restoreUserData('local-user', {
            transactions: tx, categories: cats, budgets, goals,
            settings: { currency: 'INR', currencySymbol: '₹', theme: 'dark', monthlyIncomeGoal: 0, incomePinEnabled: false, incomePinHash: null, cycleStartDay: 1 },
        });
        localStorage.setItem('pace-last-backup', JSON.stringify({ at: new Date().toISOString(), fingerprint: 'sample' }));
        const nameOf = Object.fromEntries(cats.map(c => [c.id, c.name]));
        return tx.map(t => [t.date, t.type === 'income' ? -t.amount : t.amount, nameOf[t.categoryId], t.description]);
    });
}

async function writeEntries(rows) {
    const cats = [...new Set(rows.map(r => r[2]))], names = [...new Set(rows.map(r => r[3]))];
    const lines = rows.toReversed().map(([date, amount, cat, name]) => `['${date}',${amount},${cats.indexOf(cat)},${names.indexOf(name)}]`);
    await writeFile(path.join(out, '..', '..', 'js', 'entries.js'), `// Written by tools/capture.mjs: the sample entries behind the screenshots.
const CATEGORIES = ${JSON.stringify(cats)};
const NAMES = ${JSON.stringify(names)};
// date, amount (income is negative), category, name
const ROWS = [
${lines.join(',\n')},
];
export const ENTRIES = ROWS.map(([date, amount, cat, name]) => ({ date, amount: Math.abs(amount), income: amount < 0, category: CATEGORIES[cat], name: NAMES[name] }));
`);
}

const browser = await chromium.launch();

// iPhone 14-size screen (390 x 844) with what iOS draws over an installed app: the status bar
// with the Dynamic Island, and the home indicator. The app starts below the status bar.
const STATUS = 50;
function deviceChrome(status) {
    const css = `
        html { padding-top: ${status}px !important; background: var(--color-canvas); scrollbar-width: none; }
        header.sticky { top: ${status}px !important; }
        .safe-bottom { padding-bottom: 30px !important; }
        :root { --bottom-nav-clearance: calc(5.75rem + 14px) !important; }
        #ios-status { position: fixed; inset: 0 0 auto; height: ${status}px; z-index: 35; display: flex; justify-content: space-between; align-items: center; padding: 4px 0 0; background: var(--color-canvas); color: var(--color-ink); pointer-events: none; }
        #ios-status > span { flex: 1; display: flex; justify-content: center; align-items: center; gap: 6px; }
        #ios-status time { font: 600 16.5px/1 "IBM Plex Sans Variable", system-ui, sans-serif; letter-spacing: -0.01em; padding-left: 10px; }
        #ios-status svg { display: block; fill: currentColor; }
        #ios-island { position: fixed; top: 11px; left: 50%; width: 122px; height: 36px; margin-left: -61px; border-radius: 18px; background: #000; z-index: 2147483647; pointer-events: none; }
        #ios-home { position: fixed; bottom: 8px; left: 50%; width: 134px; height: 5px; margin-left: -67px; border-radius: 3px; background: var(--color-ink); z-index: 2147483647; pointer-events: none; }`;
    const html = `
        <div id="ios-status"><span><time>9:41</time></span><i style="width:122px"></i><span style="padding-right:8px">
            <svg width="18" height="12" viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg>
            <svg width="16" height="12" viewBox="0 0 16 12"><path d="M8 2.4c2.3 0 4.4.9 6 2.4l1.2-1.3A10.4 10.4 0 0 0 8 .6 10.4 10.4 0 0 0 .8 3.5L2 4.8a8.6 8.6 0 0 1 6-2.4Zm0 3.6c1.3 0 2.5.5 3.4 1.3l1.2-1.3A6.7 6.7 0 0 0 8 4.2a6.7 6.7 0 0 0-4.6 1.8l1.2 1.3c.9-.8 2.1-1.3 3.4-1.3Zm0 3.5c-.6 0-1.1.2-1.5.6L8 11.8l1.5-1.7c-.4-.4-.9-.6-1.5-.6Z"/></svg>
            <svg width="27" height="13" viewBox="0 0 27 13"><rect x="0.5" y="0.5" width="23" height="12" rx="3.8" fill="none" stroke="currentColor" opacity="0.4"/><rect x="2.5" y="2.5" width="19" height="8" rx="2.2"/><path d="M25 4.5v4c.8-.3 1.4-1.1 1.4-2s-.6-1.7-1.4-2Z" opacity="0.45"/></svg>
        </span></div><div id="ios-island"></div><div id="ios-home"></div>`;
    return { css, html };
}

async function shoot(theme, viewport, list, { phone = false, scale = 3 } = {}) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: scale, colorScheme: theme, reducedMotion: 'reduce' });
    await context.addInitScript(({ css, html, phone }) => {
        document.addEventListener('DOMContentLoaded', () => {
            const style = document.createElement('style');
            style.textContent = phone ? css : 'html { scrollbar-width: none; }';
            document.head.appendChild(style);
            if (phone) document.body.insertAdjacentHTML('beforeend', html);
        });
    }, { ...deviceChrome(STATUS), phone });
    await context.clock.setFixedTime(SAMPLE_DAY);
    const page = await context.newPage();
    await page.goto(base);
    await page.waitForLoadState('networkidle');
    const rows = await seed(page);
    if (phone && theme === 'dark') await writeEntries(rows);
    await page.evaluate(t => localStorage.setItem('pace-theme', t), theme);
    for (const [name, run] of list) {
        await run(page);
        await page.waitForTimeout(700);
        await page.screenshot({ path: path.join(out, `${name}.png`) });
        console.log('wrote', name);
    }
    await context.close();
}

const go = p => async page => {
    await page.goto(base + p);
    await page.waitForLoadState('networkidle');
};
const phone = { width: 390, height: 844 };

for (const theme of process.argv[3] ? [process.argv[3]] : ['dark', 'light']) {
    await shoot(theme, phone, [
        [`home-${theme}`, go('/')],
        [`home-budgets-${theme}`, async page => { await page.mouse.wheel(0, 760); }],
        [`spend-${theme}`, go('/transactions')],
        [`plan-${theme}`, go('/budgets')],
        [`goals-${theme}`, go('/goals')],
        [`insights-${theme}`, go('/analytics')],
        [`insights-more-${theme}`, async page => { await page.mouse.wheel(0, 700); }],
        [`add-${theme}`, async page => {
            await go('/')(page);
            await page.keyboard.press('n');
            await page.waitForTimeout(500);
            await page.keyboard.type('240');
        }],
        [`hidden-${theme}`, async page => {
            await go('/')(page);
            await page.getByRole('button', { name: 'Hide amounts' }).first().click();
        }],
    ], { phone: true });
    await shoot(theme, { width: 1440, height: 900 }, [
        [`desk-home-${theme}`, go('/')],
        [`desk-insights-${theme}`, go('/analytics')],
        [`desk-plan-${theme}`, go('/budgets')],
    ], { scale: 2 });
}
await browser.close();
