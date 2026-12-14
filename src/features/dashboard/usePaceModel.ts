import { useMemo } from 'react';
import { format } from 'date-fns';
import { useApp } from '@/shared/context/AppContext';
import { useToday } from '@/shared/hooks/useToday';
import { dayOfPeriod, inPeriod, periodBounds, periodLabel, periodLength, periodOf, periodStart } from '@/shared/lib/cycle';
import { dayNumber, newestFirst } from '@/shared/lib/days';
import { resolveTransactionBudget } from '@/shared/lib/budgets';
import { addMoney, subtractMoney, sumMoney } from '@/shared/lib/money';
import { categoryCodes } from '@/shared/lib/categoryCode';
import type { Budget, Transaction } from '@/shared/types';

export interface EnvelopeRow {
    id: string;
    name: string;
    code: string;
    color: string;
    /** Icon key and name of the budget's first category, for its mark. */
    icon?: string;
    markName: string;
    limit: number;
    spent: number;
    left: number;
}

export interface PaceModel {
    /** Period key ('yyyy-MM' of the month the budgeting month starts in). */
    monthKey: string;
    /** 'December', or 'this cycle' when the month starts on payday. */
    monthLabel: string;
    /** 'DEC 2026' or '25 NOV – 24 DEC'. */
    periodText: string;
    /** First day of the period, for date labels on the pace chart. */
    start: Date;
    startDay: number;
    day: number;
    daysInMonth: number;
    daysLeft: number;
    /** Sum of this month's budgets; null when the user has none. */
    target: number | null;
    /** Spend inside this month's budgets up to today, so fixed bills and future-dated entries don't distort pace. */
    budgetedSpent: number;
    /** Target minus all budgeted spend, future-dated entries included, so it matches the envelopes. */
    left: number | null;
    perDay: number | null;
    /** budgetedSpent minus where an even pace would be today; positive means ahead (spending faster). */
    paceGap: number | null;
    /** Cumulative budgeted spend at the end of each elapsed day (length = day). */
    cumulative: number[];
    income: number;
    spent: number;
    outsideBudgets: number;
    net: number;
    savingsRate: number | null;
    envelopes: EnvelopeRow[];
    recent: (Transaction & { code: string; categoryName: string; color: string; icon?: string })[];
}

const usedShare = (e: EnvelopeRow) => (e.limit > 0 ? e.spent / e.limit : e.spent > 0 ? Number.MAX_VALUE : 0);

export function usePaceModel(): PaceModel {
    const { transactions, budgets, categories, settings, isIncomeLocked } = useApp();
    const today = useToday();
    const startDay = settings.cycleStartDay;

    return useMemo(() => {
        const monthKey = periodOf(today, startDay);
        const daysInMonth = periodLength(monthKey, startDay);
        const day = dayOfPeriod(today, monthKey, startDay);
        const start = periodStart(monthKey, startDay);
        const within = inPeriod(monthKey, startDay);
        const codes = categoryCodes(categories);
        const categoryById = new Map(categories.map(c => [c.id, c]));

        const monthBudgets: Budget[] = budgets.filter(b => b.timelineType === 'monthly' && b.month === monthKey);
        const budgetIds = new Set(monthBudgets.map(b => b.id));
        const monthTx = transactions.filter(t => within(t.date));

        const firstDay = dayNumber(periodBounds(monthKey, startDay).from);
        const daily = Array.from({ length: daysInMonth }, () => 0);
        const spentByBudget = new Map<string, number>();
        const income: number[] = [];
        const expenses: number[] = [];
        for (const t of monthTx) {
            if (t.type === 'income') {
                income.push(t.amount);
                continue;
            }
            expenses.push(t.amount);
            const budgetId = resolveTransactionBudget(t, monthBudgets, startDay);
            if (!budgetId || !budgetIds.has(budgetId)) continue;
            spentByBudget.set(budgetId, addMoney(spentByBudget.get(budgetId) ?? 0, t.amount));
            const d = dayNumber(t.date) - firstDay;
            daily[d] = addMoney(daily[d], t.amount);
        }

        const cumulative: number[] = [];
        let running = 0;
        for (let i = 0; i < day; i++) {
            running = addMoney(running, daily[i]);
            cumulative.push(running);
        }

        const target = monthBudgets.length ? sumMoney(monthBudgets.map(b => b.amount)) : null;
        const budgetedSpent = running;
        const daysLeft = daysInMonth - day + 1;
        const committed = sumMoney(spentByBudget.values());
        const left = target === null ? null : subtractMoney(target, committed);
        const perDay = left === null ? null : Math.max(0, left) / daysLeft;
        const paceGap = target === null ? null : subtractMoney(budgetedSpent, (target * day) / daysInMonth);

        const incomeTotal = sumMoney(income);
        const spent = sumMoney(expenses);
        const net = subtractMoney(incomeTotal, spent);

        const envelopes: EnvelopeRow[] = monthBudgets.map(b => {
            const first = categoryById.get(b.categoryIds[0]);
            const used = spentByBudget.get(b.id) ?? 0;
            return {
                id: b.id,
                name: b.name,
                code: first ? codes.get(first.id) ?? '··' : '··',
                color: first?.color ?? '#888888',
                icon: first?.icon,
                markName: first?.name ?? b.name,
                limit: b.amount,
                spent: used,
                left: subtractMoney(b.amount, used),
            };
        }).sort((a, b) => usedShare(b) - usedShare(a));

        const recent = transactions
            .filter(t => t.type === 'expense' || !isIncomeLocked)
            .sort(newestFirst)
            .slice(0, 6)
            .map(t => {
                const category = categoryById.get(t.categoryId);
                return {
                    ...t,
                    code: codes.get(t.categoryId) ?? '··',
                    categoryName: category?.name ?? 'Uncategorised',
                    color: category?.color ?? '#888888',
                    icon: category?.icon,
                };
            });

        return {
            monthKey,
            monthLabel: startDay === 1 ? format(start, 'MMMM') : 'this cycle',
            periodText: (startDay === 1 ? format(start, 'MMM yyyy') : periodLabel(monthKey, startDay)).toUpperCase(),
            start,
            startDay,
            day,
            daysInMonth,
            daysLeft,
            target,
            budgetedSpent,
            left,
            perDay,
            paceGap,
            cumulative,
            income: incomeTotal,
            spent,
            outsideBudgets: subtractMoney(spent, committed),
            net,
            savingsRate: incomeTotal > 0 ? (net / incomeTotal) * 100 : null,
            envelopes,
            recent,
        };
    }, [transactions, budgets, categories, today, startDay, isIncomeLocked]);
}
