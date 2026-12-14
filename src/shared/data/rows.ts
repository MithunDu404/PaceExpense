import { roundMoney } from '@/shared/lib/money';
import { clampStartDay } from '@/shared/lib/cycle';
import type { AppSettings, Budget, Category, Goal, Transaction, TransactionType } from '@/shared/types';
import type { Tables } from '@/shared/types/database';

// The only place database columns and app types meet. Used by the cloud data
// layer and by the voice agent's server, so both read and write the same way.

export type Row<T extends 'transactions' | 'categories' | 'budgets'> = Omit<Tables<T>, 'user_id' | 'created_at'>;
export type GoalRow = Omit<Tables<'goals'>, 'user_id'>;
export type SettingsRow = Omit<Tables<'settings'>, 'user_id' | 'updated_at' | 'income_pin_hash'> & { income_pin_hash?: string | null };

export const toTransaction = (row: Row<'transactions'>): Transaction => ({
    id: row.id,
    amount: row.amount,
    type: row.type as TransactionType,
    categoryId: row.category_id,
    description: row.description,
    date: row.date,
    notes: row.notes ?? undefined,
    tags: row.tags ?? undefined,
    budgetId: row.budget_id ?? undefined,
    currency: row.currency ?? undefined,
});

/** Entries as the SQL function user_data sends them: one list per column. */
export type TransactionColumns = { [K in keyof Row<'transactions'>]: Row<'transactions'>[K][] };

export const toTransactions = (c: TransactionColumns): Transaction[] => c.id.map((id, i) => toTransaction({
    id, amount: c.amount[i], type: c.type[i], category_id: c.category_id[i], description: c.description[i], date: c.date[i],
    notes: c.notes[i], tags: c.tags[i], budget_id: c.budget_id[i], currency: c.currency[i],
}));

export const fromTransaction = (t: Transaction) => ({
    id: t.id,
    amount: roundMoney(t.amount),
    type: t.type,
    category_id: t.categoryId,
    description: t.description,
    date: t.date,
    notes: t.notes ?? null,
    tags: t.tags ?? null,
    budget_id: t.budgetId ?? null,
    currency: t.currency ?? null,
});

export const toCategory = (row: Row<'categories'>): Category => ({
    id: row.id,
    name: row.name,
    icon: row.icon,
    color: row.color,
    type: row.type as Category['type'],
});

export const fromCategory = (c: Category) => ({ id: c.id, name: c.name, icon: c.icon, color: c.color, type: c.type });

export const toBudget = (row: Row<'budgets'>): Budget => ({
    id: row.id,
    name: row.name ?? '',
    categoryIds: row.category_ids ?? [],
    amount: row.amount,
    month: row.month ?? '',
    timelineType: (row.timeline_type as Budget['timelineType']) ?? 'monthly',
    startDate: row.start_date ?? undefined,
    endDate: row.end_date ?? undefined,
});

export const fromBudget = (b: Budget) => ({
    id: b.id,
    name: b.name,
    category_ids: b.categoryIds,
    amount: roundMoney(b.amount),
    month: b.month,
    timeline_type: b.timelineType,
    start_date: b.startDate ?? null,
    end_date: b.endDate ?? null,
});

export const toGoal = (row: GoalRow): Goal => ({
    id: row.id,
    name: row.name,
    targetAmount: row.target_amount,
    currentAmount: row.current_amount ?? 0,
    deadline: row.deadline,
    categoryId: row.category_id ?? undefined,
    status: (row.status as Goal['status']) ?? 'active',
    createdAt: row.created_at ?? '',
    updatedAt: row.updated_at ?? '',
});

export const fromGoal = (g: Goal) => ({
    id: g.id,
    name: g.name,
    target_amount: roundMoney(g.targetAmount),
    current_amount: roundMoney(g.currentAmount),
    deadline: g.deadline,
    category_id: g.categoryId ?? null,
    status: g.status,
    updated_at: new Date().toISOString(),
});

export const toSettings = (row: SettingsRow): AppSettings => ({
    currency: row.currency,
    currencySymbol: row.currency_symbol,
    theme: 'dark',
    monthlyIncomeGoal: row.monthly_income_goal,
    incomePinEnabled: row.income_pin_enabled ?? false,
    incomePinHash: row.income_pin_hash ?? null,
    cycleStartDay: row.cycle_start_day,
});

export const fromSettings = (s: AppSettings) => ({
    currency: s.currency,
    currency_symbol: s.currencySymbol,
    monthly_income_goal: roundMoney(s.monthlyIncomeGoal),
    income_pin_enabled: s.incomePinEnabled,
    income_pin_hash: s.incomePinHash,
    cycle_start_day: clampStartDay(s.cycleStartDay),
});
