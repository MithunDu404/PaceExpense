import { describe, expect, it } from 'vitest';
import type { Category, Transaction } from '@/shared/types';
import { categoryForDescription } from '@/shared/lib/categoryGuess';
import { checkEntry, matchDescriptions, pressKey, repeats, topCategories, usualAmounts } from '@/features/capture/captureMemory';

const cat = (id: string, type: Category['type'] = 'expense'): Category => ({ id, name: id, icon: '', color: '#000', type });
const tx = (id: string, description: string, categoryId: string, date: string, amount = 100, type: Transaction['type'] = 'expense'): Transaction =>
    ({ id, description, categoryId, date, amount, type });

const categories = [cat('food'), cat('travel'), cat('salary', 'income'), cat('misc', 'both')];
const history = [
    tx('1', 'Petrol', 'travel', '2026-12-01', 350),
    tx('2', 'petrol ', 'travel', '2026-12-08', 356),
    tx('3', 'Lunch', 'food', '2026-12-02'),
    tx('4', 'Petrol', 'travel', '2026-11-20', 300),
    tx('5', 'Salary', 'salary', '2026-12-01', 50000, 'income'),
];

describe('topCategories', () => {
    it('ranks by use and fills with unused categories of the right kind', () => {
        expect(topCategories(categories, history, 'expense').map(c => c.id)).toEqual(['travel', 'food', 'misc']);
        expect(topCategories(categories, history, 'income').map(c => c.id)).toEqual(['salary', 'misc']);
    });
});

describe('repeats', () => {
    it('groups case-insensitively and carries the latest amount', () => {
        expect(repeats(history, 'expense')).toEqual([{ description: 'petrol', categoryId: 'travel', amount: 356 }]);
    });
});

describe('categoryForDescription', () => {
    it('remembers the category of the latest matching entry', () => {
        expect(categoryForDescription(history, 'expense', ' LUNCH')).toBe('food');
        expect(categoryForDescription(history, 'expense', 'Dinner')).toBeUndefined();
        expect(categoryForDescription(history, 'expense', '')).toBeUndefined();
    });
});

describe('pressKey', () => {
    it('builds amounts with one point and two decimals', () => {
        const type = (keys: string[]) => keys.reduce(pressKey, '');
        expect(type(['1', '2', '.', '5', '0', '9'])).toBe('12.50');
        expect(type(['.', '5'])).toBe('0.5');
        expect(type(['0', '7'])).toBe('7');
        expect(type(['1', '.', '.', '2'])).toBe('1.2');
        expect(type(['4', '2', 'back'])).toBe('4');
        expect(type(Array(12).fill('9'))).toBe('999999999');
    });
});

const today = new Date(2026, 11, 11);

describe('recency', () => {
    it('ranks a habit picked up lately above an old one used more often', () => {
        const old = [1, 2, 3, 4].map(i => tx(`o${i}`, 'Gym', 'misc', `2025-0${i}-10`));
        const fresh = [1, 2].map(i => tx(`f${i}`, 'Metro', 'travel', `2026-12-0${i}`));
        expect(repeats([...old, ...fresh], 'expense', 3, today).map(r => r.description)).toEqual(['Metro', 'Gym']);
        expect(topCategories(categories, [...old, ...fresh], 'expense', 2, today).map(c => c.id)).toEqual(['travel', 'misc']);
    });
});

describe('matchDescriptions', () => {
    it('matches the start of the description, then the start of any word', () => {
        const list = [tx('a', 'Uber to office', 'travel', '2026-12-01', 220), tx('b', 'Late uber', 'travel', '2026-12-05', 310)];
        expect(matchDescriptions(list, 'expense', 'ub', 4, today).map(r => r.description)).toEqual(['Uber to office', 'Late uber']);
        expect(matchDescriptions(list, 'expense', 'u', 4, today)).toEqual([]);
        expect(matchDescriptions(list, 'income', 'ub', 4, today)).toEqual([]);
    });
});

describe('usualAmounts', () => {
    it('prefers exact amounts paid more than once', () => {
        const list = [tx('1', 'Chai', 'food', '2026-12-01', 40), tx('2', 'Chai', 'food', '2026-12-03', 40), tx('3', 'Lunch', 'food', '2026-12-04', 260)];
        expect(usualAmounts(list, 'expense', 'food', 3, today)).toEqual([40]);
    });

    it('falls back to a rounded middle value', () => {
        const list = [tx('1', 'A', 'food', '2026-12-01', 212), tx('2', 'B', 'food', '2026-12-03', 248), tx('3', 'C', 'food', '2026-12-04', 333)];
        expect(usualAmounts(list, 'expense', 'food', 3, today)).toEqual([250]);
        expect(usualAmounts(list.slice(0, 2), 'expense', 'food', 3, today)).toEqual([]);
    });
});

describe('checkEntry', () => {
    const entry = { type: 'expense' as const, amount: 356, categoryId: 'travel', description: 'Fuel', date: '2026-12-08' };

    it('flags the same amount already logged that day', () => {
        expect(checkEntry(history, entry)).toEqual({ kind: 'duplicate', description: 'petrol ' });
        expect(checkEntry(history, { ...entry, date: '2026-12-09' })).toBeNull();
    });

    it('flags an expense far above anything the category has taken', () => {
        const list = [80, 90, 100, 110, 120, 150].map((a, i) => tx(`${i}`, 'Auto', 'travel', `2026-11-0${i + 1}`, a));
        expect(checkEntry(list, { ...entry, amount: 1100 })).toEqual({ kind: 'unusual', low: 90, high: 120 });
        expect(checkEntry(list, { ...entry, amount: 200 })).toBeNull();
        expect(checkEntry(list.slice(0, 5), { ...entry, amount: 1100 })).toBeNull();
    });
});

describe('categoryForDescription by words', () => {
    it('lets a word that always meant one category decide', () => {
        const list = [tx('1', 'Uber home', 'travel', '2026-12-01'), tx('2', 'Uber airport', 'travel', '2026-12-02'), tx('3', 'Lunch with team', 'food', '2026-12-03')];
        expect(categoryForDescription(list, 'expense', 'uber to the office')).toBe('travel');
        expect(categoryForDescription(list, 'expense', 'team outing')).toBeUndefined();
    });
});
