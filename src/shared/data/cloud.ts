import { supabase } from '@/shared/lib/supabase';
import { roundMoney } from '@/shared/lib/money';
import { clampStartDay } from '@/shared/lib/cycle';
import type { Transaction, Category, Budget, AppSettings, Goal, TransactionType } from '@/shared/types';
import type { Tables } from '@/shared/types/database';
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS, type DataLayer, type RestoreData } from '@/shared/data/types';

export { DEFAULT_CATEGORIES };

export class DataError extends Error {
    constructor(operation: string, cause: { message: string }) {
        super(`${operation} failed: ${cause.message}`);
        this.name = 'DataError';
    }
}

function check(operation: string, error: { message: string } | null): void {
    if (error) throw new DataError(operation, error);
}

// PostgREST caps every select at the project's max-rows setting (1000 by
// default) and returns the truncated set without an error, so lists that can
// grow are read page by page until a short page comes back.
const PAGE_SIZE = 1000;

async function fetchAllPages<T>(
    operation: string,
    page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
    const rows: T[] = [];
    for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await page(from, from + PAGE_SIZE - 1);
        check(operation, error);
        const batch = data ?? [];
        rows.push(...batch);
        if (batch.length < PAGE_SIZE) return rows;
    }
}

// ─── New user initialization ───────────────────────────────────────────────
// Keyed in-flight guard: React StrictMode double-invokes mount effects in
// dev, which used to race two overlapping calls past the "already seeded?"
// check before either insert landed, duplicating every default category.
// This collapses concurrent calls for the same user into one shared promise.
const initializeInFlight = new Map<string, Promise<void>>();

export async function initializeUserData(userId: string): Promise<void> {
    const inFlight = initializeInFlight.get(userId);
    if (inFlight) return inFlight;

    const promise = seedUserData(userId).finally(() => {
        initializeInFlight.delete(userId);
    });
    initializeInFlight.set(userId, promise);
    return promise;
}

// Only a first run (no settings row) or an empty category list is seeded, so a
// default the user deleted or renamed stays that way.
async function seedUserData(userId: string): Promise<void> {
    const { data: existingSettings, error: settingsError } = await supabase
        .from('settings')
        .select('user_id')
        .eq('user_id', userId)
        .maybeSingle();
    check('Checking existing settings', settingsError);

    const { data: existing, error: catError } = await supabase
        .from('categories')
        .select('name')
        .eq('user_id', userId);
    check('Checking existing categories', catError);

    const existingNames = new Set((existing ?? []).map(c => c.name.trim().toLowerCase()));

    const toInsert = DEFAULT_CATEGORIES
        .filter(c => !existingNames.has(c.name.trim().toLowerCase()))
        .map(c => ({
            id: crypto.randomUUID(),
            user_id: userId,
            ...c,
        }));

    if (toInsert.length > 0 && (!existingSettings || existingNames.size === 0)) {
        const { error } = await supabase.from('categories').insert(toInsert);
        check('Seeding default categories', error);
    }

    if (!existingSettings) {
        const { error } = await supabase.from('settings').insert({
            user_id: userId,
            currency: DEFAULT_SETTINGS.currency,
            currency_symbol: DEFAULT_SETTINGS.currencySymbol,
            monthly_income_goal: DEFAULT_SETTINGS.monthlyIncomeGoal,
            income_pin_enabled: DEFAULT_SETTINGS.incomePinEnabled,
            income_pin_hash: DEFAULT_SETTINGS.incomePinHash,
            cycle_start_day: DEFAULT_SETTINGS.cycleStartDay,
        });
        check('Seeding default settings', error);
    }
}

// ─── Transactions ──────────────────────────────────────────────────────────
function toTransaction(row: Tables<'transactions'>): Transaction {
    return {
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
    };
}

export async function getTransactions(userId: string): Promise<Transaction[]> {
    const rows = await fetchAllPages('Loading transactions', (from, to) =>
        supabase
            .from('transactions')
            .select('*')
            .eq('user_id', userId)
            .order('date', { ascending: false })
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to),
    );
    return rows.map(toTransaction);
}

export async function saveTransaction(userId: string, transaction: Transaction): Promise<void> {
    const { error } = await supabase.from('transactions').upsert({
        id: transaction.id,
        user_id: userId,
        amount: roundMoney(transaction.amount),
        type: transaction.type,
        category_id: transaction.categoryId,
        description: transaction.description,
        date: transaction.date,
        notes: transaction.notes ?? null,
        tags: transaction.tags ?? null,
        budget_id: transaction.budgetId ?? null,
        currency: transaction.currency ?? null,
    });
    check('Saving transaction', error);
}

export async function deleteTransaction(userId: string, id: string): Promise<void> {
    const { error } = await supabase
        .from('transactions')
        .delete()
        .eq('id', id)
        .eq('user_id', userId);
    check('Deleting transaction', error);
}

// ─── Categories ───────────────────────────────────────────────────────────
export async function getCategories(userId: string): Promise<Category[]> {
    const rows = await fetchAllPages('Loading categories', (from, to) =>
        supabase
            .from('categories')
            .select('*')
            .eq('user_id', userId)
            .order('created_at', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to),
    );
    return rows.map(row => ({
        id: row.id,
        name: row.name,
        icon: row.icon,
        color: row.color,
        type: row.type as Category['type'],
    }));
}

export async function saveCategory(userId: string, category: Category): Promise<void> {
    const { error } = await supabase.from('categories').upsert({
        id: category.id,
        user_id: userId,
        name: category.name,
        icon: category.icon,
        color: category.color,
        type: category.type,
    });
    check('Saving category', error);
}

export async function deleteCategory(userId: string, id: string): Promise<void> {
    const { error } = await supabase
        .from('categories')
        .delete()
        .eq('id', id)
        .eq('user_id', userId);
    check('Deleting category', error);
    for (const b of await getBudgets(userId)) {
        if (b.categoryIds.includes(id)) await saveBudget(userId, { ...b, categoryIds: b.categoryIds.filter(c => c !== id) });
    }
}

// ─── Budgets ──────────────────────────────────────────────────────────────
export async function getBudgets(userId: string): Promise<Budget[]> {
    const rows = await fetchAllPages('Loading budgets', (from, to) =>
        supabase
            .from('budgets')
            .select('*')
            .eq('user_id', userId)
            .order('created_at', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to),
    );
    return rows.map(row => ({
        id: row.id,
        name: row.name ?? '',
        categoryIds: row.category_ids ?? [],
        amount: row.amount,
        month: row.month ?? '',
        timelineType: (row.timeline_type as Budget['timelineType']) ?? 'monthly',
        startDate: row.start_date ?? undefined,
        endDate: row.end_date ?? undefined,
    }));
}

export async function saveBudget(userId: string, budget: Budget): Promise<void> {
    const { error } = await supabase.from('budgets').upsert({
        id: budget.id,
        user_id: userId,
        name: budget.name,
        category_ids: budget.categoryIds,
        amount: roundMoney(budget.amount),
        month: budget.month,
        timeline_type: budget.timelineType,
        start_date: budget.startDate ?? null,
        end_date: budget.endDate ?? null,
    });
    check('Saving budget', error);
}

export async function deleteBudget(userId: string, id: string): Promise<void> {
    const { error } = await supabase
        .from('budgets')
        .delete()
        .eq('id', id)
        .eq('user_id', userId);
    check('Deleting budget', error);
}

// ─── Settings ─────────────────────────────────────────────────────────────
export async function getSettings(userId: string): Promise<AppSettings> {
    const { data, error } = await supabase
        .from('settings')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
    check('Loading settings', error);

    if (!data) return DEFAULT_SETTINGS;
    return {
        currency: data.currency,
        currencySymbol: data.currency_symbol,
        theme: 'dark',
        monthlyIncomeGoal: data.monthly_income_goal,
        incomePinEnabled: data.income_pin_enabled ?? false,
        incomePinHash: data.income_pin_hash ?? null,
        cycleStartDay: data.cycle_start_day,
    };
}

export async function saveSettings(userId: string, settings: AppSettings): Promise<void> {
    const { error } = await supabase.from('settings').upsert({
        user_id: userId,
        currency: settings.currency,
        currency_symbol: settings.currencySymbol,
        monthly_income_goal: roundMoney(settings.monthlyIncomeGoal),
        income_pin_enabled: settings.incomePinEnabled,
        income_pin_hash: settings.incomePinHash,
        cycle_start_day: clampStartDay(settings.cycleStartDay),
        updated_at: new Date().toISOString(),
    });
    check('Saving settings', error);
}

// ─── Goals ─────────────────────────────────────────────────────────────
export async function getGoals(userId: string): Promise<Goal[]> {
    const rows = await fetchAllPages('Loading goals', (from, to) =>
        supabase
            .from('goals')
            .select('*')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to),
    );
    return rows.map(row => ({
        id: row.id,
        name: row.name,
        targetAmount: row.target_amount,
        currentAmount: row.current_amount ?? 0,
        deadline: row.deadline,
        categoryId: row.category_id ?? undefined,
        status: (row.status as Goal['status']) ?? 'active',
        createdAt: row.created_at ?? '',
        updatedAt: row.updated_at ?? '',
    }));
}

export async function saveGoal(userId: string, goal: Goal): Promise<void> {
    const { error } = await supabase.from('goals').upsert({
        id: goal.id,
        user_id: userId,
        name: goal.name,
        target_amount: roundMoney(goal.targetAmount),
        current_amount: roundMoney(goal.currentAmount),
        deadline: goal.deadline,
        category_id: goal.categoryId ?? null,
        status: goal.status,
        updated_at: new Date().toISOString(),
    });
    check('Saving goal', error);
}

export async function deleteGoal(userId: string, id: string): Promise<void> {
    const { error } = await supabase
        .from('goals')
        .delete()
        .eq('id', id)
        .eq('user_id', userId);
    check('Deleting goal', error);
}

export async function saveCycleStart(userId: string, settings: AppSettings, budgets: Budget[]): Promise<void> {
    await saveSettings(userId, settings);
    for (const b of budgets) await saveBudget(userId, b);
}

// ─── Data wipe ────────────────────────────────────────────────────────────
export async function clearAllUserData(userId: string): Promise<void> {
    const results = await Promise.all([
        supabase.from('transactions').delete().eq('user_id', userId),
        supabase.from('budgets').delete().eq('user_id', userId),
        supabase.from('goals').delete().eq('user_id', userId),
    ]);
    for (const { error } of results) check('Clearing data', error);
}

export async function clearAllCategories(userId: string): Promise<void> {
    const { error } = await supabase.from('categories').delete().eq('user_id', userId);
    check('Clearing categories', error);
}

export const restoreIsAtomic = false;

// Not atomic over the network: rows go in one at a time, in order, so budgets
// keep their creation order. The caller snapshots first.
export async function restoreUserData(userId: string, data: RestoreData): Promise<void> {
    await clearAllUserData(userId);
    await clearAllCategories(userId);
    for (const c of data.categories) await saveCategory(userId, c);
    for (const b of data.budgets) await saveBudget(userId, b);
    for (const t of data.transactions) await saveTransaction(userId, t);
    for (const g of data.goals) await saveGoal(userId, g);
    await saveSettings(userId, data.settings);
}

const _dataLayerCheck: DataLayer = {
    initializeUserData,
    getTransactions,
    saveTransaction,
    deleteTransaction,
    getCategories,
    saveCategory,
    deleteCategory,
    getBudgets,
    saveBudget,
    deleteBudget,
    getGoals,
    saveGoal,
    deleteGoal,
    getSettings,
    saveSettings,
    saveCycleStart,
    clearAllUserData,
    clearAllCategories,
    restoreIsAtomic,
    restoreUserData,
};
void _dataLayerCheck;
