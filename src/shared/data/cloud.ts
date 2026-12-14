import { supabase } from '@/shared/lib/supabase';
import type { Transaction, Category, Budget, AppSettings, Goal } from '@/shared/types';
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS, type AgentAccess, type DataLayer, type RestoreData } from '@/shared/data/types';
import {
    fromBudget, fromCategory, fromGoal, fromSettings, fromTransaction, toBudget, toCategory, toGoal, toSettings, toTransaction,
} from '@/shared/data/rows';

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
            ...fromSettings(DEFAULT_SETTINGS),
        });
        check('Seeding default settings', error);
    }
}

// ─── Transactions ──────────────────────────────────────────────────────────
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
    const { error } = await supabase.from('transactions').upsert({ user_id: userId, ...fromTransaction(transaction) });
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
    return rows.map(toCategory);
}

export async function saveCategory(userId: string, category: Category): Promise<void> {
    const { error } = await supabase.from('categories').upsert({ user_id: userId, ...fromCategory(category) });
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
    return rows.map(toBudget);
}

export async function saveBudget(userId: string, budget: Budget): Promise<void> {
    const { error } = await supabase.from('budgets').upsert({ user_id: userId, ...fromBudget(budget) });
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

    return data ? toSettings(data) : DEFAULT_SETTINGS;
}

export async function saveSettings(userId: string, settings: AppSettings): Promise<void> {
    const { error } = await supabase.from('settings').upsert({ user_id: userId, ...fromSettings(settings), updated_at: new Date().toISOString() });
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
    return rows.map(toGoal);
}

export async function saveGoal(userId: string, goal: Goal): Promise<void> {
    const { error } = await supabase.from('goals').upsert({ user_id: userId, ...fromGoal(goal) });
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

// Newest first, as the app lists them, so entries of one day keep their order.
export async function restoreUserData(_userId: string, data: RestoreData): Promise<void> {
    const base = Date.now() - 1000 * 60 * 60 * 24;
    const stamp = (i: number) => new Date(base + i).toISOString();
    const n = data.transactions.length;
    const budgetIds = new Set(data.budgets.map(b => b.id));
    const categoryIds = new Set(data.categories.map(c => c.id));
    const { error } = await supabase.rpc('restore_user_data', {
        p_data: {
            categories: data.categories.map((c, i) => ({ ...fromCategory(c), created_at: stamp(i) })),
            budgets: data.budgets.map((b, i) => ({ ...fromBudget(b), created_at: stamp(i) })),
            transactions: data.transactions.map((t, i) => ({
                ...fromTransaction(t), budget_id: t.budgetId && budgetIds.has(t.budgetId) ? t.budgetId : null, created_at: stamp(n - i),
            })),
            goals: data.goals.map((g, i) => ({
                ...fromGoal(g), category_id: g.categoryId && categoryIds.has(g.categoryId) ? g.categoryId : null,
                created_at: g.createdAt || stamp(i), updated_at: g.updatedAt || stamp(i),
            })),
            settings: [fromSettings(data.settings)],
        },
    });
    check('Restoring', error);
}

// ─── Changes made elsewhere ───────────────────────────────────────────────
/** Calls back when the voice agent changes something, and whenever the app
 * comes back into view, since another device may have changed things too. */
export function watchChanges(userId: string, onChange: () => void): () => void {
    const channel = supabase
        .channel(`agent-changes-${userId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'agent_changes', filter: `user_id=eq.${userId}` }, onChange)
        .subscribe();
    const onVisible = () => {
        if (document.visibilityState === 'visible') onChange();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
        document.removeEventListener('visibilitychange', onVisible);
        void supabase.removeChannel(channel);
    };
}

// ─── Voice agent ──────────────────────────────────────────────────────────
async function sha256(text: string): Promise<string> {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const region = import.meta.env.VITE_SUPABASE_REGION as string | undefined;

export const agentAccess: AgentAccess | null = {
    url: `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/pace-mcp${region ? `?forceFunctionRegion=${region}` : ''}`,

    async listKeys() {
        const { data, error } = await supabase.from('agent_keys').select('id, name, show_income, created_at, last_used_at').order('created_at');
        check('Loading agent keys', error);
        return (data ?? []).map(k => ({ id: k.id, name: k.name, showIncome: k.show_income, createdAt: k.created_at, lastUsedAt: k.last_used_at }));
    },

    async createKey(name) {
        const secret = [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
        const key = `pace_${secret}`;
        const { error } = await supabase.from('agent_keys').insert({
            name, key_hash: await sha256(key), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        });
        check('Creating the key', error);
        return key;
    },

    async setShowIncome(id, showIncome) {
        const { error } = await supabase.from('agent_keys').update({ show_income: showIncome }).eq('id', id);
        check('Saving', error);
    },

    async removeKey(id) {
        const { error } = await supabase.from('agent_keys').delete().eq('id', id);
        check('Removing the key', error);
    },

    async listChanges() {
        const { data, error } = await supabase.from('agent_changes').select('id, agent, summary, created_at, undone_at')
            .order('created_at', { ascending: false }).limit(20);
        check('Loading agent activity', error);
        return (data ?? []).map(c => ({ id: c.id, agent: c.agent, summary: c.summary, at: c.created_at, undone: c.undone_at !== null }));
    },

    async undoChange(userId, id) {
        const { data, error } = await supabase.rpc('undo_agent_change', { p_user: userId, p_id: id });
        check('Undoing', error);
        return (data as { status: 'ok' | 'changed' | 'in_use' | 'nothing' }).status;
    },
};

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
    restoreUserData,
    watchChanges,
    agentAccess,
};
void _dataLayerCheck;
