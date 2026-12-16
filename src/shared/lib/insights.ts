import { addDays, format, startOfWeek } from 'date-fns';
import type { Budget, Transaction } from '@/shared/types';
import { resolveTransactionBudget } from '@/shared/lib/budgets';
import { roundMoney, subtractMoney, sumMoney } from '@/shared/lib/money';
import { dayOfPeriod, inPeriod, periodEnd, periodLabel, periodLength, periodOf, shiftPeriod } from '@/shared/lib/cycle';

// "Month" below is a budgeting month: a 'yyyy-MM' period key that follows the
// user's pay cycle (`startDay`, see shared/lib/cycle.ts).

export const prevMonth = (month: string) => shiftPeriod(month, -1);

/** How many days of the month the comparison runs to: up to today for the
 * current month (so day 10 compares with days 1–10 of the last one), otherwise
 * the whole month. */
export function cutoffDay(month: string, today: Date, startDay: number): number | null {
    return periodOf(today, startDay) === month ? dayOfPeriod(today, month, startDay) : null;
}

function sumByCategory(list: Transaction[]): Map<string, number> {
    const groups = new Map<string, number[]>();
    for (const t of list) {
        const amounts = groups.get(t.categoryId);
        if (amounts) amounts.push(t.amount);
        else groups.set(t.categoryId, [t.amount]);
    }
    return new Map([...groups].map(([id, amounts]) => [id, sumMoney(amounts)]));
}

function spendIn(transactions: Transaction[], month: string, startDay: number, upToDay: number | null): Transaction[] {
    const within = inPeriod(month, startDay, upToDay);
    return transactions.filter(t => t.type === 'expense' && within(t.date));
}

export interface MonthBar {
    month: string;
    label: string;
    spent: number;
    income: number;
}

export function monthBars(transactions: Transaction[], lastMonth: string, startDay: number, count = 6): MonthBar[] {
    const months = Array.from({ length: count }, (_, i) => shiftPeriod(lastMonth, i - (count - 1)));
    return months.map(month => {
        const within = inPeriod(month, startDay);
        const inMonth = transactions.filter(t => within(t.date));
        return {
            month,
            label: periodLabel(month, startDay, 'short'),
            spent: sumMoney(inMonth.filter(t => t.type === 'expense').map(t => t.amount)),
            income: sumMoney(inMonth.filter(t => t.type === 'income').map(t => t.amount)),
        };
    });
}

export interface CategoryRank {
    categoryId: string;
    spent: number;
    /** Same span of the previous month (same day cutoff for the current month). */
    before: number;
    share: number;
}

export function categoryRanks(transactions: Transaction[], month: string, today: Date, startDay: number): CategoryRank[] {
    const cut = cutoffDay(month, today, startDay);
    const now = spendIn(transactions, month, startDay, cut);
    const then = spendIn(transactions, prevMonth(month), startDay, cut);
    const total = sumMoney(now.map(t => t.amount));
    const nowBy = sumByCategory(now);
    const thenBy = sumByCategory(then);
    return [...nowBy]
        .map(([categoryId, spent]) => ({ categoryId, spent, before: thenBy.get(categoryId) ?? 0, share: total > 0 ? spent / total : 0 }))
        .sort((a, b) => b.spent - a.spent);
}

export interface Comparison {
    spent: number;
    before: number;
    cutoff: number | null;
}

export function monthComparison(transactions: Transaction[], month: string, today: Date, startDay: number): Comparison {
    const cut = cutoffDay(month, today, startDay);
    return {
        spent: sumMoney(spendIn(transactions, month, startDay, cut).map(t => t.amount)),
        before: sumMoney(spendIn(transactions, prevMonth(month), startDay, cut).map(t => t.amount)),
        cutoff: cut,
    };
}

export interface WeekCheckIn {
    spent: number;
    /** Same weekdays of last week (Monday up to the same weekday). */
    before: number;
    days: number;
    topCategoryId: string | null;
    topSpent: number;
}

export function weekCheckIn(transactions: Transaction[], today: Date): WeekCheckIn {
    const start = startOfWeek(today, { weekStartsOn: 1 });
    const days = Math.round((today.getTime() - start.getTime()) / 86_400_000) + 1;
    const span = (from: Date) => {
        const keys = new Set(Array.from({ length: days }, (_, i) => format(addDays(from, i), 'yyyy-MM-dd')));
        return transactions.filter(t => t.type === 'expense' && keys.has(t.date.slice(0, 10)));
    };
    const thisWeek = span(start);
    const lastWeek = span(addDays(start, -7));
    const top = [...sumByCategory(thisWeek)].sort((a, b) => b[1] - a[1])[0];
    return {
        spent: sumMoney(thisWeek.map(t => t.amount)),
        before: sumMoney(lastWeek.map(t => t.amount)),
        days,
        topCategoryId: top?.[0] ?? null,
        topSpent: top?.[1] ?? 0,
    };
}

export interface WeekReview {
    /** Monday of last week. */
    from: Date;
    spent: number;
    /** The week before it, Monday to Sunday. */
    before: number;
    topCategoryId: string | null;
    topSpent: number;
}

/** Last full week (Monday to Sunday) against the one before, for Home early in the week. */
export function lastWeekReview(transactions: Transaction[], today: Date): WeekReview {
    const from = addDays(startOfWeek(today, { weekStartsOn: 1 }), -7);
    const week = (start: Date) => {
        const a = format(start, 'yyyy-MM-dd');
        const b = format(addDays(start, 6), 'yyyy-MM-dd');
        return transactions.filter(t => t.type === 'expense' && t.date.slice(0, 10) >= a && t.date.slice(0, 10) <= b);
    };
    const last = week(from);
    const top = [...sumByCategory(last)].sort((a, b) => b[1] - a[1])[0];
    return {
        from,
        spent: sumMoney(last.map(t => t.amount)),
        before: sumMoney(week(addDays(from, -7)).map(t => t.amount)),
        topCategoryId: top?.[0] ?? null,
        topSpent: top?.[1] ?? 0,
    };
}

export type Note =
    | { kind: 'category-up'; categoryId: string; delta: number; pct: number }
    | { kind: 'budget-projection'; budgetName: string; over: number; already: boolean }
    | { kind: 'big-one'; description: string; amount: number; pct: number };

/** An entry this big a part of its budget isn't expected again this month. */
const ONE_OFF_SHARE = 0.3;

/** At most three notes, each only when it clears a threshold worth a person's attention; budgets first. */
export function notes(transactions: Transaction[], budgets: Budget[], month: string, today: Date, startDay: number): Note[] {
    const out: Note[] = [];
    const cut = cutoffDay(month, today, startDay);

    for (const r of categoryRanks(transactions, month, today, startDay)) {
        const delta = subtractMoney(r.spent, r.before);
        if (r.before > 0 && delta >= Math.max(500, r.before * 0.25)) {
            out.push({ kind: 'category-up', categoryId: r.categoryId, delta, pct: Math.round((delta / r.before) * 100) });
        }
    }
    out.splice(2);

    if (cut !== null) {
        const daysInMonth = periodLength(month, startDay);
        const monthBudgets = budgets.filter(b => b.timelineType === 'monthly' && b.month === month);
        const soFar = monthBudgets.length ? spendIn(transactions, month, startDay, cut) : [];
        const budgetNotes: Note[] = [];
        for (const b of monthBudgets) {
            const amounts = soFar.filter(t => resolveTransactionBudget(t, monthBudgets, startDay) === b.id).map(t => t.amount);
            const spent = sumMoney(amounts);
            if (spent > b.amount) {
                budgetNotes.push({ kind: 'budget-projection', budgetName: b.name, over: subtractMoney(spent, b.amount), already: true });
            } else if (cut >= 5) {
                // Rent or a yearly premium happens once; only everyday spending repeats.
                const once = sumMoney(amounts.filter(a => a >= b.amount * ONE_OFF_SHARE));
                const projected = once + (subtractMoney(spent, once) / cut) * daysInMonth;
                if (projected > b.amount * 1.05) {
                    budgetNotes.push({ kind: 'budget-projection', budgetName: b.name, over: Math.round((projected - b.amount) / 100) * 100, already: false });
                }
            }
        }
        // A budget already over matters more than one heading there; the biggest gap first.
        const rank = (n: Note) => (n.kind === 'budget-projection' ? (n.already ? 1e12 : 0) + n.over : 0);
        out.unshift(...budgetNotes.sort((x, y) => rank(y) - rank(x)));
    }

    const monthSpend = spendIn(transactions, month, startDay, null);
    const total = sumMoney(monthSpend.map(t => t.amount));
    const biggest = [...monthSpend].sort((a, b) => b.amount - a.amount)[0];
    if (biggest && total > 0 && biggest.amount / total >= 0.3 && monthSpend.length > 3) {
        out.push({ kind: 'big-one', description: biggest.description, amount: biggest.amount, pct: Math.round((biggest.amount / total) * 100) });
    }

    return out.slice(0, 3);
}

export interface MonthWrap {
    month: string;
    spent: number;
    income: number;
    keptPct: number | null;
    budgeted: number | null;
    withinBudgets: number;
    topCategoryId: string | null;
    topSpent: number;
}

export function monthWrap(transactions: Transaction[], budgets: Budget[], month: string, startDay: number): MonthWrap {
    const within = inPeriod(month, startDay);
    const inMonth = transactions.filter(t => within(t.date));
    const spendList = inMonth.filter(t => t.type === 'expense');
    const spent = sumMoney(spendList.map(t => t.amount));
    const income = sumMoney(inMonth.filter(t => t.type === 'income').map(t => t.amount));
    const monthBudgets = budgets.filter(b => b.timelineType === 'monthly' && b.month === month);
    const withinBudgets = sumMoney(spendList.filter(t => resolveTransactionBudget(t, monthBudgets, startDay)).map(t => t.amount));
    const top = categoryRanks(transactions, month, periodEnd(month, startDay), startDay)[0];
    return {
        month,
        spent,
        income,
        keptPct: income > 0 ? Math.round((subtractMoney(income, spent) / income) * 100) : null,
        budgeted: monthBudgets.length ? sumMoney(monthBudgets.map(b => b.amount)) : null,
        withinBudgets: roundMoney(withinBudgets),
        topCategoryId: top?.categoryId ?? null,
        topSpent: top?.spent ?? 0,
    };
}
