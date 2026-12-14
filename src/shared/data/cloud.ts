import { supabase } from '@/shared/lib/supabase';
import { isNetworkError, NO_CONNECTION } from '@/shared/lib/network';
import type { Transaction, Category, Budget, AppSettings, Goal } from '@/shared/types';
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS, type AgentAccess, type DataLayer, type RestoreData } from '@/shared/data/types';
import {
    fromBudget, fromCategory, fromGoal, fromSettings, fromTransaction, toBudget, toCategory, toGoal, toSettings, toTransaction,
} from '@/shared/data/rows';

export { DEFAULT_CATEGORIES };

export class DataError extends Error {
    constructor(operation: string, cause: { message: string }) {
        super(isNetworkError(cause.message) ? NO_CONNECTION : `${operation} failed: ${cause.message}`);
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
    const [settings, categories] = await Promise.all([
        supabase.from('settings').select('user_id').eq('user_id', userId).maybeSingle(),
        supabase.from('categories').select('name').eq('user_id', userId),
    ]);
    check('Checking existing settings', settings.error);
    check('Checking existing categories', categories.error);

    const taken = new Set((categories.data ?? []).map(c => c.name.trim().toLowerCase()));
    if (!settings.data || taken.size === 0) {
        const now = Date.now();
        const toInsert = DEFAULT_CATEGORIES
            .filter(c => !taken.has(c.name.trim().toLowerCase()))
            // Spaced out so the list keeps this order.
            .map((c, i) => ({ id: crypto.randomUUID(), user_id: userId, ...c, created_at: new Date(now + i * 10).toISOString() }));
        const { error } = await supabase.from('categories').insert(toInsert);
        check('Seeding default categories', error);
    }

    if (!settings.data) {
        // Another device opening for the first time at the same moment may have won.
        const { error } = await supabase.from('settings')
            .upsert({ user_id: userId, ...fromSettings(DEFAULT_SETTINGS) }, { onConflict: 'user_id', ignoreDuplicates: true });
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

export async function addTransactions(userId: string, transactions: Transaction[]): Promise<void> {
    const now = Date.now();
    const { error } = await supabase.from('transactions')
        .upsert(transactions.map((t, i) => ({ user_id: userId, ...fromTransaction(t), created_at: new Date(now + i).toISOString() })));
    check('Saving entries', error);
}

export async function saveTransactions(userId: string, transactions: Transaction[]): Promise<void> {
    const { error } = await supabase.from('transactions').upsert(transactions.map(t => ({ user_id: userId, ...fromTransaction(t) })));
    check('Saving entries', error);
}

// The ids travel in the address, which has a length limit.
const IDS_PER_REQUEST = 100;

export async function deleteTransactions(userId: string, ids: string[]): Promise<void> {
    for (let i = 0; i < ids.length; i += IDS_PER_REQUEST) {
        const { error } = await supabase.from('transactions').delete().in('id', ids.slice(i, i + IDS_PER_REQUEST)).eq('user_id', userId);
        check('Deleting entries', error);
    }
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

export async function deleteCategory(_userId: string, id: string, moveTo?: string): Promise<void> {
    const { error } = await supabase.rpc('delete_category', { p_id: id, p_move_to: moveTo });
    check('Deleting category', error);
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

export async function saveCycleStart(_userId: string, settings: AppSettings, budgets: Budget[]): Promise<void> {
    const { error } = await supabase.rpc('save_cycle_start', { p_settings: fromSettings(settings), p_budgets: budgets.map(fromBudget) });
    check('Saving your month', error);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Newest first, as the app lists them, so entries of one day keep their order.
export async function restoreUserData(_userId: string, data: RestoreData): Promise<void> {
    const empty = data.transactions.find(t => !(t.amount > 0));
    if (empty) throw new Error(`"${empty.description}" on ${empty.date.slice(0, 10)} has no amount above zero, which an account can't hold.`);
    const base = Date.now() - 1000 * 60 * 60 * 24;
    const stamp = (i: number) => new Date(base + i).toISOString();
    const n = data.transactions.length;
    // Ids in very old or hand-made files can be any text.
    const fresh = new Map<string, string>();
    const uuid = (id: string) => {
        if (UUID.test(id)) return id;
        if (!fresh.has(id)) fresh.set(id, crypto.randomUUID());
        return fresh.get(id)!;
    };
    const budgetIds = new Set(data.budgets.map(b => b.id));
    const categoryIds = new Set(data.categories.map(c => c.id));
    const { error } = await supabase.rpc('restore_user_data', {
        p_data: {
            categories: data.categories.map((c, i) => ({ ...fromCategory(c), id: uuid(c.id), created_at: stamp(i) })),
            budgets: data.budgets.map((b, i) => ({ ...fromBudget(b), id: uuid(b.id), category_ids: b.categoryIds.map(uuid), created_at: stamp(i) })),
            transactions: data.transactions.map((t, i) => ({
                ...fromTransaction(t), id: uuid(t.id), category_id: uuid(t.categoryId),
                budget_id: t.budgetId && budgetIds.has(t.budgetId) ? uuid(t.budgetId) : null, created_at: stamp(n - i),
            })),
            goals: data.goals.map((g, i) => ({
                ...fromGoal(g), id: uuid(g.id), category_id: g.categoryId && categoryIds.has(g.categoryId) ? uuid(g.categoryId) : null,
                created_at: g.createdAt || stamp(i), updated_at: g.updatedAt || stamp(i),
            })),
            settings: [fromSettings(data.settings)],
        },
    });
    check('Restoring', error);
}

// ─── Changes made elsewhere ───────────────────────────────────────────────
/** Calls back when the voice agent changes something, and whenever the app
 * comes back into view or online, since another device may have changed things too. */
export function watchChanges(userId: string, onChange: () => void): () => void {
    const channel = supabase
        .channel(`agent-changes-${userId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'agent_changes', filter: `user_id=eq.${userId}` }, onChange)
        .subscribe();
    const onVisible = () => {
        if (document.visibilityState === 'visible') onChange();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onChange);
    return () => {
        window.removeEventListener('online', onChange);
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
