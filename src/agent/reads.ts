import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import type { Budget, Goal, Transaction } from '@/shared/types';
import { budgetInterval, resolveTransactionBudget } from '@/shared/lib/budgets';
import { newestFirst, oldestFirst } from '@/shared/lib/days';
import { dayOfPeriod, periodBounds, periodLabel, periodLength, periodOf, shiftPeriod } from '@/shared/lib/cycle';
import { notes } from '@/shared/lib/insights';
import { roundMoney, subtractMoney, sumMoney } from '@/shared/lib/money';
import { dueRecurring, typicalSpend } from '@/shared/lib/patterns';
import {
    AgentError, BEGINNING, findCategory, inRange, likeness, readMonth, readRange, sayDay, shortId, ymd, type Ctx, type Range, type Span,
} from '@/agent/context';

const total = (list: Transaction[]) => sumMoney(list.map(t => t.amount));
const spending = (list: Transaction[]) => list.filter(t => t.type === 'expense');
const earning = (list: Transaction[]) => list.filter(t => t.type === 'income');

export const INCOME_OFF = 'The user has turned income off for this agent. They can turn it on in Pace, under Settings, Voice agent.';

export const entry = (ctx: Ctx, t: Transaction) => ({
    id: shortId(t.id), date: sayDay(ctx, t.date.slice(0, 10)), what: t.description, amount: t.amount, category: ctx.categoryName(t.categoryId),
    ...(t.type === 'income' && { type: 'income' }),
    ...(t.notes && { notes: t.notes }),
    ...(t.tags?.length && { tags: t.tags }),
});

function groupBy(list: Transaction[], keyOf: (t: Transaction) => string): Map<string, Transaction[]> {
    const groups = new Map<string, Transaction[]>();
    for (const t of list) {
        const k = keyOf(t);
        const g = groups.get(k);
        if (g) g.push(t);
        else groups.set(k, [t]);
    }
    return groups;
}

const groupTotals = (list: Transaction[], keyOf: (t: Transaction) => string) =>
    [...groupBy(list, keyOf)].map(([name, g]) => ({ name, total: total(g), entries: g.length }));

/** Budgets covering a budgeting month: its own, and custom ones that overlap it. */
export function budgetsIn(ctx: Ctx, month: string): Budget[] {
    const { from, to } = periodBounds(month, ctx.startDay);
    return ctx.budgets.filter(b => (b.timelineType === 'monthly' ? b.month === month : !!b.startDate && !!b.endDate && b.startDate <= to && b.endDate >= from));
}

export function budgetRows(ctx: Ctx, budgets: Budget[]) {
    const spent = groupBy(spending(ctx.transactions), t => resolveTransactionBudget(t, ctx.budgets, ctx.startDay) ?? '');
    return budgets.map(b => {
        const used = total(spent.get(b.id) ?? []);
        const { start, end } = budgetInterval(b, ctx.startDay);
        const daysLeft = differenceInCalendarDays(end, ctx.today) + 1;
        const left = subtractMoney(b.amount, used);
        return {
            name: b.name, limit: b.amount, spent: used, left,
            ...(left > 0 && daysLeft > 0 && ctx.today >= start && { perDayLeft: Math.floor(left / daysLeft) }),
            ...(b.timelineType === 'custom' && { from: b.startDate, to: b.endDate }),
        };
    });
}

export function goalRow(ctx: Ctx, g: Goal) {
    const left = subtractMoney(g.targetAmount, g.currentAmount);
    const months = Math.max(1, Math.ceil(differenceInCalendarDays(parseISO(g.deadline), ctx.today) / 30.44));
    return {
        name: g.name, saved: g.currentAmount, target: g.targetAmount, deadline: sayDay(ctx, g.deadline),
        ...(left <= 0 ? { status: 'reached' } : g.deadline < ctx.day ? { status: 'deadline passed' } : { saveMonthly: Math.ceil(left / months) }),
    };
}

const noteLines = (ctx: Ctx): string[] => notes(ctx.transactions, ctx.budgets, ctx.month, ctx.today, ctx.startDay).map(n => {
    if (n.kind === 'category-up') return `${ctx.categoryName(n.categoryId)} is ${n.pct}% (${ctx.money(n.delta)}) above the same days last month`;
    if (n.kind === 'big-one') return `${n.description} (${ctx.money(n.amount)}) is ${n.pct}% of this month's spending`;
    return n.already ? `${n.budgetName} is ${ctx.money(n.over)} over its budget` : `${n.budgetName} is heading about ${ctx.money(n.over)} over its budget`;
});

export function overview(ctx: Ctx) {
    const bounds = periodBounds(ctx.month, ctx.startDay);
    const list = ctx.transactions.filter(inRange(bounds));
    const out = spending(list);
    const spent = total(out);
    const income = total(earning(list));
    const day = dayOfPeriod(ctx.today, ctx.month, ctx.startDay);
    const sameDays = ctx.transactions.filter(inRange(periodBounds(shiftPeriod(ctx.month, -1), ctx.startDay, day)));
    const budgets = budgetRows(ctx, budgetsIn(ctx, ctx.month));
    return {
        today: format(ctx.today, 'yyyy-MM-dd, EEEE'),
        currency: ctx.settings.currency,
        month: `${periodLabel(ctx.month, ctx.startDay)}, ${periodLength(ctx.month, ctx.startDay) - day + 1} days left with today`,
        spent,
        spentToday: total(out.filter(t => t.date.slice(0, 10) === ctx.day)),
        spentByNowLastMonth: total(spending(sameDays)),
        ...(ctx.incomeHidden ? { income: 'hidden by the user' } : { income, kept: subtractMoney(income, spent), monthlyIncomeGoal: ctx.settings.monthlyIncomeGoal || null }),
        topCategories: groupTotals(out, t => ctx.categoryName(t.categoryId)).sort((a, b) => b.total - a.total).slice(0, 5).map(g => ({ name: g.name, spent: g.total })),
        budgets,
        ...(budgets.length > 0 && { leftInBudgets: sumMoney(budgets.map(b => b.left)) }),
        goals: ctx.goals.filter(g => g.status !== 'completed').slice(0, 6).map(g => goalRow(ctx, g)),
        billsDue: dueRecurring(ctx.transactions, ctx.today).map(d => ({ what: d.description, amount: d.amount, expected: sayDay(ctx, ymd(d.expected)), ...(d.type === 'income' && { type: 'income' }) })),
        worthSaying: noteLines(ctx),
        latest: ctx.transactions.filter(t => t.date.slice(0, 10) <= ctx.day).slice(0, 3).map(t => entry(ctx, t)),
    };
}

export interface SearchArgs extends Span {
    text?: string;
    category?: string;
    type?: 'expense' | 'income';
    minAmount?: number;
    maxAmount?: number;
    groupBy?: 'category' | 'description' | 'month' | 'day';
    sort?: 'newest' | 'oldest' | 'largest';
    limit?: number;
}

/** Past descriptions that sound like what was asked for. */
function alike(pool: Transaction[], text: string): string[] {
    return [...new Set(pool.map(t => t.description))]
        .map(d => ({ d, score: Math.max(likeness(d, text), ...d.split(/\s+/).map(w => likeness(w, text))) }))
        .filter(x => x.score >= 0.45).sort((x, y) => y.score - x.score).slice(0, 4).map(x => x.d);
}

export function search(ctx: Ctx, a: SearchArgs) {
    if (a.type === 'income' && ctx.incomeHidden) throw new AgentError(INCOME_OFF);
    const range = readRange(ctx, a, 'all');
    const category = a.category ? findCategory(ctx, a.category) : null;
    const words = (a.text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const pool = ctx.transactions.filter(t => (!a.type || t.type === a.type)
        && (!category || t.categoryId === category.id)
        && (a.minAmount === undefined || t.amount >= a.minAmount)
        && (a.maxAmount === undefined || t.amount <= a.maxAmount));
    const named = words.length === 0 ? pool : pool.filter(t => {
        const hay = `${t.description} ${t.notes ?? ''} ${(t.tags ?? []).join(' ')} ${ctx.categoryName(t.categoryId)}`.toLowerCase();
        return words.every(w => hay.includes(w));
    });
    const list = named.filter(inRange(range));

    if (list.length === 0) {
        const similar = named.length === 0 && a.text ? alike(pool, a.text) : [];
        return {
            period: range.label, entries: 0, total: 0,
            ...(similar.length > 0 && { didTheyMean: similar }),
            ...(named.length > 0 && { latestOutsidePeriod: entry(ctx, named[0]) }),
        };
    }

    const out = spending(list);
    const inc = earning(list);
    const sorted = [...list].sort(a.sort === 'largest' ? (x, y) => y.amount - x.amount
        : a.sort === 'oldest' ? oldestFirst : newestFirst);
    const limit = a.limit ?? (a.groupBy ? 0 : 8);
    const groups = a.groupBy ? groupTotals(out.length ? out : inc, t => (
        a.groupBy === 'category' ? ctx.categoryName(t.categoryId)
            : a.groupBy === 'month' ? periodOf(parseISO(t.date.slice(0, 10)), ctx.startDay)
                : a.groupBy === 'day' ? t.date.slice(0, 10) : t.description.trim().toLowerCase()
    )) : [];
    groups.sort(a.groupBy === 'month' || a.groupBy === 'day' ? (x, y) => y.name.localeCompare(x.name) : (x, y) => y.total - x.total);
    return {
        period: range.label,
        ...(category && { category: category.name }),
        entries: list.length,
        ...(out.length > 0 && { spent: total(out), average: roundMoney(total(out) / out.length) }),
        ...(inc.length > 0 && { income: total(inc) }),
        ...(a.groupBy && { groupedBy: a.groupBy, groups: groups.slice(0, 15), ...(groups.length > 15 && { groupsNotShown: groups.length - 15 }) }),
        ...(limit > 0 && { items: sorted.slice(0, limit).map(t => entry(ctx, t)), ...(list.length > limit && { itemsNotShown: list.length - limit }) }),
    };
}

export interface CompareArgs {
    period?: string;
    against?: string;
    category?: string;
}

const spanOf = (r: Range) => differenceInCalendarDays(parseISO(r.to), parseISO(r.from)) + 1;

/** What to compare a period with when nobody said: the one before it, cut to
 * the same number of days while the period is still running. */
function withPrevious(ctx: Ctx, r: Range): [Range, Range] {
    if (r.from === BEGINNING) throw new AgentError('Nothing comes before all time. Choose a shorter period, or say what to compare with.');
    const running = r.from <= ctx.day && r.to > ctx.day;
    const now = running ? { ...r, to: ctx.day, label: `${r.label} so far` } : r;
    const days = spanOf(now);
    if (r.month) {
        const before = shiftPeriod(r.month, -1);
        const name = periodLabel(before, ctx.startDay);
        return [now, { ...periodBounds(before, ctx.startDay, running ? days : null), label: running ? `the first ${days} days of ${name}` : name }];
    }
    const from = addDays(parseISO(r.from), -spanOf(r));
    return [now, { from: ymd(from), to: ymd(addDays(from, days - 1)), label: running ? `the first ${days} days of the one before` : 'the one before' }];
}

export function compare(ctx: Ctx, a: CompareArgs) {
    const range = readRange(ctx, { period: a.period }, 'this_month');
    const [now, then] = a.against ? [range, readRange(ctx, { period: a.against }, 'last_month')] : withPrevious(ctx, range);
    const category = a.category ? findCategory(ctx, a.category) : null;
    const pick = (r: Range) => ctx.transactions.filter(t => (!category || t.categoryId === category.id) && inRange(r)(t));
    const x = pick(now);
    const y = pick(then);
    const spentNow = total(spending(x));
    const spentThen = total(spending(y));
    const change = subtractMoney(spentNow, spentThen);
    const keyOf = (t: Transaction) => (category ? t.description.trim() : ctx.categoryName(t.categoryId));
    const after = new Map(groupTotals(spending(x), keyOf).map(g => [g.name, g.total]));
    const before = new Map(groupTotals(spending(y), keyOf).map(g => [g.name, g.total]));
    const moves = [...new Set([...after.keys(), ...before.keys()])]
        .map(name => ({ name, now: after.get(name) ?? 0, then: before.get(name) ?? 0, change: subtractMoney(after.get(name) ?? 0, before.get(name) ?? 0) }))
        .filter(m => m.change !== 0).sort((p, q) => Math.abs(q.change) - Math.abs(p.change)).slice(0, 6);
    const side = (r: Range, list: Transaction[], spent: number) => ({
        period: r.label, spent, ...(!ctx.incomeHidden && !category && { income: total(earning(list)) }),
    });
    return {
        ...(category && { category: category.name }),
        now: side(now, x, spentNow),
        then: side(then, y, spentThen),
        change,
        ...(spentThen > 0 && { changePercent: Math.round((change / spentThen) * 100) }),
        biggestChanges: moves,
    };
}

export function budgetsFor(ctx: Ctx, a: { month?: string }) {
    const month = readMonth(ctx, a.month);
    const list = budgetsIn(ctx, month);
    const rows = budgetRows(ctx, list).map((r, i) => {
        const covers = list[i].categoryIds.map(ctx.categoryName);
        return { ...r, ...(covers.join() !== r.name && { categories: covers }) };
    });
    const covered = new Set(list.flatMap(b => b.categoryIds));
    const outside = spending(ctx.transactions.filter(inRange(periodBounds(month, ctx.startDay))))
        .filter(t => !resolveTransactionBudget(t, ctx.budgets, ctx.startDay));
    const typical = ctx.categories.filter(c => c.type !== 'income').flatMap(c => {
        const t = typicalSpend(ctx.transactions, [c.id], ctx.month, ctx.startDay);
        return t ? [{ category: c.name, perMonth: t.typical, ...(!covered.has(c.id) && { noBudget: true }) }] : [];
    });
    const shown = new Set(typical.map(t => t.category));
    return {
        month: periodLabel(month, ctx.startDay),
        budgets: rows,
        ...(rows.length > 0 && { totalLimit: sumMoney(rows.map(r => r.limit)), totalSpent: sumMoney(rows.map(r => r.spent)), totalLeft: sumMoney(rows.map(r => r.left)) }),
        spentOutsideBudgets: total(outside),
        typicalMonthlySpend: typical,
        otherCategories: ctx.categories.filter(c => !shown.has(c.name)).map(c => (c.type === 'income' ? `${c.name} (income)` : c.name)),
        ...(!ctx.incomeHidden && { monthlyIncomeGoal: ctx.settings.monthlyIncomeGoal || null }),
    };
}

export const recentChanges = (ctx: Ctx) => ({
    changes: ctx.changes.slice(0, 10).map(c => ({ id: c.id, what: c.summary, at: c.at, ...(c.undone && { undone: true }) })),
});
