/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useRef, useState, useCallback, useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Transaction, Category, Budget, AppSettings, Goal } from '@/shared/types';
import {
    getTransactions, saveTransaction as dbSaveTransaction, deleteTransaction as dbDeleteTransaction,
    getCategories, saveCategory as dbSaveCategory, deleteCategory as dbDeleteCategory,
    getBudgets, saveBudget as dbSaveBudget, deleteBudget as dbDeleteBudget,
    getGoals, saveGoal as dbSaveGoal, deleteGoal as dbDeleteGoal,
    getSettings, saveSettings as dbSaveSettings, saveCycleStart as dbSaveCycleStart,
    initializeUserData, watchChanges,
} from '@/shared/data/db';
import { DEFAULT_SETTINGS } from '@/shared/data/types';
import { hashPin } from '@/shared/lib/security';
import { useAuth } from '@/shared/context/AuthContext';
import { clampStartDay, ordinal, periodShift, shiftPeriod } from '@/shared/lib/cycle';

interface AppContextType {
    transactions: Transaction[];
    categories: Category[];
    budgets: Budget[];
    goals: Goal[];
    settings: AppSettings;
    isLoading: boolean;
    loadError: Error | null;
    incomePinUnlocked: boolean;
    isIncomeLocked: boolean;
    verifyIncomePin: (pin: string) => Promise<boolean>;
    lockIncomePin: () => void;
    /** Privacy mode: every <Money> renders masked until toggled back. Per device. */
    amountsHidden: boolean;
    /** The transaction added most recently in this session, for a one-off highlight. */
    justAddedId: string | null;
    toggleAmountsHidden: () => void;
    /** quiet skips the per-row Undo toast, for batch callers that report once. */
    addTransaction: (t: Transaction, options?: { quiet?: boolean }) => Promise<boolean>;
    updateTransaction: (t: Transaction) => Promise<boolean>;
    deleteTransaction: (id: string) => Promise<boolean>;
    addCategory: (c: Category) => Promise<boolean>;
    updateCategory: (c: Category) => Promise<boolean>;
    deleteCategory: (id: string) => Promise<boolean>;
    saveBudget: (b: Budget, options?: { quiet?: boolean }) => Promise<boolean>;
    deleteBudget: (id: string) => Promise<boolean>;
    saveGoal: (g: Goal) => Promise<boolean>;
    deleteGoal: (id: string) => Promise<boolean>;
    updateSettings: (s: AppSettings) => Promise<boolean>;
    /** Moves monthly budgets with the new start day, so this month's budgets stay this month's. */
    setCycleStartDay: (day: number) => Promise<boolean>;
    getCategoryById: (id: string) => Category | undefined;
    toasts: Toast[];
    addToast: (msg: string, type?: Toast['type'], action?: ToastAction) => void;
    removeToast: (id: string) => void;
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

export const queryKeys = {
    seed: (userId: string | undefined) => ['seed', userId] as const,
    transactions: (userId: string | undefined) => ['transactions', userId] as const,
    categories: (userId: string | undefined) => ['categories', userId] as const,
    budgets: (userId: string | undefined) => ['budgets', userId] as const,
    goals: (userId: string | undefined) => ['goals', userId] as const,
    settings: (userId: string | undefined) => ['settings', userId] as const,
};

const EMPTY: never[] = [];

function byDateDesc(a: Transaction, b: Transaction): number {
    return new Date(b.date).getTime() - new Date(a.date).getTime();
}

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
        setToasts(prev => [...prev, { id, message, type, action }]);
        setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), action ? 6000 : 3500);
    }, []);

    const removeToast = useCallback((id: string) => {
        setToasts(prev => prev.filter(t => t.id !== id));
    }, []);

    const userId = user?.id;
    const enabled = Boolean(userId);

    const seedQuery = useQuery({
        queryKey: queryKeys.seed(userId),
        queryFn: async () => {
            await initializeUserData(userId as string);
            return true;
        },
        enabled,
        staleTime: Infinity,
    });
    const ready = enabled && seedQuery.isSuccess;

    const transactionsQuery = useQuery({
        queryKey: queryKeys.transactions(userId),
        queryFn: () => getTransactions(userId as string),
        enabled: ready,
    });
    const categoriesQuery = useQuery({
        queryKey: queryKeys.categories(userId),
        queryFn: () => getCategories(userId as string),
        enabled: ready,
    });
    const budgetsQuery = useQuery({
        queryKey: queryKeys.budgets(userId),
        queryFn: () => getBudgets(userId as string),
        enabled: ready,
    });
    const goalsQuery = useQuery({
        queryKey: queryKeys.goals(userId),
        queryFn: () => getGoals(userId as string),
        enabled: ready,
    });
    const settingsQuery = useQuery({
        queryKey: queryKeys.settings(userId),
        queryFn: () => getSettings(userId as string),
        enabled: ready,
    });

    const transactions: Transaction[] = transactionsQuery.data ?? EMPTY;
    const categories: Category[] = categoriesQuery.data ?? EMPTY;
    const budgets: Budget[] = budgetsQuery.data ?? EMPTY;
    const goals: Goal[] = goalsQuery.data ?? EMPTY;
    const settings: AppSettings = settingsQuery.data ?? DEFAULT_SETTINGS;

    const allQueries = [seedQuery, transactionsQuery, categoriesQuery, budgetsQuery, goalsQuery, settingsQuery];
    const isLoading = enabled && allQueries.some(q => q.isPending);
    const loadError = allQueries.find(q => q.error)?.error ?? null;

    const reload = useCallback(async () => {
        if (!userId) return;
        await queryClient.invalidateQueries({
            // Not the Ask Pace chat, which is also keyed by user but only lives in the cache.
            predicate: query => query.queryKey[1] === userId && (query.queryKey[0] as string) in queryKeys,
        });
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
            void reload();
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
            return true;
        } catch (err) {
            console.error(failure, err);
            addToast(`${failure} ${err instanceof Error ? err.message : String(err)}`, 'error');
            return false;
        }
    }, [addToast]);

    // Raw writes behind add/delete, so each can be undone without a second toast.
    const insertTransaction = useCallback(async (userId: string, t: Transaction) => {
        await dbSaveTransaction(userId, t);
        queryClient.setQueryData<Transaction[]>(queryKeys.transactions(userId), prev =>
            [t, ...(prev ?? []).filter(x => x.id !== t.id)].sort(byDateDesc));
    }, [queryClient]);

    const removeTransaction = useCallback(async (userId: string, id: string) => {
        await dbDeleteTransaction(userId, id);
        queryClient.setQueryData<Transaction[]>(queryKeys.transactions(userId), prev =>
            (prev ?? []).filter(t => t.id !== id));
    }, [queryClient]);

    const addTransaction = useCallback(async (t: Transaction, options?: { quiet?: boolean }) => {
        if (!user) return false;
        const withCurrency = { ...t, currency: t.currency ?? settings.currency };
        return persist('Could not add the transaction.', async () => {
            await insertTransaction(user.id, withCurrency);
            setJustAddedId(withCurrency.id);
            if (options?.quiet) return;
            addToast(`Added "${withCurrency.description}"`, 'success', {
                label: 'Undo',
                run: () => void persist('Could not undo.', () => removeTransaction(user.id, withCurrency.id)),
            });
        });
    }, [user, settings.currency, addToast, persist, insertTransaction, removeTransaction]);

    const updateTransaction = useCallback(async (t: Transaction) => {
        if (!user) return false;
        return persist('Could not update the transaction.', async () => {
            await dbSaveTransaction(user.id, t);
            queryClient.setQueryData<Transaction[]>(queryKeys.transactions(user.id), prev =>
                (prev ?? []).map(x => (x.id === t.id ? t : x)));
            addToast('Transaction updated!');
        });
    }, [user, queryClient, addToast, persist]);

    const deleteTransactionFn = useCallback(async (id: string) => {
        if (!user) return false;
        const existing = transactions.find(t => t.id === id);
        return persist('Could not delete the transaction.', async () => {
            await removeTransaction(user.id, id);
            addToast(existing ? `Deleted "${existing.description}"` : 'Transaction deleted', 'info', existing && {
                label: 'Undo',
                run: () => void persist('Could not restore the transaction.', () => insertTransaction(user.id, existing)),
            });
        });
    }, [user, transactions, addToast, persist, insertTransaction, removeTransaction]);

    const addCategory = useCallback(async (c: Category) => {
        if (!user) return false;
        const normalized = c.name.trim().toLowerCase();
        const exists = categories.some(x => x.name.trim().toLowerCase() === normalized);
        if (exists) {
            addToast(`Category "${c.name.trim()}" already exists!`, 'error');
            return false;
        }
        return persist('Could not add the category.', async () => {
            await dbSaveCategory(user.id, c);
            queryClient.setQueryData<Category[]>(queryKeys.categories(user.id), prev => [...(prev ?? []), c]);
            addToast('Category added!');
        });
    }, [user, categories, queryClient, addToast, persist]);

    const updateCategory = useCallback(async (c: Category) => {
        if (!user) return false;
        const normalized = c.name.trim().toLowerCase();
        const exists = categories.some(x => x.id !== c.id && x.name.trim().toLowerCase() === normalized);
        if (exists) {
            addToast(`Category "${c.name.trim()}" already exists!`, 'error');
            return false;
        }
        return persist('Could not update the category.', async () => {
            await dbSaveCategory(user.id, c);
            queryClient.setQueryData<Category[]>(queryKeys.categories(user.id), prev =>
                (prev ?? []).map(x => (x.id === c.id ? c : x)));
            addToast('Category updated!');
        });
    }, [user, categories, queryClient, addToast, persist]);

    const deleteCategoryFn = useCallback(async (id: string) => {
        if (!user) return false;
        return persist('Could not delete the category.', async () => {
            await dbDeleteCategory(user.id, id);
            queryClient.setQueryData<Category[]>(queryKeys.categories(user.id), prev =>
                (prev ?? []).filter(c => c.id !== id));
            queryClient.setQueryData<Goal[]>(queryKeys.goals(user.id), prev =>
                (prev ?? []).map(g => (g.categoryId === id ? { ...g, categoryId: undefined } : g)));
            queryClient.setQueryData<Budget[]>(queryKeys.budgets(user.id), prev =>
                (prev ?? []).map(b => (b.categoryIds.includes(id) ? { ...b, categoryIds: b.categoryIds.filter(c => c !== id) } : b)));
            addToast('Category deleted', 'info');
        });
    }, [user, queryClient, addToast, persist]);

    const saveBudgetFn = useCallback(async (b: Budget, options?: { quiet?: boolean }) => {
        if (!user) return false;
        return persist('Could not save the budget.', async () => {
            await dbSaveBudget(user.id, b);
            queryClient.setQueryData<Budget[]>(queryKeys.budgets(user.id), prev => upsertById(prev, b));
            if (!options?.quiet) addToast('Budget saved!');
        });
    }, [user, queryClient, addToast, persist]);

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
            addToast('Goal saved!');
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

    const updateSettingsFn = useCallback(async (s: AppSettings) => {
        if (!user) return false;
        return persist('Could not save settings.', async () => {
            await dbSaveSettings(user.id, s);
            queryClient.setQueryData<AppSettings>(queryKeys.settings(user.id), s);
            addToast('Settings saved!');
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
        transactions, categories, budgets, goals, settings, isLoading, loadError,
        incomePinUnlocked, isIncomeLocked, verifyIncomePin, lockIncomePin,
        amountsHidden, toggleAmountsHidden, justAddedId,
        addTransaction, updateTransaction, deleteTransaction: deleteTransactionFn,
        addCategory, updateCategory, deleteCategory: deleteCategoryFn,
        saveBudget: saveBudgetFn, deleteBudget: deleteBudgetFn,
        saveGoal: saveGoalFn, deleteGoal: deleteGoalFn,
        updateSettings: updateSettingsFn, setCycleStartDay, getCategoryById,
        toasts, addToast, removeToast,
        refreshData,
    }), [
        transactions, categories, budgets, goals, settings, isLoading, loadError,
        incomePinUnlocked, isIncomeLocked, verifyIncomePin, lockIncomePin,
        amountsHidden, toggleAmountsHidden, justAddedId,
        addTransaction, updateTransaction, deleteTransactionFn,
        addCategory, updateCategory, deleteCategoryFn,
        saveBudgetFn, deleteBudgetFn,
        saveGoalFn, deleteGoalFn,
        updateSettingsFn, setCycleStartDay, getCategoryById,
        toasts, addToast, removeToast,
        refreshData,
    ]);

    return (
        <AppContext.Provider value={contextValue}>
            {children}
        </AppContext.Provider>
    );
}

export function useApp() {
    const ctx = useContext(AppContext);
    if (!ctx) throw new Error('useApp must be used within AppProvider');
    return ctx;
}
