import { describe, expect, it, vi } from 'vitest';
import type { AppSettings, Budget, Category, Goal, Transaction } from '@/shared/types';
import { buildContext, Refs, runLookup, type FinanceData } from '@/features/assistant/context';
import { actionSchema, apply, propose, type Store } from '@/features/assistant/actions';

const settings: AppSettings = { currency: 'INR', currencySymbol: '₹', theme: 'dark', monthlyIncomeGoal: 80000, incomePinEnabled: false, incomePinHash: null, cycleStartDay: 1 };
const categories: Category[] = [
    { id: 'food', name: 'Food', icon: 'food', color: '#000', type: 'expense' },
    { id: 'travel', name: 'Travel', icon: 'travel', color: '#000', type: 'expense' },
    { id: 'salary', name: 'Salary', icon: 'salary', color: '#000', type: 'income' },
];
const tx = (id: string, date: string, amount: number, description: string, categoryId = 'food', type: Transaction['type'] = 'expense'): Transaction =>
    ({ id, date, amount, description, categoryId, type });
const transactions = [
    tx('a', '2026-12-09', 250.1, 'Swiggy dinner'),
    tx('b', '2026-12-05', 120.2, 'Uber to office', 'travel'),
    tx('c', '2026-12-01', 90000, 'December salary', 'salary', 'income'),
    tx('d', '2026-11-20', 400, 'Swiggy lunch'),
];
const data = (incomeHidden = false): FinanceData => ({ transactions, categories, budgets: [], goals: [], settings, incomeHidden });
const today = new Date(2026, 11, 11);

describe('assistant context', () => {
    it('totals a lookup exactly, over every month', () => {
        const refs = new Refs();
        const r = runLookup({ type: 'expense', text: 'swiggy', categoryId: null, from: '2026-11-01', to: '2026-12-31', list: true }, data(), refs);
        expect(r).toMatchObject({ count: 2, total: 650.1 });
        expect('byMonth' in r && r.byMonth).toEqual([{ month: '2026-11', total: 400 }, { month: '2026-12', total: 250.1 }]);
        expect('items' in r && r.items?.map(i => refs.id(i.ref))).toEqual(['a', 'd']);
    });

    it('keeps income out while it is locked', () => {
        expect(runLookup({ type: 'income', text: null, categoryId: null, from: '2026-01-01', to: '2026-12-31', list: false }, data(true), new Refs())).toHaveProperty('error');
        const all = runLookup({ type: null, text: null, categoryId: null, from: '2026-01-01', to: '2026-12-31', list: true }, data(true), new Refs());
        expect('count' in all && all.count).toBe(3);
        const json = JSON.stringify(buildContext(data(true), today, new Refs()));
        expect(json).not.toContain('90000');
        expect(json).not.toContain('monthlyIncomeGoal');
        expect(JSON.stringify(buildContext(data(false), today, new Refs()))).toContain('90000');
    });

    it('gives this month and its spend by category', () => {
        const ctx = buildContext(data(), today, new Refs());
        expect(ctx.thisMonth).toMatchObject({ key: '2026-12', day: 11, days: 31 });
        expect(ctx.spendByCategory.thisMonth).toEqual([{ categoryId: 'food', name: 'Food', spent: 250.1 }, { categoryId: 'travel', name: 'Travel', spent: 120.2 }]);
        expect(ctx.recent[0]).toMatchObject({ ref: 't1', desc: 'Swiggy dinner', category: 'Food' });
    });
});

function makeStore(overrides: Partial<Store> = {}): Store {
    const ok = vi.fn(async () => true);
    return {
        transactions, categories, budgets: [] as Budget[], goals: [] as Goal[], incomeHidden: false,
        addTransaction: ok, updateTransaction: vi.fn(async () => true), deleteTransaction: vi.fn(async () => true),
        saveBudget: vi.fn(async () => true), deleteBudget: vi.fn(async () => true), saveGoal: vi.fn(async () => true),
        deleteGoal: vi.fn(async () => true), addCategory: vi.fn(async () => true), deleteCategory: vi.fn(async () => true),
        ...overrides,
    };
}
const fmt = (n: number) => `₹${n}`;

describe('assistant actions', () => {
    it('flags actions it cannot apply', () => {
        const store = makeStore();
        const refs = new Refs();
        expect(propose({ kind: 'add_transaction', type: 'expense', amount: 300, description: 'Lunch', categoryId: 'nope', date: '2026-12-11' }, store, refs, fmt).problem).toMatch(/category/);
        expect(propose({ kind: 'delete_transaction', ref: 't9' }, store, refs, fmt).problem).toMatch(/not found/);
        expect(propose({ kind: 'add_transaction', type: 'income', amount: 5, description: 'x', categoryId: 'salary', date: '2026-12-11' }, makeStore({ incomeHidden: true }), refs, fmt).problem).toMatch(/locked/);
        expect(propose({ kind: 'add_category', name: 'food', type: 'expense', color: null }, store, refs, fmt).problem).toMatch(/exists/);
        expect(propose({ kind: 'set_budget', budgetId: null, name: 'Trip', amount: 5000, categoryIds: ['travel'], month: null, startDate: '2026-12-20', endDate: '2026-12-10' }, store, refs, fmt).problem).toMatch(/dates/);
    });

    it('applies an update through the app and undoes it back', async () => {
        const store = makeStore();
        const refs = new Refs();
        refs.ref('a');
        const p = propose({ kind: 'update_transaction', ref: 't1', amount: null, description: null, categoryId: 'travel', date: null }, store, refs, fmt);
        expect(p).toMatchObject({ problem: null, targetId: 'a', detail: 'category → Travel' });
        const undo = await apply(p, store);
        expect(store.updateTransaction).toHaveBeenCalledWith(expect.objectContaining({ id: 'a', categoryId: 'travel', amount: 250.1 }), { quiet: true });
        await undo!();
        expect(store.updateTransaction).toHaveBeenLastCalledWith(transactions[0], { quiet: true });
    });

    it('adds a monthly budget quietly and undoes by deleting it', async () => {
        const store = makeStore();
        const p = propose({ kind: 'set_budget', budgetId: null, name: 'Food', amount: 6000.004, categoryIds: ['food'], month: '2026-12', startDate: null, endDate: null }, store, new Refs(), fmt);
        expect(p).toMatchObject({ problem: null, detail: 'December 2026 · Food' });
        const undo = await apply(p, store);
        const saved = vi.mocked(store.saveBudget).mock.calls[0];
        expect(saved[0]).toMatchObject({ name: 'Food', amount: 6000, timelineType: 'monthly', month: '2026-12', categoryIds: ['food'] });
        expect(saved[1]).toEqual({ quiet: true });
        await undo!();
        expect(store.deleteBudget).toHaveBeenCalledWith(saved[0].id);
    });

    it('undoing a budget delete gives its entries back to it', async () => {
        const budget: Budget = { id: 'b1', name: 'Food', amount: 100, categoryIds: ['food'], timelineType: 'monthly', month: '2026-12' };
        const pinned = { ...transactions[1], budgetId: 'b1' };
        const store = makeStore({ budgets: [budget], transactions: [transactions[0], pinned] });
        const undo = await apply(propose({ kind: 'delete_budget', budgetId: 'b1' }, store, new Refs(), fmt), store);
        expect(await undo!()).toBe(true);
        expect(store.saveBudget).toHaveBeenCalledWith(budget, { quiet: true });
        expect(vi.mocked(store.updateTransaction).mock.calls).toEqual([[pinned, { quiet: true }]]);
    });

    it('keeps a budget’s categories when only its amount changes', async () => {
        const budget: Budget = { id: 'b1', name: 'Food', amount: 100, categoryIds: ['food'], timelineType: 'monthly', month: '2026-12' };
        const store = makeStore({ budgets: [budget] });
        const p = propose({ kind: 'set_budget', budgetId: 'b1', name: 'Food', amount: 200, categoryIds: [], month: null, startDate: null, endDate: null }, store, new Refs(), fmt);
        expect(p.detail).toMatch(/Food/);
        await apply(p, store);
        expect(store.saveBudget).toHaveBeenCalledWith(expect.objectContaining({ id: 'b1', amount: 200, categoryIds: ['food'] }), { quiet: true });
    });

    it('reports a failed mutation with no undo', async () => {
        const store = makeStore({ addTransaction: vi.fn(async () => false) });
        const p = propose({ kind: 'add_transaction', type: 'expense', amount: 300, description: 'Lunch', categoryId: 'food', date: '2026-12-11' }, store, new Refs(), fmt);
        expect(await apply(p, store)).toBeNull();
    });

    it('adds to a goal and completes it at the target', async () => {
        const goal: Goal = { id: 'g', name: 'Bike', targetAmount: 1000, currentAmount: 900.5, deadline: '2027-03-01', status: 'active', createdAt: '', updatedAt: '' };
        const store = makeStore({ goals: [goal] });
        await apply(propose({ kind: 'update_goal', goalId: 'g', name: null, targetAmount: null, deadline: null, addAmount: 99.5 }, store, new Refs(), fmt), store);
        expect(store.saveGoal).toHaveBeenCalledWith(expect.objectContaining({ currentAmount: 1000, status: 'completed' }));
    });

    it('lets an entry use a category created in the same reply, once it exists', async () => {
        const store = makeStore();
        const p = propose({ kind: 'add_transaction', type: 'expense', amount: 500, description: 'Dog food', categoryId: 'Pets', date: '2026-12-11' }, store, new Refs(), fmt, ['Pets']);
        expect(p).toMatchObject({ problem: null, detail: 'Dog food · Pets · 11 Dec 2026' });
        expect(await apply(p, store)).toBeNull();
        const after = makeStore({ categories: [...categories, { id: 'p1', name: 'Pets', icon: 'other', color: '#000', type: 'expense' }] });
        expect(await apply(p, after)).not.toBeNull();
        expect(after.addTransaction).toHaveBeenCalledWith(expect.objectContaining({ categoryId: 'p1' }), { quiet: true });
    });

    it('refuses spending filed under an income category', () => {
        expect(propose({ kind: 'add_transaction', type: 'expense', amount: 5, description: 'x', categoryId: 'salary', date: '2026-12-11' }, makeStore(), new Refs(), fmt).problem).toMatch(/income category/);
    });

    it('keeps a budget\'s own dates when only its amount changes', async () => {
        const trip: Budget = { id: 'b', name: 'Trip', amount: 100, categoryIds: ['travel'], timelineType: 'custom', month: '2026-12', startDate: '2026-12-01', endDate: '2026-12-20' };
        const store = makeStore({ budgets: [trip] });
        const p = propose({ kind: 'set_budget', budgetId: 'b', name: 'Trip', amount: 200, categoryIds: ['Travel'], month: null, startDate: null, endDate: null }, store, new Refs(), fmt);
        expect(p.problem).toBeNull();
        await apply(p, store);
        expect(store.saveBudget).toHaveBeenCalledWith({ ...trip, amount: 200 }, { quiet: true });
    });

    it('checks goal changes before offering them', async () => {
        const goal: Goal = { id: 'g', name: 'Bike', targetAmount: 1000, currentAmount: 300, deadline: '2027-01-01', status: 'active', createdAt: '', updatedAt: '' };
        const store = makeStore({ goals: [goal] });
        const change = (patch: object) => propose(actionSchema.parse({ kind: 'update_goal', goalId: 'g', ...patch }), store, new Refs(), fmt);
        expect(change({ addAmount: -500 }).problem).toMatch(/Only .*300/);
        expect(change({ targetAmount: 0 }).problem).toMatch(/above zero/);
        expect(change({ name: ' ' }).problem).toMatch(/empty/);
        expect(change({ deadline: 'soon' }).problem).toMatch(/deadline/);
        expect(change({ addAmount: -100 })).toMatchObject({ problem: null, detail: expect.stringMatching(/^take out/) });
    });
});
