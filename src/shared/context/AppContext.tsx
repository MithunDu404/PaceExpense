/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useRef, useState, useCallback, useMemo, type ReactNode } from 'react';
import { skipToken, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import type { Transaction, Category, Budget, AppSettings, Goal } from '@/shared/types';
import {
    loadUserData, savedCopy, watchChanges,
    saveTransaction as dbSaveTransaction, addTransactions as dbAddTransactions, deleteTransactions as dbDeleteTransactions,
    saveCategory as dbSaveCategory, deleteCategory as dbDeleteCategory,
    saveBudget as dbSaveBudget, addBudgets as dbAddBudgets, deleteBudget as dbDeleteBudget,
    saveGoal as dbSaveGoal, deleteGoal as dbDeleteGoal,
    saveSettings as dbSaveSettings, saveCycleStart as dbSaveCycleStart,
} from '@/shared/data/db';
import { DEFAULT_SETTINGS, type UserData } from '@/shared/data/types';
import { hashPin } from '@/shared/lib/security';
import { useAuth } from '@/shared/context/AuthContext';
import { swapCategory } from '@/shared/lib/budgets';
import { newestFirst } from '@/shared/lib/days';
import { whenIdle } from '@/shared/lib/idle';
import { clampStartDay, ordinal, periodShift, shiftPeriod } from '@/shared/lib/cycle';

interface AppContextType {
    transactions: Transaction[];
    categories: Category[];
    budgets: Budget[];
    goals: Goal[];
    settings: AppSettings;
    isLoading: boolean;
    /** Nothing could be loaded, so there is nothing to show. */
    loadError: Error | null;
    /** The latest reload failed; what is shown was loaded earlier. */
    reloadError: Error | null;
    /** What is shown is the real thing, not a copy from the last visit. */
    isCurrent: boolean;
    incomePinUnlocked: boolean;
    isIncomeLocked: boolean;
    verifyIncomePin: (pin: string) => Promise<boolean>;
    lockIncomePin: () => void;
    /** Privacy mode: every <Money> renders masked until toggled back. Per device. */
    amountsHidden: boolean;
    /** The transaction added most recently in this session, for a one-off highlight. */
    justAddedId: string | null;
    toggleAmountsHidden: () => void;
    addTransaction: (t: Transaction, options?: { quiet?: boolean }) => Promise<boolean>;
    /** Adds several in one go, all or none, with one Undo for the lot. */
    addTransactions: (list: Transaction[], options?: { quiet?: boolean }) => Promise<boolean>;
    updateTransaction: (t: Transaction, options?: { quiet?: boolean }) => Promise<boolean>;
    deleteTransaction: (id: string) => Promise<boolean>;
    addCategory: (c: Category) => Promise<boolean>;
    updateCategory: (c: Category) => Promise<boolean>;
    /** Its entries move to another category, or stay without one. */
    deleteCategory: (id: string, moveTo?: string) => Promise<boolean>;
    /** quiet skips the toast, for callers that report several at once. */
    saveBudget: (b: Budget, options?: { quiet?: boolean }) => Promise<boolean>;
    /** Adds several in one go, all or none. The caller says so. */
    addBudgets: (list: Budget[]) => Promise<boolean>;
    deleteBudget: (id: string) => Promise<boolean>;
    saveGoal: (g: Goal) => Promise<boolean>;
    deleteGoal: (id: string) => Promise<boolean>;
    updateSettings: (s: AppSettings, done?: string) => Promise<boolean>;
    /** Moves monthly budgets with the new start day, so this month's budgets stay this month's. */
    setCycleStartDay: (day: number) => Promise<boolean>;
    getCategoryById: (id: string) => Category | undefined;
    addToast: (msg: string, type?: Toast['type'], action?: ToastAction) => void;
    refreshData: () => Promise<void>;
}

export interface ToastAction {
    label: string;
    run: () => void;
}

export interface Toast {
    id: string;
    message: string;
    type: 'success' | 'error' | 'info';
    action?: ToastAction;
}

const HIDE_AMOUNTS_KEY = 'pace-hide-amounts';

const AppContext = createContext<AppContextType | null>(null);
// Apart from the rest, so a toast coming or going doesn't redraw the page.
const ToastContext = createContext<{ toasts: Toast[]; removeToast: (id: string) => void } | null>(null);

export const queryKeys = {
    load: (userId: string | undefined) => ['load', userId] as const,
    revision: (userId: string | undefined) => ['revision', userId] as const,
    transactions: (userId: string | undefined) => ['transactions', userId] as const,
    categories: (userId: string | undefined) => ['categories', userId] as const,
    budgets: (userId: string | undefined) => ['budgets', userId] as const,
    goals: (userId: string | undefined) => ['goals', userId] as const,
    settings: (userId: string | undefined) => ['settings', userId] as const,
};

const EMPTY: never[] = [];
const MAX_TOASTS = 3;
/** A load still going after this long is taken for stuck. */
const STUCK_AFTER_MS = 120_000;

/** A list kept in the query cache, filled by the one load query and by every change. Comparing
 * old and new entry by entry, as queries do by default, would cost more than drawing them. */
const useKept = <T,>(queryKey: QueryKey) => useQuery<T>({ queryKey, queryFn: skipToken, structuralSharing: false }).data;

function upsertById<T extends { id: string }>(list: T[] | undefined, item: T, prepend = false): T[] {
    const current = list ?? [];
    if (current.some(x => x.id === item.id)) return current.map(x => (x.id === item.id ? item : x));
    return prepend ? [item, ...current] : [...current, item];
}

export function AppProvider({ children }: { children: ReactNode }) {
    const { user } = useAuth();
    const queryClient = useQueryClient();
    const [toasts, setToasts] = useState<Toast[]>([]);
    const [unlockedFor, setUnlockedFor] = useState<string | null>(null);
    const [justAddedId, setJustAddedId] = useState<string | null>(null);
    const [amountsHidden, setAmountsHidden] = useState(() => window.localStorage.getItem(HIDE_AMOUNTS_KEY) === '1');

    const addToast = useCallback((message: string, type: Toast['type'] = 'success', action?: ToastAction) => {
        const id = Math.random().toString(36).slice(2);
        setToasts(prev => [...prev.filter(t => t.type !== 'error' || t.message !== message), { id, message, type, action }].slice(-MAX_TOASTS));
        setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), type === 'error' ? 8000 : action ? 6000 : 3500);
    }, []);

    const removeToast = useCallback((id: string) => {
        setToasts(prev => prev.filter(t => t.id !== id));
    }, []);

    const userId = user?.id;
    const enabled = Boolean(userId);

    const loadStarted = useRef(0);
    const loadQuery = useQuery({
        queryKey: queryKeys.load(userId),
        queryFn: async ({ signal }) => {
            const id = userId as string;
            loadStarted.current = Date.now();
            const keep = (data: UserData) => {
                queryClient.setQueryData(queryKeys.transactions(id), data.transactions);
                queryClient.setQueryData(queryKeys.categories(id), data.categories);
                queryClient.setQueryData(queryKeys.budgets(id), data.budgets);
                queryClient.setQueryData(queryKeys.goals(id), data.goals);
                queryClient.setQueryData(queryKeys.settings(id), data.settings);
                queryClient.setQueryData(queryKeys.revision(id), data.revision);
            };
            const known = () => queryClient.getQueryData<number>(queryKeys.revision(id)) ?? null;
            if (savedCopy && known() === null) {
                const copy = await savedCopy.read(id).catch(err => {
                    console.warn('The copy on this device is unreadable, so this start takes longer:', err);
                    return null;
                });
                if (copy && !signal.aborted) keep(copy);
            }
            const latest = await loadUserData(id, known());
            // A change made meanwhile started a newer load; this one may have missed it.
            if (latest && !signal.aborted) keep(latest);
            return true;
        },
        enabled,
        staleTime: Infinity,
    });

    const keptTransactions = useKept<Transaction[]>(queryKeys.transactions(userId));
    const transactions = keptTransactions ?? EMPTY;
    const categories = useKept<Category[]>(queryKeys.categories(userId)) ?? EMPTY;
    const budgets = useKept<Budget[]>(queryKeys.budgets(userId)) ?? EMPTY;
    const goals = useKept<Goal[]>(queryKeys.goals(userId)) ?? EMPTY;
    const settings = useKept<AppSettings>(queryKeys.settings(userId)) ?? DEFAULT_SETTINGS;

    const nothingYet = enabled && !keptTransactions;
    const isLoading = nothingYet && !loadQuery.error;
    const loadError = nothingYet ? loadQuery.error : null;
    const reloadError = nothingYet ? null : loadQuery.error;
    const isCurrent = loadQuery.isSuccess;

    useEffect(() => {
        if (!savedCopy || !userId || !isCurrent) return;
        const copy = savedCopy;
        let cancelled = false;
        const timer = setTimeout(() => whenIdle(() => {
            if (cancelled) return;
            const revision = queryClient.getQueryData<number>(queryKeys.revision(userId));
            if (revision === undefined) return;
            copy.write(userId, { transactions, categories, budgets, goals, settings, revision })
                .catch(err => console.warn('This device keeps no copy for a quick start:', err));
        }), 1000);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [queryClient, userId, isCurrent, transactions, categories, budgets, goals, settings]);

    const reload = useCallback(async () => {
        if (!userId) return;
        // Asking again would join a first load still on its way, which may have read older data.
        await queryClient.cancelQueries({ queryKey: queryKeys.load(userId) });
        await queryClient.invalidateQueries({ queryKey: queryKeys.load(userId) });
    }, [queryClient, userId]);

    // Other open tabs reload after a change here. A stale one would otherwise
    // write its old data over the backup file.
    const tabs = useRef<BroadcastChannel | null>(null);
    useEffect(() => {
        if (!userId) return;
        const channel = new BroadcastChannel(`pace-data-${userId}`);
        channel.onmessage = () => void reload();
        tabs.current = channel;
        return () => {
            tabs.current = null;
            channel.close();
        };
    }, [userId, reload]);

    useEffect(() => {
        if (!userId) return;
        return watchChanges(userId, () => {
            // Starting over every time would never finish on a connection slower than these checks.
            const loading = queryClient.isFetching({ queryKey: queryKeys.load(userId) }) > 0;
            if (!loading || Date.now() - loadStarted.current > STUCK_AFTER_MS) void reload();
            void queryClient.invalidateQueries({ queryKey: ['agent-changes', userId] });
        });
    }, [userId, reload, queryClient]);

    const refreshData = useCallback(async () => {
        tabs.current?.postMessage('changed');
        await reload();
    }, [reload]);

    // Unlocking is remembered for one user + PIN hash, so changing either
    // (or re-enabling the PIN) locks income again without an effect.
    const pinLockKey = `${userId}:${settings.incomePinHash}`;
    const incomePinUnlocked = !settings.incomePinEnabled || unlockedFor === pinLockKey;

    // Every mutation reports its own failure and resolves to whether it
    // persisted, so callers only decide whether to close their form.
    const persist = useCallback(async (failure: string, run: () => Promise<void>) => {
        try {
            await run();
            tabs.current?.postMessage('changed');
            // A reload that was already on its way read the data from before this change.
            if (queryClient.isFetching({ queryKey: queryKeys.load(userId) }) > 0) void reload();
            return true;
        } catch (err) {
            console.error(failure, err);
            addToast(`${failure} ${err instanceof Error ? err.message : String(err)}`, 'error');
            return false;
        }
    }, [addToast, queryClient, userId, reload]);

    // Raw writes behind add/delete, so each can be undone without a second toast.
    const insertTransactions = useCallback(async (userId: string, list: Transaction[]) => {
        await dbAddTransactions(userId, list);
        const ids = new Set(list.map(t => t.id));
        queryClient.setQueryData<Transaction[]>(queryKeys.transactions(userId), prev =>
            [...[...list].reverse(), ...(prev ?? []).filter(t => !ids.has(t.id))].sort(newestFirst));
    }, [queryClient]);

    const removeTransactions = useCallback(async (userId: string, list: Transaction[]) => {
        const ids = new Set(list.map(t => t.id));
        await dbDeleteTransactions(userId, [...ids]);
        queryClient.setQueryData<Transaction[]>(queryKeys.transactions(userId), prev =>
            (prev ?? []).filter(t => !ids.has(t.id)));
    }, [queryClient]);

    const addTransactions = useCallback(async (list: Transaction[], options?: { quiet?: boolean }) => {
        if (!user || list.length === 0) return false;
        const added = list.map(t => ({ ...t, currency: t.currency ?? settings.currency }));
        const one = added.length === 1;
        return persist(one ? 'Could not add the entry.' : 'Could not add the entries.', async () => {
            await insertTransactions(user.id, added);
            setJustAddedId(added[added.length - 1].id);
            if (!options?.quiet) addToast(one ? `Added "${added[0].description}"` : `Added ${added.length} entries`, 'success', {
                label: 'Undo',
                run: () => void persist('Could not undo.', async () => {
                    await removeTransactions(user.id, added);
                    if (!one) addToast(`Removed ${added.length} entries`, 'info');
                }),
            });
        });
    }, [user, settings.currency, addToast, persist, insertTransactions, removeTransactions]);

    const addTransaction = useCallback((t: Transaction, options?: { quiet?: boolean }) => addTransactions([t], options), [addTransactions]);

    // From the cache, not from this render: an Undo kept from earlier must see what is there now.
    const entry = useCallback((id: string) =>
        queryClient.getQueryData<Transaction[]>(queryKeys.transactions(userId))?.find(t => t.id === id), [queryClient, userId]);

    const updateTransaction = useCallback(async (t: Transaction, options?: { quiet?: boolean }) => {
        if (!user) return false;
        const before = entry(t.id);
        const save = async (next: Transaction) => {
            await dbSaveTransaction(user.id, next);
            queryClient.setQueryData<Transaction[]>(queryKeys.transactions(user.id), prev =>
                (prev ?? []).map(x => (x.id === next.id ? next : x)).sort(newestFirst));
        };
        return persist('Could not update the entry.', async () => {
            await save(t);
            if (!options?.quiet) addToast(`Updated "${t.description}"`, 'success', before && {
                label: 'Undo',
                run: () => void persist('Could not undo.', () => save(before)),
            });
        });
    }, [user, entry, queryClient, addToast, persist]);

    const deleteTransactionFn = useCallback(async (id: string) => {
        if (!user) return false;
        const existing = entry(id);
        if (!existing) return true;
        return persist('Could not delete the entry.', async () => {
            await removeTransactions(user.id, [existing]);
            addToast(`Deleted "${existing.description}"`, 'info', {
                label: 'Undo',
                run: () => void persist('Could not restore the entry.', () => insertTransactions(user.id, [existing])),
            });
        });
    }, [user, entry, addToast, persist, insertTransactions, removeTransactions]);

    const addCategory = useCallback(async (c: Category) => {
        if (!user) return false;
        const normalized = c.name.trim().toLowerCase();
        const exists = categories.some(x => x.name.trim().toLowerCase() === normalized);
        if (exists) {
            addToast(`Category "${c.name.trim()}" is already there.`, 'error');
            return false;
        }
        return persist('Could not add the category.', async () => {
            await dbSaveCategory(user.id, c);
            queryClient.setQueryData<Category[]>(queryKeys.categories(user.id), prev => [...(prev ?? []), c]);
            addToast(`Added ${c.name}`);
        });
    }, [user, categories, queryClient, addToast, persist]);

    const updateCategory = useCallback(async (c: Category) => {
        if (!user) return false;
        const normalized = c.name.trim().toLowerCase();
        const exists = categories.some(x => x.id !== c.id && x.name.trim().toLowerCase() === normalized);
        if (exists) {
            addToast(`Category "${c.name.trim()}" is already there.`, 'error');
            return false;
        }
        return persist('Could not update the category.', async () => {
            await dbSaveCategory(user.id, c);
            queryClient.setQueryData<Category[]>(queryKeys.categories(user.id), prev =>
                (prev ?? []).map(x => (x.id === c.id ? c : x)));
            addToast(`Updated ${c.name}`);
        });
    }, [user, categories, queryClient, addToast, persist]);

    const deleteCategoryFn = useCallback(async (id: string, moveTo?: string) => {
        if (!user) return false;
        return persist('Could not delete the category.', async () => {
            await dbDeleteCategory(user.id, id, moveTo);
            queryClient.setQueryData<Category[]>(queryKeys.categories(user.id), prev =>
                (prev ?? []).filter(c => c.id !== id));
            queryClient.setQueryData<Goal[]>(queryKeys.goals(user.id), prev =>
                (prev ?? []).map(g => (g.categoryId === id ? { ...g, categoryId: moveTo } : g)));
            if (moveTo) queryClient.setQueryData<Transaction[]>(queryKeys.transactions(user.id), prev =>
                (prev ?? []).map(t => (t.categoryId === id ? { ...t, categoryId: moveTo } : t)));
            queryClient.setQueryData<Budget[]>(queryKeys.budgets(user.id), prev =>
                (prev ?? []).map(b => (b.categoryIds.includes(id) ? { ...b, categoryIds: swapCategory(b.categoryIds, id, moveTo) } : b)));
            addToast('Category deleted', 'info');
        });
    }, [user, queryClient, addToast, persist]);

    const saveBudgetFn = useCallback(async (b: Budget, options?: { quiet?: boolean }) => {
        if (!user) return false;
        return persist('Could not save the budget.', async () => {
            await dbSaveBudget(user.id, b);
            queryClient.setQueryData<Budget[]>(queryKeys.budgets(user.id), prev => upsertById(prev, b));
            if (!options?.quiet) addToast(`Saved the ${b.name} budget`);
        });
    }, [user, queryClient, addToast, persist]);

    const addBudgets = useCallback(async (list: Budget[]) => {
        if (!user) return false;
        return persist('Could not save the budgets.', async () => {
            await dbAddBudgets(user.id, list);
            queryClient.setQueryData<Budget[]>(queryKeys.budgets(user.id), prev => [...(prev ?? []), ...list]);
        });
    }, [user, queryClient, persist]);

    const deleteBudgetFn = useCallback(async (id: string) => {
        if (!user) return false;
        return persist('Could not remove the budget.', async () => {
            await dbDeleteBudget(user.id, id);
            queryClient.setQueryData<Budget[]>(queryKeys.budgets(user.id), prev =>
                (prev ?? []).filter(b => b.id !== id));
            queryClient.setQueryData<Transaction[]>(queryKeys.transactions(user.id), prev =>
                (prev ?? []).map(t => (t.budgetId === id ? { ...t, budgetId: undefined } : t)));
            addToast('Budget removed', 'info');
        });
    }, [user, queryClient, addToast, persist]);

    const saveGoalFn = useCallback(async (g: Goal) => {
        if (!user) return false;
        return persist('Could not save the goal.', async () => {
            await dbSaveGoal(user.id, g);
            queryClient.setQueryData<Goal[]>(queryKeys.goals(user.id), prev => upsertById(prev, g, true));
            addToast(`Saved ${g.name}`);
        });
    }, [user, queryClient, addToast, persist]);

    const deleteGoalFn = useCallback(async (id: string) => {
        if (!user) return false;
        return persist('Could not remove the goal.', async () => {
            await dbDeleteGoal(user.id, id);
            queryClient.setQueryData<Goal[]>(queryKeys.goals(user.id), prev =>
                (prev ?? []).filter(g => g.id !== id));
            addToast('Goal removed', 'info');
        });
    }, [user, queryClient, addToast, persist]);

    const updateSettingsFn = useCallback(async (s: AppSettings, done = 'Settings saved') => {
        if (!user) return false;
        return persist('Could not save settings.', async () => {
            await dbSaveSettings(user.id, s);
            queryClient.setQueryData<AppSettings>(queryKeys.settings(user.id), s);
            addToast(done);
        });
    }, [user, queryClient, addToast, persist]);

    const setCycleStartDay = useCallback(async (day: number) => {
        if (!user) return false;
        const next = clampStartDay(day);
        if (next === settings.cycleStartDay) return true;
        const shift = periodShift(new Date(), settings.cycleStartDay, next);
        const moved = shift === 0 ? [] : budgets
            .filter(b => b.timelineType === 'monthly')
            .map(b => ({ ...b, month: shiftPeriod(b.month, shift) }));
        const ok = await persist('Could not change when your month starts.', async () => {
            const updated = { ...settings, cycleStartDay: next };
            await dbSaveCycleStart(user.id, updated, moved);
            queryClient.setQueryData<AppSettings>(queryKeys.settings(user.id), updated);
            if (moved.length) {
                const byId = new Map(moved.map(b => [b.id, b]));
                queryClient.setQueryData<Budget[]>(queryKeys.budgets(user.id), prev => (prev ?? []).map(b => byId.get(b.id) ?? b));
            }
            addToast(next === 1 ? 'Months now run 1st to month end' : `Months now start on the ${ordinal(next)}`);
        });
        if (!ok) await refreshData();
        return ok;
    }, [user, settings, budgets, queryClient, addToast, persist, refreshData]);

    const verifyIncomePin = useCallback(async (pin: string) => {
        if (!settings.incomePinEnabled || !settings.incomePinHash) return true;
        const matches = (await hashPin(pin)) === settings.incomePinHash;
        if (matches) setUnlockedFor(pinLockKey);
        return matches;
    }, [settings.incomePinEnabled, settings.incomePinHash, pinLockKey]);

    const lockIncomePin = useCallback(() => {
        setUnlockedFor(null);
    }, []);

    const isIncomeLocked = settings.incomePinEnabled && !incomePinUnlocked;

    const toggleAmountsHidden = useCallback(() => {
        const next = !amountsHidden;
        if (next) window.localStorage.setItem(HIDE_AMOUNTS_KEY, '1');
        else window.localStorage.removeItem(HIDE_AMOUNTS_KEY);
        setAmountsHidden(next);
    }, [amountsHidden]);

    const getCategoryById = useCallback((id: string) => categories.find(c => c.id === id), [categories]);

    const contextValue = useMemo(() => ({
        transactions, categories, budgets, goals, settings, isLoading, loadError, reloadError, isCurrent,
        incomePinUnlocked, isIncomeLocked, verifyIncomePin, lockIncomePin,
        amountsHidden, toggleAmountsHidden, justAddedId,
        addTransaction, addTransactions, updateTransaction, deleteTransaction: deleteTransactionFn,
        addCategory, updateCategory, deleteCategory: deleteCategoryFn,
        saveBudget: saveBudgetFn, addBudgets, deleteBudget: deleteBudgetFn,
        saveGoal: saveGoalFn, deleteGoal: deleteGoalFn,
        updateSettings: updateSettingsFn, setCycleStartDay, getCategoryById,
        addToast, refreshData,
    }), [
        transactions, categories, budgets, goals, settings, isLoading, loadError, reloadError, isCurrent,
        incomePinUnlocked, isIncomeLocked, verifyIncomePin, lockIncomePin,
        amountsHidden, toggleAmountsHidden, justAddedId,
        addTransaction, addTransactions, updateTransaction, deleteTransactionFn,
        addCategory, updateCategory, deleteCategoryFn,
        saveBudgetFn, addBudgets, deleteBudgetFn,
        saveGoalFn, deleteGoalFn,
        updateSettingsFn, setCycleStartDay, getCategoryById,
        addToast, refreshData,
    ]);

    const toastValue = useMemo(() => ({ toasts, removeToast }), [toasts, removeToast]);

    return (
        <AppContext.Provider value={contextValue}>
            <ToastContext.Provider value={toastValue}>{children}</ToastContext.Provider>
        </AppContext.Provider>
    );
}

export function useToasts() {
    const ctx = useContext(ToastContext);
    if (!ctx) throw new Error('useToasts must be used within AppProvider');
    return ctx;
}

export function useApp() {
    const ctx = useContext(AppContext);
    if (!ctx) throw new Error('useApp must be used within AppProvider');
    return ctx;
}
