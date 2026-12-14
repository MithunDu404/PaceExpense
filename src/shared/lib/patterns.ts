import { addMonths, getDaysInMonth, parseISO, setDate } from 'date-fns';
import type { Transaction } from '@/shared/types';
import { inPeriod, periodBounds, shiftPeriod } from '@/shared/lib/cycle';
import { dayFromNumber, dayKey, dayNumber, oldestFirst } from '@/shared/lib/days';
import { sumMoney, toMinor } from '@/shared/lib/money';

/** Rounds a typical figure to something a person would type. */
export function niceAmount(amount: number): number {
    const step = amount >= 10000 ? 500 : amount >= 1000 ? 100 : amount >= 100 ? 10 : 1;
    return Math.max(step, Math.round(amount / step) * step);
}

const median = (values: number[]) => {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
};

export interface DueEntry {
    description: string;
    categoryId: string;
    type: Transaction['type'];
    amount: number;
    expected: Date;
    /** Past its usual day and not logged yet. */
    overdue: boolean;
}

/** Monthly bills and income that are due: entries logged at least three
 * months running, about a month apart, for the same amount. Each is due from
 * 3 days before its usual day until a week after, unless an entry of the same
 * kind, category and roughly that amount has been logged since. Variable bills
 * (electricity) are left out because their amount can't be filled in for you. */
export function dueRecurring(transactions: Transaction[], today: Date): DueEntry[] {
    const groups = new Map<string, Transaction[]>();
    const now = dayNumber(dayKey(today));
    const since = dayFromNumber(now - 400);
    for (const t of transactions) {
        if (t.date < since || !t.description.trim()) continue;
        const k = `${t.type}|${t.categoryId}|${t.description.trim().toLowerCase()}`;
        const group = groups.get(k);
        if (group) group.push(t);
        else groups.set(k, [t]);
    }

    const due: DueEntry[] = [];
    for (const list of groups.values()) {
        if (list.length < 3) continue;
        const sorted = [...list].sort(oldestFirst);
        const days = sorted.map(t => dayNumber(t.date));
        const gaps = days.slice(1).map((d, i) => d - days[i]);
        const monthly = gaps.filter(g => g >= 25 && g <= 35).length;
        if (monthly < gaps.length - 1 || monthly < 2) continue;

        const cents = sorted.map(t => toMinor(t.amount));
        if (Math.max(...cents) > Math.min(...cents) * 1.1) continue;

        const last = sorted[sorted.length - 1];
        const usualDay = median(sorted.slice(-3).map(t => Number(t.date.slice(8, 10))));
        const next = addMonths(parseISO(last.date.slice(0, 10)), 1);
        const expected = setDate(next, Math.min(usualDay, getDaysInMonth(next)));
        const expectedDay = dayNumber(dayKey(expected));
        const offset = now - expectedDay;
        if (offset < -3 || offset > 7) continue;

        const lastDay = last.date.slice(0, 10);
        const recently = dayFromNumber(expectedDay - 12);
        const loggedSince = transactions.some(t => t.type === last.type && t.categoryId === last.categoryId
            && t.date.slice(0, 10) > lastDay
            && t.date >= recently
            && Math.abs(toMinor(t.amount) - toMinor(last.amount)) <= toMinor(last.amount) * 0.1);
        if (loggedSince) continue;

        due.push({ description: last.description.trim(), categoryId: last.categoryId, type: last.type, amount: last.amount, expected, overdue: offset > 0 });
    }
    return due.sort((a, b) => a.expected.getTime() - b.expected.getTime());
}

export interface TypicalSpend {
    /** Spend in each of the recent periods that had data, newest first. */
    periods: { month: string; spent: number }[];
    /** Their average, rounded to a figure worth typing. */
    typical: number;
}

/** What these categories (or all expenses, when `categoryIds` is null) took
 * in each of the `count` budgeting months before `month`, skipping months
 * before the first entry so a new user's empty past doesn't drag it down. */
export function typicalSpend(
    transactions: Transaction[],
    categoryIds: string[] | null,
    month: string,
    startDay: number,
    count = 3,
): TypicalSpend | null {
    const expenses = transactions.filter(t => t.type === 'expense' && (!categoryIds || categoryIds.includes(t.categoryId)));
    const firstEntry = transactions.reduce<string | null>((min, t) => (!min || t.date < min ? t.date.slice(0, 10) : min), null);
    if (!firstEntry) return null;
    const periods: { month: string; spent: number }[] = [];
    for (let i = 1; i <= count; i++) {
        const key = shiftPeriod(month, -i);
        if (periodBounds(key, startDay).from < firstEntry) break;
        const contains = inPeriod(key, startDay);
        periods.push({ month: key, spent: sumMoney(expenses.filter(t => contains(t.date)).map(t => t.amount)) });
    }
    const withSpend = periods.filter(p => p.spent > 0);
    if (withSpend.length === 0) return null;
    return { periods: withSpend, typical: niceAmount(sumMoney(withSpend.map(p => p.spent)) / withSpend.length) };
}
