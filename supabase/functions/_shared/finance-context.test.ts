import { describe, expect, it } from 'vitest';
import {
  budgetRange,
  budgetSpend,
  detectRecurringBills,
  localToday,
  recentPeriods,
  resolveBudgetId,
  summarizeMonths,
  withoutIncome,
  type BudgetRow,
  type FinanceContextPayload,
  type MonthlySummaryRow,
  type TransactionRow,
} from './finance-context.ts';
import { parseISO } from 'date-fns';
import { periodOf } from '../../../src/shared/lib/cycle.ts';
import { resolveTransactionBudget } from '../../../src/shared/lib/budgets.ts';
import type { Budget, Transaction } from '../../../src/shared/types/index.ts';

const budgets: BudgetRow[] = [
  { id: 'dec-food', name: 'Food', category_ids: ['food'], amount: 500, month: '2026-12', timeline_type: 'monthly', start_date: null, end_date: null },
  { id: 'dec-food-2', name: 'Food again', category_ids: ['food'], amount: 500, month: '2026-12', timeline_type: 'monthly', start_date: null, end_date: null },
  { id: 'trip', name: 'Trip', category_ids: ['travel'], amount: 900, month: null, timeline_type: 'custom', start_date: '2026-12-05', end_date: '2026-12-12' },
];

const transactions: TransactionRow[] = [
  { id: '1', amount: 0.1, type: 'expense', category_id: 'food', description: 'snack', date: '2026-12-01' },
  { id: '2', amount: 0.2, type: 'expense', category_id: 'food', description: 'snack', date: '2026-12-31' },
  { id: '3', amount: 300, type: 'expense', category_id: 'travel', description: 'train', date: '2026-12-12' },
  { id: '4', amount: 50, type: 'expense', category_id: 'travel', description: 'cab', date: '2026-12-13' },
  { id: '5', amount: 70, type: 'expense', category_id: 'food', description: 'dinner', date: '2026-12-02', budget_id: 'trip' },
  { id: '6', amount: 9999, type: 'income', category_id: 'food', description: 'salary', date: '2026-12-01' },
  { id: '7', amount: 10, type: 'expense', category_id: 'food', description: 'old', date: '2026-11-30' },
];

function toClientBudget(row: BudgetRow): Budget {
  return {
    id: row.id,
    name: row.name ?? '',
    categoryIds: row.category_ids ?? [],
    amount: row.amount,
    month: row.month ?? '',
    timelineType: row.timeline_type ?? 'monthly',
    startDate: row.start_date ?? undefined,
    endDate: row.end_date ?? undefined,
  };
}

function toClientTransaction(row: TransactionRow): Transaction {
  return {
    id: row.id,
    amount: row.amount,
    type: row.type,
    categoryId: row.category_id,
    description: row.description,
    date: row.date,
    budgetId: row.budget_id ?? undefined,
  };
}

describe('finance context', () => {
  it('resolves budgets exactly like the client rule', () => {
    const clientBudgets = budgets.map(toClientBudget);
    for (const startDay of [1, 5, 25, 28]) {
      for (const transaction of transactions) {
        expect(resolveBudgetId(transaction, budgets, startDay)).toBe(resolveTransactionBudget(toClientTransaction(transaction), clientBudgets, startDay));
      }
    }
  });

  it('computes inclusive month and custom ranges', () => {
    expect(budgetRange(budgets[0], 1)).toEqual({ start: '2026-12-01', end: '2026-12-31' });
    expect(budgetRange(budgets[0], 25)).toEqual({ start: '2026-12-25', end: '2027-01-24' });
    expect(budgetRange(budgets[2], 25)).toEqual({ start: '2026-12-05', end: '2026-12-12' });
  });

  it('sums budget spend exactly, counting each transaction once', () => {
    const spend = budgetSpend(transactions, budgets, 1);
    expect(spend.get('dec-food')).toBe(0.3);
    expect(spend.get('dec-food-2')).toBeUndefined();
    expect(spend.get('trip')).toBe(370);
  });

  it('builds exact monthly totals from the SQL summary rows', () => {
    const rows: MonthlySummaryRow[] = [
      { month: '2026-11', type: 'expense', category_id: 'food', total: 10, tx_count: 1 },
      { month: '2026-12', type: 'income', category_id: 'salary', total: 9999, tx_count: 1 },
      { month: '2026-12', type: 'expense', category_id: 'food', total: 0.1, tx_count: 1 },
      { month: '2026-12', type: 'expense', category_id: 'travel', total: 0.2, tx_count: 2 },
    ];
    const result = summarizeMonths(rows, ['2026-11', '2026-12']);
    expect(result.trend).toEqual([
      { m: '2026-11', i: 0, e: 10 },
      { m: '2026-12', i: 9999, e: 0.3 },
    ]);
    expect(result.currentCount).toBe(4);
    expect(result.currentExpenseByCategory).toHaveLength(2);
  });

  it('flags repeated same-amount bills as recurring', () => {
    const bills: TransactionRow[] = ['2026-10-05', '2026-11-05', '2026-12-05'].map((date, index) => ({
      id: `n${index}`, amount: 649, type: 'expense', category_id: 'bills', description: 'Netflix 123', date,
    }));
    const [bill] = detectRecurringBills(bills);
    expect(bill).toMatchObject({ a: 649, p: 'netflix', n: 3, interval: 31, next: '2027-01-05' });
  });

  it('strips every income figure when income is PIN-locked', () => {
    const payload: FinanceContextPayload = {
      meta: { generatedAt: '2026-12-10T00:00:00.000Z', month: '2026-12', from: '2026-12-01', to: '2026-12-31' },
      summary: { income: 98765.43, expense: 120, balance: 98645.43, transactions: 3, activeBudgets: 0, activeGoals: 0, recurringBills: 0 },
      trend: [{ m: '2026-12', i: 98765.43, e: 120 }],
      cat: [{ n: 'Food', e: 120 }],
      tx: [['2026-12-01', 'i', 98765.43, 'Salary', 'salary'], ['2026-12-02', 'e', 120, 'Food', 'lunch']],
      bd: [],
      go: [],
      rb: [],
    };
    const serialized = JSON.stringify(withoutIncome(payload));
    expect(serialized).not.toContain('98765');
    expect(serialized).not.toContain('98645');
    expect(serialized).not.toContain('Salary');
    expect(serialized).toContain('lunch');
  });

  it('names the current month like the app does, pay cycles included', () => {
    for (const startDay of [1, 10, 25, 28]) {
      for (const day of ['2026-01-01', '2026-03-09', '2026-03-10', '2026-12-24', '2026-12-25', '2026-12-31']) {
        expect(recentPeriods(day, startDay, 1)).toEqual([periodOf(parseISO(day), startDay)]);
      }
    }
    expect(recentPeriods('2026-02-03', 25, 3)).toEqual(['2025-11', '2025-12', '2026-01']);
  });

  it("uses the person's own date only when it can be today somewhere", () => {
    const now = new Date('2026-12-11T20:00:00Z');
    expect(localToday('2026-12-12', now)).toBe('2026-12-12');
    expect(localToday('2026-12-25', now)).toBe('2026-12-11');
    expect(localToday(undefined, now)).toBe('2026-12-11');
  });
});
