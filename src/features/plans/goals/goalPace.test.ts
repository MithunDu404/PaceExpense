import { describe, expect, it } from 'vitest';
import type { Goal } from '@/shared/types';
import { goalPace } from '@/features/plans/goals/goalPace';

const goal = (patch: Partial<Goal>): Goal => ({
    id: 'g', name: 'Laptop', targetAmount: 90000, currentAmount: 0, deadline: '2027-06-10',
    status: 'active', createdAt: '2026-06-10T00:00:00.000Z', updatedAt: '2026-06-10T00:00:00.000Z', ...patch,
});
const today = new Date(2026, 11, 10);

describe('goalPace', () => {
    it('is on pace when savings keep up with the calendar', () => {
        const pace = goalPace(goal({ currentAmount: 45000 }), today);
        expect(pace.status).toBe('on-track');
        expect(pace.expected).toBeCloseTo(0.5, 1);
        expect(pace.perMonth).toBe(7500);
    });
    it('is behind when savings trail an even pace by more than 10 points', () => {
        expect(goalPace(goal({ currentAmount: 20000 }), today).status).toBe('behind');
    });
    it('reports a missed deadline and asks for nothing more per month', () => {
        const pace = goalPace(goal({ deadline: '2026-12-01', currentAmount: 1000 }), today);
        expect(pace).toMatchObject({ status: 'overdue', daysLeft: -9, perMonth: 0, expected: null });
    });
    it('counts a full target as reached even before it is marked', () => {
        expect(goalPace(goal({ currentAmount: 90000 }), today).status).toBe('reached');
    });
});
