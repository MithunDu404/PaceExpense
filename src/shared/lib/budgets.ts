import { endOfDay, parseISO } from 'date-fns';
import type { Budget, Transaction } from '@/shared/types';
import { periodEnd, periodStart } from '@/shared/lib/cycle';

/** A monthly budget covers the budgeting month its `month` key names, so it
 * follows the user's pay cycle (`startDay`, from settings). */
export function budgetInterval(budget: Budget, startDay: number): { start: Date; end: Date } {
    if (budget.timelineType === 'custom' && budget.startDate && budget.endDate) {
        return { start: parseISO(budget.startDate), end: endOfDay(parseISO(budget.endDate)) };
    }
    return { start: periodStart(budget.month, startDay), end: periodEnd(budget.month, startDay) };
}

/** Effective budget for a transaction: an explicit budgetId wins; otherwise
 * the first budget (in creation order) whose categories include the
 * transaction's category and whose timeline contains its date. Income never
 * resolves to a budget unless assigned explicitly. */
export function resolveTransactionBudget(transaction: Transaction, budgets: Budget[], startDay: number): string | undefined {
    if (transaction.budgetId) return transaction.budgetId;
    if (transaction.type !== 'expense') return undefined;

    const date = parseISO(transaction.date);
    for (const budget of budgets) {
        if (!budget.categoryIds.includes(transaction.categoryId)) continue;
        const { start, end } = budgetInterval(budget, startDay);
        if (date >= start && date <= end) return budget.id;
    }
    return undefined;
}

/** A budget's categories once one of them is gone: replaced by another, or dropped. */
export function swapCategory(categoryIds: string[], from: string, to?: string): string[] {
    return [...new Set(categoryIds.flatMap(id => (id !== from ? [id] : to ? [to] : [])))];
}
