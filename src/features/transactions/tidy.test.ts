import { describe, expect, it } from 'vitest';
import type { Category, Transaction } from '@/shared/types';
import { duplicateGroups, isVague, mergeCopies, tidyCandidates } from '@/features/transactions/tidy';

const tx = (id: string, description: string, categoryId = 'food', date = '2026-12-01', amount = 100): Transaction =>
    ({ id, description, categoryId, date, amount, type: 'expense' });
const cats: Category[] = [
    { id: 'food', name: 'Food & Dining', icon: 'food', color: '#000', type: 'expense' },
    { id: 'other', name: 'Other', icon: 'other', color: '#000', type: 'both' },
];

describe('tidy', () => {
    it('spots names a bank wrote', () => {
        expect(['UPI-SWIGGY-SWIGGY@YBL-412345678901', 'POS 4123XXXX1234 BIG BAZAAR', 'NEFT/ACME/SALARY', 'TXN 98765432', '12', ''].every(isVague)).toBe(true);
        expect(['Swiggy', 'Lunch with team', 'Auto to office', 'Rent'].some(isVague)).toBe(false);
    });

    it('groups exact copies only', () => {
        const groups = duplicateGroups([tx('a', 'Lunch'), tx('b', 'lunch '), tx('c', 'Lunch', 'food', '2026-12-02'), tx('d', 'Lunch', 'food', '2026-12-01', 101)]);
        expect(groups.map(g => g.map(t => t.id))).toEqual([['a', 'b']]);
    });

    it('picks vague, orphaned and catch-all entries', () => {
        const list = [tx('1', 'Swiggy'), tx('2', 'UPI/DR/412345678901/ZOMATO'), tx('3', 'Gift', 'gone'), tx('4', 'Misc thing', 'other')];
        expect(tidyCandidates(list, cats).map(t => t.id)).toEqual(['2', '3', '4']);
    });

    it('keeps the oldest copy with the notes, tags and budget of all', () => {
        const merged = mergeCopies([{ ...tx('new', 'Lunch'), notes: 'with Asha', tags: ['work'], budgetId: 'b' }, { ...tx('old', 'Lunch'), tags: ['team', 'work'] }]);
        expect(merged).toEqual({ ...tx('old', 'Lunch'), notes: 'with Asha', tags: ['team', 'work'], budgetId: 'b' });
    });
});
