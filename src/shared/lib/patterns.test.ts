import { describe, expect, it } from 'vitest';
import type { Transaction } from '@/shared/types';
import { dueRecurring, niceAmount, typicalSpend } from '@/shared/lib/patterns';

const tx = (id: string, description: string, date: string, amount: number, categoryId = 'bills', type: Transaction['type'] = 'expense'): Transaction =>
    ({ id, description, categoryId, date, amount, type });

const netflix = ['2026-09-05', '2026-10-05', '2026-11-04'].map((d, i) => tx(`n${i}`, 'Netflix', d, 649));

describe('dueRecurring', () => {
    it('finds a monthly bill around its usual day', () => {
        const due = dueRecurring(netflix, new Date(2026, 11, 3));
        expect(due).toHaveLength(1);
        expect(due[0]).toMatchObject({ description: 'Netflix', amount: 649, overdue: false });
        expect(due[0].expected.getDate()).toBe(5);
        expect(dueRecurring(netflix, new Date(2026, 11, 9))[0].overdue).toBe(true);
    });

    it('stays quiet outside the window and once it is logged', () => {
        expect(dueRecurring(netflix, new Date(2026, 10, 25))).toEqual([]);
        expect(dueRecurring(netflix, new Date(2026, 11, 20))).toEqual([]);
        const logged = [...netflix, tx('x', 'Netflix subscription', '2026-12-04', 649)];
        expect(dueRecurring(logged, new Date(2026, 11, 6))).toEqual([]);
    });

    it('ignores amounts that vary and entries that are not monthly', () => {
        const power = ['2026-09-07', '2026-10-07', '2026-11-07'].map((d, i) => tx(`p${i}`, 'Electricity', d, [1200, 1650, 1400][i]));
        const weekly = ['2026-11-14', '2026-11-21', '2026-11-28', '2026-12-05'].map((d, i) => tx(`w${i}`, 'Groceries', d, 900));
        expect(dueRecurring([...power, ...weekly], new Date(2026, 11, 7))).toEqual([]);
    });
});

describe('typicalSpend', () => {
    const list = [
        tx('a', 'Rent', '2026-09-01', 20000, 'rent'),
        tx('b', 'Food', '2026-09-10', 9000, 'food'),
        tx('c', 'Food', '2026-10-10', 11000, 'food'),
        tx('d', 'Food', '2026-11-10', 10400, 'food'),
    ];

    it('averages the recent months for the chosen categories', () => {
        expect(typicalSpend(list, ['food'], '2026-12', 1)).toEqual({
            periods: [{ month: '2026-11', spent: 10400 }, { month: '2026-10', spent: 11000 }, { month: '2026-09', spent: 9000 }],
            typical: 10000,
        });
        expect(typicalSpend(list, null, '2026-12', 1)?.typical).toBe(17000);
    });

    it('skips months before the first entry and returns null with no history', () => {
        expect(typicalSpend(list.slice(2), ['food'], '2026-12', 1)?.periods).toEqual([{ month: '2026-11', spent: 10400 }]);
        expect(typicalSpend(list.slice(3), ['food'], '2026-12', 1)).toBeNull();
        expect(typicalSpend([], ['food'], '2026-12', 1)).toBeNull();
    });

    it('rounds to a figure worth typing', () => {
        expect([niceAmount(7), niceAmount(184), niceAmount(1234), niceAmount(12345)]).toEqual([7, 180, 1200, 12500]);
    });
});
