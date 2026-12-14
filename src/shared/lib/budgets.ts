import { endOfDay, parseISO } from 'date-fns';
import type { Budget, Transaction } from '@/shared/types';
import { periodBounds, periodEnd, periodStart } from '@/shared/lib/cycle';

/** A monthly budget covers the budgeting month its `month` key names, so it
 * follows the user's pay cycle (`startDay`, from settings). */
export function budgetInterval(budget: Budget, startDay: number): { start: Date; end: Date } {
    if (budget.timelineType === 'custom' && budget.startDate && budget.endDate) {
        return { start: parseISO(budget.startDate), end: endOfDay(parseISO(budget.endDate)) };
    }
    return { start: periodStart(budget.month, startDay), end: periodEnd(budget.month, startDay) };
}

interface Coverage {
    id: string;
    from: string;
    to: string;
}

// Looking a budget up happens for every entry, so each list of budgets is
// sorted by category once. Lists are replaced when a budget changes, never edited.
const coverage = new WeakMap<Budget[], { startDay: number; byCategory: Map<string, Coverage[]> }>();

function coverageOf(budgets: Budget[], startDay: number): Map<string, Coverage[]> {
    const known = coverage.get(budgets);
    if (known?.startDay === startDay) return known.byCategory;
    const byCategory = new Map<string, Coverage[]>();
    for (const b of budgets) {
        const custom = b.timelineType === 'custom' && b.startDate && b.endDate;
        if (!custom && !b.month) continue;
        const { from, to } = custom ? { from: b.startDate!, to: b.endDate! } : periodBounds(b.month, startDay);
        for (const categoryId of b.categoryIds) {
            const list = byCategory.get(categoryId);
            if (list) list.push({ id: b.id, from, to });
            else byCategory.set(categoryId, [{ id: b.id, from, to }]);
        }
    }
    coverage.set(budgets, { startDay, byCategory });
    return byCategory;
}

/** Effective budget for a transaction: an explicit budgetId wins; otherwise
 * the first budget (in creation order) whose categories include the
 * transaction's category and whose timeline contains its date. Income never
 * resolves to a budget unless assigned explicitly. */
export function resolveTransactionBudget(transaction: Transaction, budgets: Budget[], startDay: number): string | undefined {
    if (transaction.budgetId) return transaction.budgetId;
    if (transaction.type !== 'expense') return undefined;
    const day = transaction.date.slice(0, 10);
    return coverageOf(budgets, startDay).get(transaction.categoryId)?.find(c => day >= c.from && day <= c.to)?.id;
}

/** A budget's categories once one of them is gone: replaced by another, or dropped. */
export function swapCategory(categoryIds: string[], from: string, to?: string): string[] {
    return [...new Set(categoryIds.flatMap(id => (id !== from ? [id] : to ? [to] : [])))];
}
