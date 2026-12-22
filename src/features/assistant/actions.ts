import { z } from 'zod';
import { format, isValid, parseISO } from 'date-fns';
import type { Budget, Category, Goal, Transaction } from '@/shared/types';
import { addMoney, roundMoney } from '@/shared/lib/money';
import { guessCategoryIcon } from '@/shared/lib/categoryIcon';
import type { Refs } from '@/features/assistant/context';

const day = z.string().describe('yyyy-MM-dd');
const money = z.coerce.number();

export const actionSchema = z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('add_transaction'), type: z.enum(['income', 'expense']), amount: money, description: z.string(), categoryId: z.string().nullable().default(null), date: day }),
    z.object({ kind: z.literal('update_transaction'), ref: z.string(), amount: money.nullable().default(null), description: z.string().nullable().default(null), categoryId: z.string().nullable().default(null), date: day.nullable().default(null) }),
    z.object({ kind: z.literal('delete_transaction'), ref: z.string() }),
    z.object({
        kind: z.literal('set_budget'),
        budgetId: z.string().nullable().default(null).describe('id of an existing budget to change, or null for a new one'),
        name: z.string(),
        amount: money,
        categoryIds: z.array(z.string()).default([]).describe('leave empty to keep the categories of a budget being changed'),
        month: z.string().nullable().default(null).describe('yyyy-MM budgeting month for a monthly budget; null with dates for a custom range'),
        startDate: day.nullable().default(null),
        endDate: day.nullable().default(null),
    }),
    z.object({ kind: z.literal('delete_budget'), budgetId: z.string() }),
    z.object({ kind: z.literal('add_goal'), name: z.string(), targetAmount: money, deadline: day, categoryId: z.string().nullable().default(null) }),
    z.object({ kind: z.literal('update_goal'), goalId: z.string(), name: z.string().nullable().default(null), targetAmount: money.nullable().default(null), deadline: day.nullable().default(null), addAmount: money.nullable().default(null).describe('money to add to what is saved; negative to take some out') }),
    z.object({ kind: z.literal('add_category'), name: z.string(), type: z.enum(['income', 'expense', 'both']), color: z.string().nullable().default(null) }),
]);

export type Action = z.infer<typeof actionSchema>;

export interface Store {
    transactions: Transaction[];
    categories: Category[];
    budgets: Budget[];
    goals: Goal[];
    incomeHidden: boolean;
    addTransaction: (t: Transaction, options?: { quiet?: boolean }) => Promise<boolean>;
    updateTransaction: (t: Transaction, options?: { quiet?: boolean }) => Promise<boolean>;
    deleteTransaction: (id: string) => Promise<boolean>;
    saveBudget: (b: Budget, options?: { quiet?: boolean }) => Promise<boolean>;
    deleteBudget: (id: string) => Promise<boolean>;
    saveGoal: (g: Goal) => Promise<boolean>;
    deleteGoal: (id: string) => Promise<boolean>;
    addCategory: (c: Category) => Promise<boolean>;
    deleteCategory: (id: string) => Promise<boolean>;
}

/** An action checked against the data, with its target resolved and the
 * words for its card. Invalid ones carry `problem` instead of being applied. */
export interface Proposal {
    id: string;
    action: Action;
    title: string;
    detail: string;
    problem: string | null;
    /** The transaction id an update/delete points at. */
    targetId?: string;
}

const isDay = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && isValid(parseISO(s));
const nice = (s: string) => format(parseISO(s), 'd MMM yyyy');

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** By id, or by name: for a category created by the same reply, and for
 * models that send the name anyway. */
const findCategory = (store: Store, value: string | null) =>
    (value ? store.categories.find(c => c.id === value) ?? store.categories.find(c => sameName(c.name, value)) : undefined);

/** `coming` holds the names of categories proposed in the same reply. */
export function propose(action: Action, store: Store, refs: Refs, fmt: (n: number) => string, coming: string[] = []): Proposal {
    const id = crypto.randomUUID();
    const cat = (value: string | null) => findCategory(store, value);
    const catName = (value: string | null) => cat(value)?.name ?? (value ? coming.find(n => sameName(n, value)) : undefined);
    const wrongKind = (value: string | null, type: Transaction['type']) => {
        const c = cat(value);
        return c && c.type !== 'both' && c.type !== type ? `${c.name} is ${c.type === 'income' ? 'an income' : 'a spending'} category.` : null;
    };
    const base = { id, action, problem: null as string | null };
    switch (action.kind) {
        case 'add_transaction': {
            const name = catName(action.categoryId);
            const problem = !(action.amount > 0) ? 'The amount must be above zero.'
                : !isDay(action.date) ? 'The date is not valid.'
                    : !name ? 'It needs a category. Say which one.'
                        : action.type === 'income' && store.incomeHidden ? 'Income is locked.' : wrongKind(action.categoryId, action.type);
            return { ...base, problem, title: `Add ${action.type} · ${fmt(action.amount)}`, detail: [action.description, name, isDay(action.date) ? nice(action.date) : null].filter(Boolean).join(' · ') };
        }
        case 'update_transaction':
        case 'delete_transaction': {
            const targetId = refs.id(action.ref);
            const t = store.transactions.find(x => x.id === targetId);
            const what = t ? `${t.description} · ${fmt(t.amount)} · ${nice(t.date.slice(0, 10))}` : action.ref;
            if (!t) return { ...base, problem: 'That entry was not found.', title: action.kind === 'delete_transaction' ? 'Delete entry' : 'Change entry', detail: what };
            if (action.kind === 'delete_transaction') return { ...base, targetId, title: 'Delete entry', detail: what };
            const changes = [
                action.amount !== null && `amount → ${fmt(action.amount)}`,
                action.description !== null && `name → ${action.description}`,
                action.categoryId !== null && `category → ${catName(action.categoryId) ?? '?'}`,
                action.date !== null && isDay(action.date) && `date → ${nice(action.date)}`,
            ].filter(Boolean);
            const problem = action.categoryId !== null && !catName(action.categoryId) ? 'That category does not exist.'
                : action.description !== null && !action.description.trim() ? 'The name is empty.'
                : action.amount !== null && !(action.amount > 0) ? 'The amount must be above zero.'
                    : action.date !== null && !isDay(action.date) ? 'The date is not valid.'
                        : changes.length === 0 ? 'Nothing to change.' : wrongKind(action.categoryId, t.type);
            return { ...base, targetId, problem, title: `Change ${t.description}`, detail: changes.join(', ') };
        }
        case 'set_budget': {
            const existing = action.budgetId ? store.budgets.find(b => b.id === action.budgetId) : undefined;
            const unknown = action.categoryIds.filter(c => !catName(c));
            const { month, startDate, endDate } = timelineOf(action, existing);
            const custom = month === null;
            const problem = action.budgetId && !existing ? 'That budget was not found.'
                : !action.name.trim() ? 'It needs a name.'
                : !(action.amount > 0) ? 'The amount must be above zero.'
                    : unknown.length ? 'A category in it does not exist.'
                        : custom && !(isDay(startDate) && isDay(endDate) && startDate! <= endDate!) ? 'The dates are not valid.'
                            : !custom && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? 'The month is not valid.' : null;
            const when = problem ? '' : custom ? `${nice(startDate!)} – ${nice(endDate!)}` : format(parseISO(`${month}-01`), 'MMMM yyyy');
            const cats = categoriesOf(action, existing).map(catName).filter(Boolean).join(', ');
            return { ...base, problem, title: `${existing ? 'Change' : 'New'} budget · ${action.name} · ${fmt(action.amount)}`, detail: [when, cats].filter(Boolean).join(' · ') };
        }
        case 'delete_budget': {
            const b = store.budgets.find(x => x.id === action.budgetId);
            return { ...base, problem: b ? null : 'That budget was not found.', title: 'Remove budget', detail: b ? `${b.name} · ${fmt(b.amount)}` : action.budgetId };
        }
        case 'add_goal':
            return {
                ...base,
                problem: !action.name.trim() ? 'It needs a name.' : !(action.targetAmount > 0) ? 'The target must be above zero.' : !isDay(action.deadline) ? 'The deadline is not valid.' : null,
                title: `New goal · ${action.name} · ${fmt(action.targetAmount)}`,
                detail: isDay(action.deadline) ? `by ${nice(action.deadline)}` : '',
            };
        case 'update_goal': {
            const g = store.goals.find(x => x.id === action.goalId);
            const changes = [
                action.addAmount !== null && (action.addAmount < 0 ? `take out ${fmt(-action.addAmount)}` : `add ${fmt(action.addAmount)}`),
                action.targetAmount !== null && `target → ${fmt(action.targetAmount)}`,
                action.deadline !== null && isDay(action.deadline) && `deadline → ${nice(action.deadline)}`,
                action.name !== null && `name → ${action.name}`,
            ].filter(Boolean);
            const problem = !g ? 'That goal was not found.'
                : action.addAmount === 0 ? 'The amount must not be zero.'
                    : action.addAmount !== null && addMoney(g.currentAmount, action.addAmount) < 0 ? `Only ${fmt(g.currentAmount)} is saved.`
                        : action.targetAmount !== null && !(action.targetAmount > 0) ? 'The target must be above zero.'
                            : action.deadline !== null && !isDay(action.deadline) ? 'The deadline is not valid.'
                                : action.name !== null && !action.name.trim() ? 'The name is empty.'
                                    : changes.length === 0 ? 'Nothing to change.' : null;
            return { ...base, problem, title: `Goal · ${g?.name ?? '?'}`, detail: changes.join(', ') };
        }
        case 'add_category': {
            const exists = store.categories.some(c => sameName(c.name, action.name));
            return { ...base, problem: exists ? 'A category with that name exists.' : !action.name.trim() ? 'It needs a name.' : null, title: `New category · ${action.name}`, detail: action.type };
        }
    }
}

/** Changing only the amount of a budget may leave out when it runs; it keeps its own dates then. */
function timelineOf(a: Extract<Action, { kind: 'set_budget' }>, existing: Budget | undefined) {
    if (a.month || a.startDate || a.endDate || !existing) return a;
    return existing.timelineType === 'monthly'
        ? { month: existing.month, startDate: null, endDate: null }
        : { month: null, startDate: existing.startDate ?? null, endDate: existing.endDate ?? null };
}

/** Models leave the categories out when only the amount changes, so none given means the same as before. */
const categoriesOf = (a: Extract<Action, { kind: 'set_budget' }>, existing: Budget | undefined) =>
    (a.categoryIds.length || !existing ? a.categoryIds : existing.categoryIds);

const PALETTE = ['#e07a3f', '#3f8ae0', '#3fb87a', '#b05fd6', '#d6a23f', '#d65f7a', '#5fc4d6', '#8a8f3f'];

/** Applies one proposal through the app's own mutations (so caches, budgets
 * and toasts stay right) and returns how to undo it, or null on failure. */
export async function apply(p: Proposal, store: Store): Promise<(() => Promise<boolean>) | null> {
    const a = p.action;
    switch (a.kind) {
        case 'add_transaction': {
            const categoryId = findCategory(store, a.categoryId)?.id;
            if (!categoryId) return null;
            const t: Transaction = { id: crypto.randomUUID(), type: a.type, amount: roundMoney(a.amount), description: a.description.trim() || 'Entry', categoryId, date: a.date };
            return (await store.addTransaction(t, { quiet: true })) ? () => store.deleteTransaction(t.id) : null;
        }
        case 'update_transaction': {
            const prev = store.transactions.find(x => x.id === p.targetId);
            const categoryId = findCategory(store, a.categoryId)?.id;
            if (!prev || (a.categoryId !== null && !categoryId)) return null;
            const next: Transaction = {
                ...prev,
                ...(a.amount !== null && { amount: roundMoney(a.amount) }),
                ...(a.description !== null && { description: a.description }),
                ...(categoryId && { categoryId }),
                ...(a.date !== null && { date: a.date }),
            };
            return (await store.updateTransaction(next, { quiet: true })) ? () => store.updateTransaction(prev, { quiet: true }) : null;
        }
        case 'delete_transaction': {
            const prev = store.transactions.find(x => x.id === p.targetId);
            if (!prev) return null;
            return (await store.deleteTransaction(prev.id)) ? () => store.addTransaction(prev, { quiet: true }) : null;
        }
        case 'set_budget': {
            const prev = a.budgetId ? store.budgets.find(b => b.id === a.budgetId) : undefined;
            const { month, startDate, endDate } = timelineOf(a, prev);
            const named = a.categoryIds.map(c => findCategory(store, c)?.id).filter(c => c !== undefined);
            if (named.length < a.categoryIds.length || (a.budgetId && !prev)) return null;
            const categoryIds = categoriesOf({ ...a, categoryIds: named }, prev);
            const next: Budget = {
                id: prev?.id ?? crypto.randomUUID(),
                name: a.name.trim(),
                amount: roundMoney(a.amount),
                categoryIds,
                timelineType: month === null ? 'custom' : 'monthly',
                month: month ?? startDate!.slice(0, 7),
                ...(month === null && { startDate: startDate!, endDate: endDate! }),
            };
            if (!(await store.saveBudget(next, { quiet: true }))) return null;
            return prev ? () => store.saveBudget(prev, { quiet: true }) : () => store.deleteBudget(next.id);
        }
        case 'delete_budget': {
            const prev = store.budgets.find(b => b.id === a.budgetId);
            if (!prev) return null;
            const assigned = store.transactions.filter(t => t.budgetId === prev.id);
            if (!(await store.deleteBudget(prev.id))) return null;
            return async () => {
                if (!(await store.saveBudget(prev, { quiet: true }))) return false;
                for (const t of assigned) if (!(await store.updateTransaction(t, { quiet: true }))) return false;
                return true;
            };
        }
        case 'add_goal': {
            const now = new Date().toISOString();
            const g: Goal = { id: crypto.randomUUID(), name: a.name.trim(), targetAmount: roundMoney(a.targetAmount), currentAmount: 0, deadline: a.deadline, categoryId: findCategory(store, a.categoryId)?.id, status: 'active', createdAt: now, updatedAt: now };
            return (await store.saveGoal(g)) ? () => store.deleteGoal(g.id) : null;
        }
        case 'update_goal': {
            const prev = store.goals.find(g => g.id === a.goalId);
            if (!prev) return null;
            const target = a.targetAmount !== null ? roundMoney(a.targetAmount) : prev.targetAmount;
            const saved = a.addAmount !== null ? addMoney(prev.currentAmount, a.addAmount) : prev.currentAmount;
            const next: Goal = {
                ...prev,
                name: a.name?.trim() ?? prev.name,
                targetAmount: target,
                deadline: a.deadline ?? prev.deadline,
                currentAmount: saved,
                status: saved >= target ? 'completed' : prev.status === 'completed' ? 'active' : prev.status,
                updatedAt: new Date().toISOString(),
            };
            return (await store.saveGoal(next)) ? () => store.saveGoal(prev) : null;
        }
        case 'add_category': {
            const c: Category = {
                id: crypto.randomUUID(),
                name: a.name.trim(),
                type: a.type,
                icon: guessCategoryIcon(a.name) ?? 'other',
                color: a.color && /^#[0-9a-f]{6}$/i.test(a.color) ? a.color : PALETTE[store.categories.length % PALETTE.length],
            };
            return (await store.addCategory(c)) ? () => store.deleteCategory(c.id) : null;
        }
    }
}
