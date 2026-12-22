import { describe, expect, it } from 'vitest';
import type { Budget, Transaction } from '@/shared/types';
import { categoryRanks, lastWeekReview, monthBars, monthComparison, monthWrap, notes, weekCheckIn } from '@/shared/lib/insights';

let n = 0;
const tx = (date: string, amount: number, categoryId = 'food', type: Transaction['type'] = 'expense', description = 'x'): Transaction =>
    ({ id: String(++n), date, amount, categoryId, type, description });
const budget = (id: string, amount: number, categoryIds: string[], month = '2026-12'): Budget =>
    ({ id, name: id, amount, categoryIds, month, timelineType: 'monthly' });

const today = new Date(2026, 11, 10);

describe('same-day comparisons', () => {
    const history = [
        tx('2026-11-03', 1000), tx('2026-11-25', 5000),
        tx('2026-12-02', 1500), tx('2026-12-09', 600, 'travel'),
        tx('2026-12-05', 9000, 'salary', 'income'),
    ];
    it('compares the current month with the same days of last month', () => {
        expect(monthComparison(history, '2026-12', today, 1)).toEqual({ spent: 2100, before: 1000, cutoff: 10 });
        expect(monthComparison(history, '2026-11', today, 1)).toEqual({ spent: 6000, before: 0, cutoff: null });
    });
    it('ranks categories with their same-span baseline', () => {
        expect(categoryRanks(history, '2026-12', today, 1)).toEqual([
            { categoryId: 'food', spent: 1500, before: 1000 },
            { categoryId: 'travel', spent: 600, before: 0 },
        ]);
    });
    it('compares pay cycles day for day when the month starts on payday', () => {
        // Cycle 25 Nov – 24 Dec; today (10 Dec) is its day 16, so it compares with 25 Oct – 9 Nov.
        const cycle = [tx('2026-11-25', 700), tx('2026-12-10', 300), tx('2026-10-25', 400), tx('2026-11-09', 100), tx('2026-11-10', 999)];
        expect(monthComparison(cycle, '2026-11', today, 25)).toEqual({ spent: 1000, before: 500, cutoff: 16 });
        expect(monthBars(cycle, '2026-11', 25, 1)[0]).toMatchObject({ month: '2026-11', label: '25 Nov', spent: 1000 });
    });
    it('builds month bars ending at the given month', () => {
        const bars = monthBars(history, '2026-12', 1, 2);
        expect(bars.map(b => [b.month, b.spent, b.income])).toEqual([['2026-11', 6000, 0], ['2026-12', 2100, 9000]]);
    });
});

describe('weekCheckIn', () => {
    it('compares Monday-to-today with the same weekdays last week', () => {
        const week = weekCheckIn([
            tx('2026-12-07', 300), tx('2026-12-10', 200, 'travel'), tx('2026-12-11', 999),
            tx('2026-11-30', 100), tx('2026-12-04', 999),
        ], today);
        expect(week).toEqual({ spent: 500, before: 100, days: 4, topCategoryId: 'food', topSpent: 300 });
    });
});

describe('lastWeekReview', () => {
    it('reviews last Monday to Sunday against the week before', () => {
        const review = lastWeekReview([
            tx('2026-11-30', 400), tx('2026-12-06', 100, 'travel'), tx('2026-12-07', 999),
            tx('2026-11-23', 250), tx('2026-11-29', 50),
        ], today);
        expect(review).toEqual({ spent: 500, before: 300 });
    });
});

describe('notes', () => {
    it('stays quiet when nothing clears a threshold', () => {
        expect(notes([tx('2026-11-02', 1000), tx('2026-12-02', 1100)], [], '2026-12', today, 1)).toEqual([]);
    });
    it('flags a category running well ahead and a budget heading over', () => {
        const list = notes(
            [tx('2026-11-02', 1000), tx('2026-12-02', 1000), tx('2026-12-05', 1000), tx('2026-12-08', 1500, 'fun')],
            [budget('Food', 4000, ['food']), budget('Fun', 1000, ['fun'])],
            '2026-12', today, 1,
        );
        expect(list).toEqual([
            { kind: 'budget-projection', budgetName: 'Fun', over: 500, already: true },
            { kind: 'budget-projection', budgetName: 'Food', over: 2200, already: false },
            { kind: 'category-up', categoryId: 'food', delta: 1000, pct: 100 },
        ]);
    });
    it('puts a budget already over before one heading over, the biggest first', () => {
        const list = notes(
            [tx('2026-12-02', 1000, 'fun'), tx('2026-12-03', 3000, 'home'), tx('2026-12-04', 500), tx('2026-12-08', 500)],
            [budget('Food', 2000, ['food']), budget('Fun', 900, ['fun']), budget('Home', 2000, ['home'])],
            '2026-12', today, 1,
        ).filter(n => n.kind === 'budget-projection').map(n => n.budgetName);
        expect(list).toEqual(['Home', 'Fun', 'Food']);
    });
    it('counts a big bill once instead of projecting it over the month', () => {
        const list = notes([tx('2026-12-01', 3000), tx('2026-12-04', 200)], [budget('Food', 4000, ['food'])], '2026-12', today, 1);
        expect(list.filter(n => n.kind === 'budget-projection')).toEqual([]);
    });
    it('points out one entry that dominates the month', () => {
        const list = notes([tx('2026-11-20', 100, 'rent', 'expense', 'Rent'), tx('2026-11-01', 22000, 'rent', 'expense', 'Rent'), tx('2026-11-02', 300), tx('2026-11-03', 300), tx('2026-11-04', 300)], [], '2026-11', today, 1);
        expect(list).toEqual([{ kind: 'big-one', description: 'Rent', amount: 22000, pct: 96 }]);
    });
});

describe('entries that count to another budget', () => {
    const trip: Budget = { ...budget('Trip', 5000, ['food']), timelineType: 'custom', startDate: '2026-11-01', endDate: '2026-12-31' };
    it('leaves out what the trip, made first, already counts', () => {
        const list = [tx('2026-12-02', 900), tx('2026-12-03', 900)];
        expect(notes(list, [trip, budget('Food', 1000, ['food'])], '2026-12', today, 1, false).filter(n => n.kind === 'budget-projection' && n.budgetName === 'Food')).toEqual([]);
    });
    it('does not call an entry pinned to another month within budget', () => {
        const pinned = { ...tx('2026-11-05', 700), budgetId: 'Old' };
        const wrap = monthWrap([pinned, tx('2026-11-06', 100)], [budget('Food', 5000, ['food'], '2026-11'), budget('Old', 5000, ['food'], '2026-10')], '2026-11', 1);
        expect(wrap?.withinBudgets).toBe(100);
    });
    it('still points out a large entry when categories are shown elsewhere', () => {
        const list = [
            ...['a', 'b', 'c'].flatMap(c => [tx('2026-11-03', 1000, c), tx('2026-12-03', 2000, c)]),
            tx('2026-12-04', 9000, 'd', 'expense', 'Laptop'),
        ];
        expect(notes(list, [], '2026-12', today, 1, false)).toMatchObject([{ description: 'Laptop' }]);
    });
});

describe('monthWrap', () => {
    it('summarises a finished month', () => {
        const wrap = monthWrap(
            [tx('2026-11-02', 2000), tx('2026-11-20', 22000, 'rent'), tx('2026-11-01', 50000, 'salary', 'income')],
            [budget('Food', 5000, ['food'], '2026-11')],
            '2026-11', 1,
        );
        expect(wrap).toEqual({
            spent: 24000, income: 50000, keptPct: 52, budgeted: 5000, withinBudgets: 2000,
            topCategoryId: 'rent',
        });
    });
});
