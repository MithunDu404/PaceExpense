import { describe, expect, it } from 'vitest';
import { resolveTransactionBudget, swapCategory } from '@/shared/lib/budgets';
import type { Budget, Transaction } from '@/shared/types';

const food = 'cat-food';
const travel = 'cat-travel';

function budget(overrides: Partial<Budget>): Budget {
    return {
        id: 'b',
        name: 'Budget',
        categoryIds: [food],
        amount: 1000,
        month: '2026-12',
        timelineType: 'monthly',
        ...overrides,
    };
}

function tx(overrides: Partial<Transaction>): Transaction {
    return {
        id: 't',
        amount: 100,
        type: 'expense',
        categoryId: food,
        description: 'lunch',
        date: '2026-12-10',
        ...overrides,
    };
}

describe('resolveTransactionBudget', () => {
    it('lets an explicit budgetId win over category matching', () => {
        expect(resolveTransactionBudget(tx({ budgetId: 'manual' }), [budget({ id: 'auto' })], 1)).toBe('manual');
    });

    it('matches a monthly budget by category and month', () => {
        expect(resolveTransactionBudget(tx({}), [budget({ id: 'dec' })], 1)).toBe('dec');
        expect(resolveTransactionBudget(tx({ date: '2026-11-30' }), [budget({ id: 'dec' })], 1)).toBeUndefined();
    });

    it('includes both ends of a custom range', () => {
        const trip = budget({ id: 'trip', categoryIds: [travel], timelineType: 'custom', startDate: '2026-12-05', endDate: '2026-12-12' });
        expect(resolveTransactionBudget(tx({ categoryId: travel, date: '2026-12-05' }), [trip], 1)).toBe('trip');
        expect(resolveTransactionBudget(tx({ categoryId: travel, date: '2026-12-12' }), [trip], 1)).toBe('trip');
        expect(resolveTransactionBudget(tx({ categoryId: travel, date: '2026-12-13' }), [trip], 1)).toBeUndefined();
    });

    it('picks the first matching budget in order', () => {
        const budgets = [budget({ id: 'first' }), budget({ id: 'second' })];
        expect(resolveTransactionBudget(tx({}), budgets, 1)).toBe('first');
    });

    it('never auto-assigns income', () => {
        expect(resolveTransactionBudget(tx({ type: 'income' }), [budget({})], 1)).toBeUndefined();
    });

    it('follows the pay cycle: a monthly budget runs payday to payday', () => {
        const nov = budget({ id: 'nov', month: '2026-11' });
        expect(resolveTransactionBudget(tx({ date: '2026-12-10' }), [nov], 25)).toBe('nov');
        expect(resolveTransactionBudget(tx({ date: '2026-11-25' }), [nov], 25)).toBe('nov');
        expect(resolveTransactionBudget(tx({ date: '2026-12-25' }), [nov], 25)).toBeUndefined();
        expect(resolveTransactionBudget(tx({ date: '2026-11-24' }), [nov], 25)).toBeUndefined();
    });
});

describe('swapCategory', () => {
    it('replaces, drops, and never lists a category twice', () => {
        expect(swapCategory([food, travel], food, 'x')).toEqual(['x', travel]);
        expect(swapCategory([food, travel], food, travel)).toEqual([travel]);
        expect(swapCategory([food, travel], food)).toEqual([travel]);
    });
});
