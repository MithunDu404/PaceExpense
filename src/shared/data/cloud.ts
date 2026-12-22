import { change, remove, rpc, save, select } from '@/shared/lib/neon';
import { isNetworkError, NO_CONNECTION } from '@/shared/lib/network';
import type { Transaction, Category, Budget, AppSettings, Goal } from '@/shared/types';
import { checkRestoreAmounts, DEFAULT_CATEGORIES, DEFAULT_SETTINGS, ENTRY_GONE, type AgentAccess, type DataLayer, type RestoreData, type UserData } from '@/shared/data/types';
import { savedCopy } from '@/shared/data/savedCopy';
import {
    fromBudget, fromCategory, fromGoal, fromSettings, fromTransaction, toBudget, toCategory, toGoal, toSettings, toTransactions,
    type GoalRow, type Row, type SettingsRow, type TransactionColumns,
} from '@/shared/data/rows';

export { DEFAULT_CATEGORIES, savedCopy };

export class DataError extends Error {
    constructor(operation: string, cause: unknown) {
        const message = cause instanceof Error ? cause.message : String(cause);
        super(message === NO_CONNECTION || isNetworkError(message) ? NO_CONNECTION : `${operation} failed: ${message}`, { cause });
        this.name = 'DataError';
    }
}

async function run<T>(operation: string, work: Promise<T>): Promise<T> {
    try {
        return await work;
    } catch (err) {
        throw new DataError(operation, err);
    }
}

// ─── New user initialization ───────────────────────────────────────────────
// Keyed in-flight guard: React StrictMode double-invokes mount effects in
// dev, which used to race two overlapping calls past the "already seeded?"
// check before either insert landed, duplicating every default category.
// This collapses concurrent calls for the same user into one shared promise.
const initializeInFlight = new Map<string, Promise<void>>();

async function initializeUserData(userId: string): Promise<void> {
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
    const mine = { user_id: `eq.${userId}` };
    const [settings, categories] = await run('Checking for existing data', Promise.all([
        select('settings', { select: 'user_id', ...mine }),
        select<{ name: string }>('categories', { select: 'name', ...mine }),
    ]));

    const taken = new Set(categories.map(c => c.name.trim().toLowerCase()));
    if (settings.length === 0 || taken.size === 0) {
        const now = Date.now();
        const toInsert = DEFAULT_CATEGORIES
            .filter(c => !taken.has(c.name.trim().toLowerCase()))
            // Spaced out so the list keeps this order.
            .map((c, i) => ({ id: crypto.randomUUID(), user_id: userId, ...c, created_at: new Date(now + i * 10).toISOString() }));
        if (toInsert.length > 0) await run('Adding the default categories', save('categories', toInsert));
    }

    if (settings.length === 0) {
        // Another device opening for the first time at the same moment may have won.
        await run('Adding the default settings', save('settings', { user_id: userId, ...fromSettings(DEFAULT_SETTINGS) }, 'keep'));
    }
}

// ─── Reading ──────────────────────────────────────────────────────────────
interface DataReply {
    revision: number;
    settings: SettingsRow | null;
    categories: Row<'categories'>[];
    budgets: Row<'budgets'>[];
    goals: GoalRow[];
    transactions: TransactionColumns;
}

async function readAll(known: number | null): Promise<DataReply | null> {
    const reply = await run('Loading your data', rpc<DataReply | Pick<DataReply, 'revision'>>('my_data', { p_known: known }));
    return 'transactions' in reply ? reply : null;
}

export async function loadUserData(userId: string, known: number | null): Promise<UserData | null> {
    let reply = await readAll(known);
    if (reply && (!reply.settings || reply.categories.length === 0)) {
        await initializeUserData(userId);
        reply = await readAll(null);
    }
    return reply && {
        revision: reply.revision,
        transactions: toTransactions(reply.transactions),
        categories: reply.categories.map(toCategory),
        budgets: reply.budgets.map(toBudget),
        goals: reply.goals.map(toGoal),
        settings: reply.settings ? toSettings(reply.settings) : DEFAULT_SETTINGS,
    };
}

// ─── Transactions ──────────────────────────────────────────────────────────
export async function saveTransaction(userId: string, transaction: Transaction): Promise<void> {
    const { id, ...fields } = fromTransaction(transaction);
    const saved = await run('Saving transaction', change('transactions', { id: `eq.${id}`, user_id: `eq.${userId}` }, fields));
    if (saved.length === 0) throw new Error(ENTRY_GONE);
}

export async function addTransactions(userId: string, transactions: Transaction[]): Promise<void> {
    const now = Date.now();
    await run('Saving entries', save('transactions', transactions.map((t, i) => (
        { user_id: userId, ...fromTransaction(t), created_at: new Date(now + i).toISOString() }
    ))));
}

export async function saveTransactions(userId: string, transactions: Transaction[]): Promise<void> {
    await run('Saving entries', save('transactions', transactions.map(t => ({ user_id: userId, ...fromTransaction(t) }))));
}

// The ids travel in the address, which has a length limit.
const IDS_PER_REQUEST = 100;

export async function deleteTransactions(userId: string, ids: string[]): Promise<void> {
    for (let i = 0; i < ids.length; i += IDS_PER_REQUEST) {
        const some = ids.slice(i, i + IDS_PER_REQUEST).join(',');
        await run('Deleting entries', remove('transactions', { id: `in.(${some})`, user_id: `eq.${userId}` }));
    }
}

// ─── Categories ───────────────────────────────────────────────────────────
export async function saveCategory(userId: string, category: Category): Promise<void> {
    await run('Saving category', save('categories', { user_id: userId, ...fromCategory(category) }));
}

export async function deleteCategory(_userId: string, id: string, moveTo?: string): Promise<void> {
    await run('Deleting category', rpc('delete_category', { p_id: id, p_move_to: moveTo }));
}

// ─── Budgets ──────────────────────────────────────────────────────────────
export async function saveBudget(userId: string, budget: Budget): Promise<void> {
    await run('Saving budget', save('budgets', { user_id: userId, ...fromBudget(budget) }));
}

export async function addBudgets(userId: string, budgets: Budget[]): Promise<void> {
    const now = Date.now();
    await run('Saving the budgets', save('budgets', budgets.map((b, i) => (
        { user_id: userId, ...fromBudget(b), created_at: new Date(now + i).toISOString() }
    ))));
}

export async function deleteBudget(userId: string, id: string): Promise<void> {
    await run('Deleting budget', remove('budgets', { id: `eq.${id}`, user_id: `eq.${userId}` }));
}

// ─── Settings ─────────────────────────────────────────────────────────────
export async function saveSettings(userId: string, settings: AppSettings): Promise<void> {
    await run('Saving settings', save('settings', { user_id: userId, ...fromSettings(settings), updated_at: new Date().toISOString() }));
}

// ─── Goals ─────────────────────────────────────────────────────────────
export async function saveGoal(userId: string, goal: Goal): Promise<void> {
    await run('Saving goal', save('goals', { user_id: userId, ...fromGoal(goal) }));
}

export async function deleteGoal(userId: string, id: string): Promise<void> {
    await run('Deleting goal', remove('goals', { id: `eq.${id}`, user_id: `eq.${userId}` }));
}

export async function saveCycleStart(_userId: string, settings: AppSettings, budgets: Budget[]): Promise<void> {
    await run('Saving your month', rpc('save_cycle_start', { p_settings: fromSettings(settings), p_budgets: budgets.map(fromBudget) }));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Newest first, as the app lists them, so entries of one day keep their order.
export async function restoreUserData(_userId: string, data: RestoreData): Promise<void> {
    checkRestoreAmounts(data);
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
    await run('Restoring', rpc('restore_user_data', {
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
    }));
}

// ─── Changes made elsewhere ───────────────────────────────────────────────
const CHECK_EVERY_MS = 20_000;
const LEFT_ALONE_MS = 10 * 60_000;

/** Calls back whenever the voice agent or another device may have changed something:
 * when the app comes back into view or online, and every little while as it is used.
 * Left alone it stops, so an open tab doesn't keep the database awake all day. */
export function watchChanges(_userId: string, onChange: () => void): () => void {
    let lastUsed = Date.now();
    const leftAlone = () => Date.now() - lastUsed > LEFT_ALONE_MS;
    const onUse = () => {
        const back = leftAlone();
        lastUsed = Date.now();
        if (back) onChange();
    };
    const onVisible = () => {
        if (document.visibilityState !== 'visible') return;
        lastUsed = Date.now();
        onChange();
    };
    const timer = setInterval(() => {
        if (document.visibilityState === 'visible' && navigator.onLine && !leftAlone()) onChange();
    }, CHECK_EVERY_MS);
    document.addEventListener('visibilitychange', onVisible);
    document.addEventListener('pointerdown', onUse);
    document.addEventListener('keydown', onUse);
    window.addEventListener('online', onChange);
    return () => {
        clearInterval(timer);
        document.removeEventListener('visibilitychange', onVisible);
        document.removeEventListener('pointerdown', onUse);
        document.removeEventListener('keydown', onUse);
        window.removeEventListener('online', onChange);
    };
}

// ─── Voice agent ──────────────────────────────────────────────────────────
async function sha256(text: string): Promise<string> {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const randomHex = () => [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
const timezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

interface KeyRow { id: string; name: string; show_income: boolean; created_at: string; last_used_at: string | null }
interface ChangeRow { id: string; agent: string; summary: string; created_at: string; undone_at: string | null }

export const agentAccess: AgentAccess | null = {
    url: `${window.location.origin}/api/mcp`,

    async listKeys() {
        const keys = await run('Loading agent keys', select<KeyRow>('agent_keys', { select: 'id,name,show_income,created_at,last_used_at', order: 'created_at' }));
        return keys.map(k => ({ id: k.id, name: k.name, showIncome: k.show_income, createdAt: k.created_at, lastUsedAt: k.last_used_at }));
    },

    async createKey(name) {
        const key = `pace_${randomHex()}`;
        await run('Creating the key', save('agent_keys', {
            name, key_hash: await sha256(key), timezone: timezone(),
        }));
        return key;
    },

    async approve(name, { clientId, redirectUri, challenge }, showIncome) {
        const code = randomHex();
        await run('Allowing access', save('agent_codes', {
            name, code_hash: await sha256(code), client_id: clientId, redirect_uri: redirectUri, challenge, show_income: showIncome, timezone: timezone(),
        }));
        return code;
    },

    async setShowIncome(id, showIncome) {
        await run('Saving', change('agent_keys', { id: `eq.${id}` }, { show_income: showIncome }));
    },

    async removeKey(id) {
        await run('Removing the key', remove('agent_keys', { id: `eq.${id}` }));
    },

    async listChanges() {
        const changes = await run('Loading agent activity', select<ChangeRow>('agent_changes', {
            select: 'id,agent,summary,created_at,undone_at', order: 'created_at.desc', limit: '20',
        }));
        return changes.map(c => ({ id: c.id, agent: c.agent, summary: c.summary, at: c.created_at, undone: c.undone_at !== null }));
    },

    async undoChange(userId, id) {
        return (await run('Undoing', rpc<{ status: 'ok' | 'changed' | 'in_use' | 'nothing' }>('undo_agent_change', { p_user: userId, p_id: id }))).status;
    },
};

const _dataLayerCheck: DataLayer = {
    loadUserData,
    savedCopy,
    saveTransaction,
    addTransactions,
    saveTransactions,
    deleteTransactions,
    saveCategory,
    deleteCategory,
    saveBudget,
    addBudgets,
    deleteBudget,
    saveGoal,
    deleteGoal,
    saveSettings,
    saveCycleStart,
    restoreUserData,
    watchChanges,
    agentAccess,
};
void _dataLayerCheck;
