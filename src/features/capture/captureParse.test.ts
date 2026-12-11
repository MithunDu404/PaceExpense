import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseCaptureTextLocally } from '@/features/capture/captureParse';
import type { Category, Transaction } from '@/shared/types';

const categories: Category[] = [
    { id: 'food', name: 'Food', icon: '🍔', color: '#000', type: 'expense' },
    { id: 'salary', name: 'Salary', icon: '💰', color: '#000', type: 'income' },
];

const history: Transaction[] = [
    { id: '1', amount: 40, type: 'expense', categoryId: 'food', description: 'chai stall', date: '2026-12-01' },
    { id: '2', amount: 50, type: 'expense', categoryId: 'food', description: 'chai stall', date: '2026-12-02' },
];

describe('parseCaptureTextLocally', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 11, 10, 12));
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it('resolves a repeat merchant fully, so no AI call is needed', () => {
        const result = parseCaptureTextLocally('chai stall 45 yesterday', { categories, transactions: history });
        expect(result.allHighConfidence).toBe(true);
        expect(result.drafts[0]).toMatchObject({ amount: 45, type: 'expense', categoryId: 'food', date: '2026-12-09' });
    });

    it('reads currency-prefixed amounts with separators and credit keywords', () => {
        const result = parseCaptureTextLocally('Salary credited Rs. 1,20,000.50 today', { categories, transactions: [] });
        expect(result.drafts[0]).toMatchObject({ amount: 120000.5, type: 'income', categoryId: 'salary', date: '2026-12-10' });
    });

    it('marks lines without a date or known category as low confidence', () => {
        const result = parseCaptureTextLocally('random thing 99', { categories, transactions: [] });
        expect(result.allHighConfidence).toBe(false);
        expect(result.drafts[0].confidence).toBe('low');
    });

    it('produces one draft per non-empty line', () => {
        const result = parseCaptureTextLocally('chai stall 40 today\n\nchai stall 60 yesterday', { categories, transactions: history });
        expect(result.drafts).toHaveLength(2);
    });

    it('returns nothing for empty input', () => {
        expect(parseCaptureTextLocally('   ', { categories, transactions: [] })).toEqual({ drafts: [], allHighConfidence: false });
    });
});
