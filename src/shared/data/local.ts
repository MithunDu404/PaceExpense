import type { Transaction, Category, Budget, AppSettings, Goal } from '@/shared/types';
import { roundMoney } from '@/shared/lib/money';
import { swapCategory } from '@/shared/lib/budgets';
import { clampStartDay } from '@/shared/lib/cycle';
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS, type DataLayer, type RestoreData } from '@/shared/data/types';
import { localDb } from '@/shared/data/schema';

export { DEFAULT_CATEGORIES };

// ─── In-flight seed guard ──────────────────────────────────────────────────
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
// default the user deleted or renamed stays that way. One transaction, so two
// tabs opening together can't both seed.
async function seedUserData(userId: string): Promise<void> {
    await localDb.transaction('rw', [localDb.categories, localDb.settings], async () => {
        const hasSettings = !!(await localDb.settings.get('local'));
        const existing = await localDb.categories.where('userId').equals(userId).toArray();
        if (!hasSettings || existing.length === 0) {
            const existingNames = new Set(existing.map(c => c.name.trim().toLowerCase()));
            const now = Date.now();
            await localDb.categories.bulkAdd(DEFAULT_CATEGORIES
                .filter(c => !existingNames.has(c.name.trim().toLowerCase()))
                // Spaced out so the list keeps this order.
                .map((c, index) => ({ ...c, id: crypto.randomUUID(), userId, createdAt: new Date(now + index * 10).toISOString() })));
        }
        if (!hasSettings) await saveSettings(userId, DEFAULT_SETTINGS);
    });
}

// ─── Transactions ──────────────────────────────────────────────────────────
export async function getTransactions(userId: string): Promise<Transaction[]> {
    const rows = await localDb.transactions.where('userId').equals(userId).toArray();
    rows.sort((a, b) => {
        const dateDiff = new Date(b.date).getTime() - new Date(a.date).getTime();
        if (dateDiff !== 0) return dateDiff;
        return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
    return rows.map(r => ({
        id: r.id,
        amount: r.amount,
        type: r.type,
        categoryId: r.categoryId,
        description: r.description,
        date: r.date,
        notes: r.notes ?? undefined,
        tags: r.tags ?? undefined,
        budgetId: r.budgetId ?? undefined,
        currency: r.currency ?? undefined,
    }));
}

const transactionRow = (userId: string, t: Transaction, createdAt: string) => ({
    id: t.id,
    userId,
    amount: roundMoney(t.amount),
    type: t.type,
    categoryId: t.categoryId,
    description: t.description,
    date: t.date,
    notes: t.notes ?? null,
    tags: t.tags ?? null,
    budgetId: t.budgetId ?? null,
    currency: t.currency ?? null,
    createdAt,
});

export async function saveTransaction(userId: string, transaction: Transaction): Promise<void> {
    await saveTransactions(userId, [transaction]);
}

export async function addTransactions(userId: string, transactions: Transaction[]): Promise<void> {
    const now = Date.now();
    await localDb.transactions.bulkPut(transactions.map((t, i) => transactionRow(userId, t, new Date(now + i).toISOString())));
}

export async function saveTransactions(userId: string, transactions: Transaction[]): Promise<void> {
    await localDb.transaction('rw', localDb.transactions, async () => {
        const existing = await localDb.transactions.bulkGet(transactions.map(t => t.id));
        const now = new Date().toISOString();
        await localDb.transactions.bulkPut(transactions.map((t, i) => transactionRow(userId, t, existing[i]?.createdAt ?? now)));
    });
}

export async function deleteTransactions(userId: string, ids: string[]): Promise<void> {
    await localDb.transactions.where('id').anyOf(ids).filter(t => t.userId === userId).delete();
}

// ─── Categories ───────────────────────────────────────────────────────────
export async function getCategories(userId: string): Promise<Category[]> {
    const rows = await localDb.categories.where('userId').equals(userId).toArray();
    rows.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
    return rows.map(r => ({
        id: r.id,
        name: r.name,
        icon: r.icon,
        color: r.color,
        type: r.type,
    }));
}

export async function saveCategory(userId: string, category: Category): Promise<void> {
    const existing = await localDb.categories.get(category.id);
    await localDb.categories.put({
        id: category.id,
        userId,
        name: category.name,
        icon: category.icon,
        color: category.color,
        type: category.type,
        createdAt: existing?.createdAt ?? new Date().toISOString(),
    });
}

export async function deleteCategory(userId: string, id: string, moveTo?: string): Promise<void> {
    await localDb.transaction('rw', [localDb.categories, localDb.goals, localDb.budgets, localDb.transactions], async () => {
        const cat = await localDb.categories.get(id);
        if (cat && cat.userId === userId) await localDb.categories.delete(id);
        if (moveTo) await localDb.transactions.where('categoryId').equals(id).modify({ categoryId: moveTo });
        await localDb.budgets.where('userId').equals(userId)
            .filter(b => b.categoryIds.includes(id))
            .modify(b => { b.categoryIds = swapCategory(b.categoryIds, id, moveTo); });
        await localDb.goals.where('categoryId').equals(id)
            .modify({ categoryId: moveTo ?? null, updatedAt: new Date().toISOString() });
    });
}

// ─── Budgets ──────────────────────────────────────────────────────────────
export async function getBudgets(userId: string): Promise<Budget[]> {
    const rows = await localDb.budgets.where('userId').equals(userId).toArray();
    rows.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
    return rows.map(r => ({
        id: r.id,
        name: r.name,
        categoryIds: r.categoryIds ?? [],
        amount: r.amount,
        month: r.month,
        timelineType: r.timelineType,
        startDate: r.startDate ?? undefined,
        endDate: r.endDate ?? undefined,
    }));
}

export async function saveBudget(userId: string, budget: Budget): Promise<void> {
    const existing = await localDb.budgets.get(budget.id);
    await localDb.budgets.put({
        id: budget.id,
        userId,
        name: budget.name,
        categoryIds: budget.categoryIds,
        amount: roundMoney(budget.amount),
        month: budget.month,
        timelineType: budget.timelineType,
        startDate: budget.startDate ?? null,
        endDate: budget.endDate ?? null,
        createdAt: existing?.createdAt ?? new Date().toISOString(),
    });
}

export async function deleteBudget(userId: string, id: string): Promise<void> {
    await localDb.transaction('rw', [localDb.budgets, localDb.transactions], async () => {
        const item = await localDb.budgets.get(id);
        if (!item || item.userId !== userId) return;
        await localDb.budgets.delete(id);
        // Mirrors the cloud FK (on delete set null) on transactions.budget_id.
        await localDb.transactions.where('budgetId').equals(id).modify({ budgetId: null });
    });
}

// ─── Settings ─────────────────────────────────────────────────────────────
export async function getSettings(userId: string): Promise<AppSettings> {
    void userId;
    const data = await localDb.settings.get('local');
    if (!data) return DEFAULT_SETTINGS;
    return {
        currency: data.currency,
        currencySymbol: data.currencySymbol,
        theme: 'dark',
        monthlyIncomeGoal: data.monthlyIncomeGoal,
        incomePinEnabled: data.incomePinEnabled ?? false,
        incomePinHash: data.incomePinHash ?? null,
        cycleStartDay: data.cycleStartDay ?? DEFAULT_SETTINGS.cycleStartDay,
    };
}

export async function saveSettings(userId: string, settings: AppSettings): Promise<void> {
    await localDb.settings.put({
        id: 'local',
        userId,
        currency: settings.currency,
        currencySymbol: settings.currencySymbol,
        theme: 'dark',
        monthlyIncomeGoal: roundMoney(settings.monthlyIncomeGoal),
        incomePinEnabled: settings.incomePinEnabled,
        incomePinHash: settings.incomePinHash ?? null,
        cycleStartDay: clampStartDay(settings.cycleStartDay),
        updatedAt: new Date().toISOString(),
    });
}

export async function saveCycleStart(userId: string, settings: AppSettings, budgets: Budget[]): Promise<void> {
    await localDb.transaction('rw', [localDb.settings, localDb.budgets], async () => {
        await saveSettings(userId, settings);
        for (const b of budgets) await saveBudget(userId, b);
    });
}

// ─── Goals ─────────────────────────────────────────────────────────────
export async function getGoals(userId: string): Promise<Goal[]> {
    const rows = await localDb.goals.where('userId').equals(userId).toArray();
    rows.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return rows.map(r => ({
        id: r.id,
        name: r.name,
        targetAmount: r.targetAmount,
        currentAmount: r.currentAmount,
        deadline: r.deadline,
        categoryId: r.categoryId ?? undefined,
        status: r.status,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
    }));
}

export async function saveGoal(userId: string, goal: Goal): Promise<void> {
    const existing = await localDb.goals.get(goal.id);
    const now = new Date().toISOString();
    await localDb.goals.put({
        id: goal.id,
        userId,
        name: goal.name,
        targetAmount: roundMoney(goal.targetAmount),
        currentAmount: roundMoney(goal.currentAmount),
        deadline: goal.deadline,
        categoryId: goal.categoryId ?? null,
        status: goal.status,
        createdAt: goal.createdAt || existing?.createdAt || now,
        updatedAt: now,
    });
}

export async function deleteGoal(userId: string, id: string): Promise<void> {
    const item = await localDb.goals.get(id);
    if (item && item.userId === userId) {
        await localDb.goals.delete(id);
    }
}

// ─── Restore ──────────────────────────────────────────────────────────────
// One transaction, so a failed restore leaves the old data untouched. Stamps
// createdAt so rows keep their order: budgets resolve in creation order, and
// same-day transactions list newest first.
export async function restoreUserData(userId: string, data: RestoreData): Promise<void> {
    const base = Date.now() - 1000 * 60 * 60 * 24;
    const stamp = (i: number) => new Date(base + i).toISOString();
    const n = data.transactions.length;
    const tables = [localDb.transactions, localDb.categories, localDb.budgets, localDb.goals, localDb.settings];
    await localDb.transaction('rw', tables, async () => {
        for (const table of [localDb.transactions, localDb.categories, localDb.budgets, localDb.goals]) {
            await table.where('userId').equals(userId).delete();
        }
        await localDb.categories.bulkPut(data.categories.map((c, i) => ({
            id: c.id, userId, name: c.name, icon: c.icon ?? '', color: c.color, type: c.type, createdAt: stamp(i),
        })));
        await localDb.budgets.bulkPut(data.budgets.map((b, i) => ({
            id: b.id, userId, name: b.name, categoryIds: b.categoryIds, amount: roundMoney(b.amount), month: b.month,
            timelineType: b.timelineType, startDate: b.startDate ?? null, endDate: b.endDate ?? null, createdAt: stamp(i),
        })));
        await localDb.transactions.bulkPut(data.transactions.map((t, i) => ({
            id: t.id, userId, amount: roundMoney(t.amount), type: t.type, categoryId: t.categoryId, description: t.description ?? '',
            date: t.date, notes: t.notes ?? null, tags: t.tags ?? null, budgetId: t.budgetId ?? null, currency: t.currency ?? null,
            createdAt: stamp(n - i),
        })));
        await localDb.goals.bulkPut(data.goals.map((g, i) => ({
            id: g.id, userId, name: g.name, targetAmount: roundMoney(g.targetAmount), currentAmount: roundMoney(g.currentAmount),
            deadline: g.deadline, categoryId: g.categoryId ?? null, status: g.status,
            createdAt: g.createdAt || stamp(i), updatedAt: g.updatedAt || stamp(i),
        })));
        await saveSettings(userId, data.settings);
    });
}

// Nothing outside this browser can change the data, and no agent can reach it.
export const watchChanges: DataLayer['watchChanges'] = () => () => undefined;
export const agentAccess: DataLayer['agentAccess'] = null;

const _dataLayerCheck: DataLayer = {
    initializeUserData,
    getTransactions,
    saveTransaction,
    addTransactions,
    saveTransactions,
    deleteTransactions,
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
    restoreUserData,
    watchChanges,
    agentAccess,
};
void _dataLayerCheck;
