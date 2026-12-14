import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import type { AppSettings, Budget, Category, Goal, Transaction } from '@/shared/types';
import { dayOfPeriod, inPeriod, periodBounds, periodLabel, periodLength, periodOf, shiftPeriod } from '@/shared/lib/cycle';
import { monthBars } from '@/shared/lib/insights';
import { budgetInterval, resolveTransactionBudget } from '@/shared/lib/budgets';
import { dueRecurring, typicalSpend } from '@/shared/lib/patterns';
import { roundMoney, subtractMoney, sumMoney } from '@/shared/lib/money';

export interface FinanceData {
    transactions: Transaction[];
    categories: Category[];
    budgets: Budget[];
    goals: Goal[];
    settings: AppSettings;
    incomeHidden: boolean;
}

/** Short stable names ("t12") for transactions, so the model can point at
 * one without copying a UUID, and the app can map it back. */
export class Refs {
    private byId = new Map<string, string>();
    private byRef = new Map<string, string>();

    ref(id: string): string {
        let r = this.byId.get(id);
        if (!r) {
            r = `t${this.byId.size + 1}`;
            this.byId.set(id, r);
            this.byRef.set(r, id);
        }
        return r;
    }

    id(ref: string): string | undefined {
        return this.byRef.get(ref.trim());
    }
}

const r2 = (n: number) => roundMoney(n);

export function row(t: Transaction, refs: Refs, names: Map<string, string>) {
    return { ref: refs.ref(t.id), date: t.date.slice(0, 10), type: t.type, amount: r2(t.amount), desc: t.description, category: names.get(t.categoryId) ?? null, categoryId: t.categoryId };
}

/** The numbers the assistant answers from: exact totals the app computed,
 * never a sample it would have to add up. Income is left out entirely while
 * it is locked. */
export function buildContext(data: FinanceData, today: Date, refs: Refs) {
    const { transactions, categories, budgets, goals, settings, incomeHidden } = data;
    const startDay = settings.cycleStartDay;
    const names = new Map(categories.map(c => [c.id, c.name]));
    const visible = incomeHidden ? transactions.filter(t => t.type !== 'income') : transactions;
    const month = periodOf(today, startDay);
    const bounds = periodBounds(month, startDay);

    const byCategory = (key: string) => {
        const within = inPeriod(key, startDay);
        const totals = new Map<string, number[]>();
        for (const t of transactions) {
            if (t.type !== 'expense' || !within(t.date)) continue;
            totals.set(t.categoryId, [...(totals.get(t.categoryId) ?? []), t.amount]);
        }
        return [...totals].map(([id, amounts]) => ({ categoryId: id, name: names.get(id) ?? '?', spent: sumMoney(amounts) }))
            .sort((a, b) => b.spent - a.spent);
    };

    const typical = categories.filter(c => c.type !== 'income').map(c => {
        const t = typicalSpend(transactions, [c.id], month, startDay);
        return t ? { categoryId: c.id, name: c.name, perMonth: t.typical, months: t.periods.length } : null;
    }).filter(Boolean);

    const activeBudgets = budgets.filter(b => {
        const { end } = budgetInterval(b, startDay);
        return b.timelineType === 'monthly' ? b.month >= shiftPeriod(month, -1) : differenceInCalendarDays(end, today) >= -31;
    }).map(b => {
        const spent = sumMoney(transactions.filter(t => t.type === 'expense' && resolveTransactionBudget(t, budgets, startDay) === b.id).map(t => t.amount));
        const { start, end } = budgetInterval(b, startDay);
        return {
            id: b.id, name: b.name, amount: r2(b.amount), spent, left: subtractMoney(b.amount, spent),
            period: b.timelineType === 'monthly' ? periodLabel(b.month, startDay) : `${format(start, 'd MMM yyyy')} – ${format(end, 'd MMM yyyy')}`,
            month: b.timelineType === 'monthly' ? b.month : null,
            categories: b.categoryIds.map(id => names.get(id) ?? id),
            categoryIds: b.categoryIds,
        };
    });

    const months = monthBars(transactions, month, startDay, 6).map(m => ({
        month: m.month, label: m.label, spent: m.spent, ...(incomeHidden ? {} : { income: m.income }),
    }));

    return {
        today: format(today, 'yyyy-MM-dd (EEEE)'),
        currency: `${settings.currency} (${settings.currencySymbol})`,
        thisMonth: {
            key: month,
            label: periodLabel(month, startDay),
            from: bounds.from,
            to: bounds.to,
            day: dayOfPeriod(today, month, startDay),
            days: periodLength(month, startDay),
            cycleStartsOnDay: startDay,
        },
        incomeHidden,
        ...(incomeHidden ? {} : { monthlyIncomeGoal: settings.monthlyIncomeGoal || null }),
        categories: categories.map(c => ({ id: c.id, name: c.name, type: c.type })),
        months,
        spendByCategory: { thisMonth: byCategory(month), lastMonth: byCategory(shiftPeriod(month, -1)) },
        typicalMonthlySpend: typical,
        budgets: activeBudgets,
        goals: goals.map(g => ({ id: g.id, name: g.name, target: r2(g.targetAmount), saved: r2(g.currentAmount), deadline: g.deadline, status: g.status })),
        billsDue: dueRecurring(visible, today).map(d => ({ desc: d.description, amount: d.amount, type: d.type, expected: format(d.expected, 'yyyy-MM-dd'), overdue: d.overdue })),
        recent: visible.slice(0, 40).map(t => row(t, refs, names)),
        totalEntries: visible.length,
        firstEntry: visible.length ? visible[visible.length - 1].date.slice(0, 10) : null,
    };
}

export interface Lookup {
    type: 'income' | 'expense' | null;
    text: string | null;
    categoryId: string | null;
    from: string;
    to: string;
    list: boolean;
}

/** Answers one lookup exactly, over every entry. */
export function runLookup(q: Lookup, data: FinanceData, refs: Refs) {
    if (q.type === 'income' && data.incomeHidden) return { error: 'Income is hidden while it is locked.' };
    const names = new Map(data.categories.map(c => [c.id, c.name]));
    const words = (q.text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const from = q.from.slice(0, 10);
    const to = q.to.slice(0, 10);
    const matches = data.transactions.filter(t => {
        if (data.incomeHidden && t.type === 'income') return false;
        if (q.type && t.type !== q.type) return false;
        if (q.categoryId && t.categoryId !== q.categoryId) return false;
        const d = t.date.slice(0, 10);
        if (d < from || d > to) return false;
        const desc = `${t.description} ${t.notes ?? ''}`.toLowerCase();
        return words.every(w => desc.includes(w));
    });
    const byCategory = new Map<string, number[]>();
    const byMonth = new Map<string, number[]>();
    for (const t of matches) {
        byCategory.set(t.categoryId, [...(byCategory.get(t.categoryId) ?? []), t.amount]);
        const m = periodOf(parseISO(t.date.slice(0, 10)), data.settings.cycleStartDay);
        byMonth.set(m, [...(byMonth.get(m) ?? []), t.amount]);
    }
    return {
        query: q,
        count: matches.length,
        total: sumMoney(matches.map(t => t.amount)),
        byCategory: [...byCategory].map(([id, a]) => ({ name: names.get(id) ?? id, total: sumMoney(a), count: a.length })).sort((a, b) => b.total - a.total).slice(0, 8),
        ...(byMonth.size > 1 && { byMonth: [...byMonth].map(([m, a]) => ({ month: m, total: sumMoney(a) })).sort((a, b) => a.month.localeCompare(b.month)) }),
        ...(q.list && { items: matches.slice(0, 40).map(t => row(t, refs, names)) }),
    };
}
