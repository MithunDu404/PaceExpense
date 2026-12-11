import { differenceInCalendarDays, parseISO } from 'date-fns';
import type { Goal } from '@/shared/types';
import { subtractMoney } from '@/shared/lib/money';

export interface GoalPace {
    /** Where an even pace from creation to deadline would be today, 0–1. */
    expected: number | null;
    daysLeft: number;
    perMonth: number;
    status: 'reached' | 'overdue' | 'behind' | 'on-track';
}

const DAYS_PER_MONTH = 30.44;

export function goalPace(goal: Goal, today: Date): GoalPace {
    const deadline = parseISO(goal.deadline);
    const daysLeft = differenceInCalendarDays(deadline, today);
    const span = differenceInCalendarDays(deadline, parseISO(goal.createdAt));
    const expected = span > 0 && daysLeft >= 0 ? Math.min(1, Math.max(0, 1 - daysLeft / span)) : null;
    const remaining = subtractMoney(goal.targetAmount, goal.currentAmount);
    const perMonth = remaining > 0 && daysLeft >= 0 ? Math.ceil(remaining / Math.max(1, Math.ceil(daysLeft / DAYS_PER_MONTH))) : 0;
    const share = goal.targetAmount > 0 ? goal.currentAmount / goal.targetAmount : 0;
    const status: GoalPace['status'] = goal.status === 'completed' || share >= 1
        ? 'reached'
        : daysLeft < 0 || goal.status === 'expired'
            ? 'overdue'
            : expected !== null && share < expected - 0.1
                ? 'behind'
                : 'on-track';
    return { expected, daysLeft, perMonth, status };
}
