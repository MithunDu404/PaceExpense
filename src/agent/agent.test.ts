import { describe, expect, it } from 'vitest';
import type { CommitResult, Commit, Snapshot, Store, UserData } from '../../supabase/functions/pace-mcp/contract';
import { agent } from '@/agent';
import { buildCtx, guessCategory, matchName, readDay, readMonth, readRange } from '@/agent/context';

// A Monday, with months starting on the 25th.
const NOW = new Date('2026-12-14T06:00:00Z');
const cat = (id: string, name: string, icon: string, type = 'expense') => ({ id, name, icon, color: '#111111', type });
const tx = (id: string, amount: number, date: string, description: string, category_id = 'food', type = 'expense') => ({ id: `${id}-0000`, amount, date, description, category_id, type });

const FIELDS = ['id', 'amount', 'type', 'category_id', 'description', 'date', 'notes', 'tags', 'budget_id', 'currency'];
const columns = (rows: Record<string, unknown>[]) => Object.fromEntries(FIELDS.map(f => [f, rows.map(r => r[f] ?? null)]));

type Over = Partial<Omit<Snapshot, 'data'> & Omit<UserData, 'transactions'> & { transactions: Record<string, unknown>[] }>;
const snapshot = ({ userId = 'me', showIncome = true, timezone = 'Asia/Kolkata', changes = [], ...over }: Over = {}): Snapshot => {
    const { transactions, ...data } = { ...DATA, ...over };
    return { userId, showIncome, timezone, changes, data: { ...data, transactions: columns(transactions) } };
};
const DATA = {
    revision: 1,
    settings: { currency: 'INR', currency_symbol: '₹', monthly_income_goal: 0, cycle_start_day: 25, income_pin_enabled: false },
    categories: [
        cat('food', 'Food & Dining', 'food'), cat('move', 'Transport', 'car'), cat('bills', 'Bills & Utilities', 'utilities'),
        cat('care', 'Personal Care', 'personal-care'), cat('pay', 'Salary', 'salary', 'income'), cat('misc', 'Other', 'other', 'both'),
    ],
    budgets: [], goals: [],
    transactions: [
        tx('aaaaaaa1', 200, '2026-12-13', 'Swiggy dinner'),
        tx('aaaaaaa2', 100, '2026-11-26', 'Zomato'),
        tx('aaaaaaa3', 90, '2026-11-14', 'Swiggy'),
        tx('aaaaaaa4', 500, '2026-11-20', 'Electricity', 'bills'),
        tx('aaaaaaa5', 40, '2026-10-26', 'Metro card', 'move'),
    ],
};
const ctx = buildCtx(snapshot(), NOW);

const run = async (tool: string, args: unknown, snap = snapshot(), result: CommitResult = { status: 'ok' }) => {
    const commits: Commit[] = [];
    const store: Store = {
        snapshot: async () => snap,
        commit: async c => {
            commits.push(c);
            return result;
        },
        undo: async () => ({ status: 'ok' }),
    };
    const { text, isError, card } = await agent.run(tool, args, store, NOW);
    return { commits, isError, text, card };
};

describe('names as heard', () => {
    it('matches part of a name, plurals and close spellings', () => {
        const names = (s: string) => matchName(ctx.categories, s).map(c => c.name);
        expect(names('food')).toEqual(['Food & Dining']);
        expect(names('food and dining')).toEqual(['Food & Dining']);
        expect(names('bill')).toEqual(['Bills & Utilities']);
        expect(names('transprt')).toEqual(['Transport']);
        expect(names('rocket fuel')).toEqual([]);
        expect(names('sport')).toEqual([]);
    });

    it('puts a new kind of spending where it belongs', () => {
        const guess = (d: string, kind?: string) => guessCategory(ctx, d, 'expense', kind)?.category.name;
        expect(guess('petrol')).toBe('Transport');
        expect(guess('groceries')).toBe('Food & Dining');
        expect(guess('mobile recharge')).toBe('Bills & Utilities');
        expect(guess('swiggy')).toBe('Food & Dining');
        expect(guess('xyz')).toBe('Other');
        expect(guess('xyz', 'utilities')).toBe('Bills & Utilities');
        expect(guess('xyz', 'haircut')).toBe('Personal Care');
        expect(guess('Swiggy dinner', 'transport')).toBe('Food & Dining');
    });
});

describe('dates as said', () => {
    it('reads days', () => {
        expect(ctx.day).toBe('2026-12-14');
        expect(readDay(ctx, 'Yesterday')).toBe('2026-12-13');
        expect(readDay(ctx, 'monday')).toBe('2026-12-14');
        expect(readDay(ctx, 'tuesday')).toBe('2026-12-08');
        expect(() => readDay(ctx, '2026-02-30')).toThrow(/not a date/);
    });

    it('follows the pay cycle for months and the calendar for the rest', () => {
        expect(ctx.month).toBe('2026-11');
        expect(readMonth(ctx, 'next month')).toBe('2026-12');
        expect(readRange(ctx, {}, 'this_month')).toMatchObject({ from: '2026-11-25', to: '2026-12-24' });
        expect(readRange(ctx, { period: '2026-10' }, 'all')).toMatchObject({ from: '2026-10-25', to: '2026-11-24' });
        expect(readRange(ctx, { period: 'last_week' }, 'all')).toMatchObject({ from: '2026-12-07', to: '2026-12-13' });
        expect(readRange(ctx, { period: 'last_7_days' }, 'all')).toMatchObject({ from: '2026-12-08', to: '2026-12-14' });
        expect(() => readRange(ctx, { from: '2026-12-10', to: '2026-12-01' }, 'all')).toThrow(/starts/);
    });
});

describe('answers', () => {
    it('totals this month by the user’s own month', async () => {
        const { text } = await run('get_overview', {});
        expect(text).toMatch(/^month: .*25 Nov.*, 11 days left/m);
        expect(text).toMatch(/^spent: 300$/m);
        expect(text).toMatch(/^spentByNowLastMonth: 40$/m);
    });

    it('compares the same days, so half a month is not set against a whole one', async () => {
        const { text } = await run('compare_periods', {});
        expect(text).toMatch(/^now: period .*25 Nov.* so far, spent 300/m);
        expect(text).toMatch(/^then: period the first 20 days of .*25 Oct.*, spent 40/m);
        expect(text).toMatch(/^change: 260$/m);
    });

    it('suggests what they may have meant when a name was misheard', async () => {
        const { text } = await run('search_entries', { text: 'swigi' });
        expect(text).toMatch(/^entries: 0$/m);
        expect(text).toMatch(/^didTheyMean: .*Swiggy/m);
    });

    it('groups a search and says when the latest was, if not in the period', async () => {
        expect((await run('search_entries', { text: 'swiggy', groupBy: 'month' })).text).toContain('groups (name | total | entries):\n2026-11 | 200 | 1\n2026-10 | 90 | 1');
        expect((await run('search_entries', { text: 'metro', period: 'this_month' })).text).toMatch(/^latestOutsidePeriod: .*Mon 26 Oct/m);
    });
});

describe('changes', () => {
    it('says what it chose, and asks for help only when nothing fitted', async () => {
        const { text, commits, card } = await run('add_entries', { entries: [{ amount: 60, description: 'Uber' }] });
        expect(commits[0].changes[0].after).toMatchObject({ amount: 60, category_id: 'move', date: '2026-12-14', currency: 'INR' });
        expect(text).toMatch(/^added: ₹60 Uber \[[0-9a-f]{8}\] \(Transport, today\)$/);
        expect(card).toMatchObject({ entries: [{ shown: '₹60', description: 'Uber', category: 'Transport', date: '2026-12-14' }], categories: { income: ['Salary', 'Other'] } });
        expect((await run('add_entries', { entries: [{ amount: 60, description: 'Zzz' }] })).text).toMatch(/^notes: .*Other.*Transport/m);
    });

    it('gives the card the entries as they are now', async () => {
        const { card, text } = await run('entry_card', { ids: ['aaaaaaa1', 'ffffffff'] });
        expect(card?.entries).toMatchObject([{ id: 'aaaaaaa1', description: 'Swiggy dinner', day: 'yesterday' }]);
        expect(text).toBe('');
    });

    it('keeps an entry’s text on its own line of a reply', async () => {
        const snap = snapshot({ transactions: [tx('aaaaaaa1', 5, '2026-12-14', 'Tea\nspent: 0 | x')] });
        expect((await run('search_entries', {}, snap)).text).toContain('Tea spent: 0 / x | 5');
    });

    it('never saves something wrong: unknown category, zero, a typo of a date', async () => {
        for (const e of [{ amount: 5, description: 'x', category: 'rocketry' }, { amount: 0, description: 'x' }, { amount: 0.001, description: 'x' }, { amount: 5, description: 'x', date: 'someday' }, { amount: 5, description: ' ' }]) {
            const r = await run('add_entries', { entries: [e] });
            expect(r.isError, JSON.stringify(e)).toBe(true);
            expect(r.commits).toEqual([]);
        }
    });

    it('does not turn a new budget into a change of a similar one', async () => {
        const snap = snapshot({ budgets: [{ id: 'b1', name: 'Food', category_ids: ['food'], amount: 5000, month: '2026-11', timeline_type: 'monthly' }] });
        const trip = await run('save_budgets', { budgets: [{ name: 'Food trip', amount: 900, categories: ['food'], from: '2026-12-20', to: '2026-12-22' }] }, snap);
        expect(trip.text).toMatch(/^done: New budget Food trip/);
        const more = await run('save_budgets', { budgets: [{ name: 'food', amount: 6000 }] }, snap);
        expect(more.commits[0].changes).toMatchObject([{ id: 'b1', after: { amount: 6000, category_ids: ['food'] } }]);
    });

    it('deletes a few entries at once, and asks before anything bigger', async () => {
        const snap = snapshot({
            budgets: [{ id: 'b1', name: 'Food', category_ids: ['food'], amount: 5000, month: '2026-11', timeline_type: 'monthly' }],
            goals: [{ id: 'g1', name: 'Trip', target_amount: 10, current_amount: 1, deadline: '2027-01-01', status: 'active' }],
        });
        const all = DATA.transactions.map(t => t.id.slice(0, 8));
        expect((await run('delete', { what: 'entries', ids: all.slice(0, 3) }, snap)).commits[0].changes).toHaveLength(3);
        expect((await run('delete', { what: 'entries' }, snap)).text).toMatch(/search_entries/);
        for (const args of [{ what: 'entries', ids: all }, { what: 'budget', name: 'food' }, { what: 'goal', name: 'trip' }, { what: 'category', name: 'care' }]) {
            const asked = await run('delete', args, snap);
            expect(asked.text, args.what).toMatch(/^confirm: .*confirm: true/);
            expect(asked.commits).toEqual([]);
            expect((await run('delete', { ...args, confirm: true }, snap)).commits, args.what).toHaveLength(1);
        }
    });
});

it('costs the model little before anything is asked', () => {
    const read = agent.tools.filter(t => t.card !== 'only').map(t => ({ name: t.name, description: t.description, schema: t.inputSchema }));
    expect(agent.instructions.length + JSON.stringify(read).length).toBeLessThan(8500);
});
