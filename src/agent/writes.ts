import { addDays, differenceInCalendarDays, parseISO } from 'date-fns';
import type { Change, Commit } from '../../supabase/functions/pace-mcp/contract';
import type { Budget, Category, Goal, Transaction } from '@/shared/types';
import { fromBudget, fromCategory, fromGoal, fromTransaction, type fromSettings } from '@/shared/data/rows';
import { budgetInterval, resolveTransactionBudget, swapCategory } from '@/shared/lib/budgets';
import { formatMoneyParts } from '@/shared/lib/currency';
import { guessCategoryIcon } from '@/shared/lib/categoryIcon';
import { ordinal, periodLabel, periodShift, shiftPeriod } from '@/shared/lib/cycle';
import { addMoney, roundMoney, toMinor } from '@/shared/lib/money';
import { checkEntry } from '@/features/capture/captureMemory';
import {
    AgentError, findCategory, findEntry, findGoal, guessCategory, matchName, norm, quoted, readDay, readMonth, sayDay, shortId, ymd, type Ctx,
} from '@/agent/context';
import { budgetRows, budgetsIn, goalRow, INCOME_OFF } from '@/agent/reads';

/** What a writing tool decided: something to save, or a question to settle first. */
export type Plan =
    | { ask: string }
    | { commit: Omit<Commit, 'tool'>; reply: () => Record<string, unknown>; card?: () => Card };

/** What the card in the chat shows: the entries as they are now, and the choices for editing them. */
export interface Card extends Record<string, unknown> {
    entries: { id: string; type: 'expense' | 'income'; amount: number; shown: string; description: string; date: string; day: string; category: string }[];
    budgets: string[];
    categories: { expense: string[]; income: string[] };
    symbol: string;
    today: string;
    yesterday: string;
}

const put = (table: Change['table'], row: { id: string }): Change => ({ table, id: row.id, after: row });
const drop = (table: Change['table'], id: string): Change => ({ table, id, after: null });
const putEntry = (t: Transaction) => put('transactions', fromTransaction(t));
const putBudget = (b: Budget) => put('budgets', fromBudget(b));
const putGoal = (g: Goal) => put('goals', fromGoal(g));
const putCategory = (c: Category) => put('categories', fromCategory(c));

const MAX_AMOUNT = 1_000_000_000;

function readAmount(amount: number, what = 'The amount'): number {
    const value = roundMoney(amount);
    if (!(value > 0)) throw new AgentError(`${what} must be above zero.`);
    if (value > MAX_AMOUNT) throw new AgentError(`${what} is too large to be right. Check it with the user.`);
    return value;
}

const confirmFirst = (what: string) => ({ ask: `${what} Nothing is deleted yet. Once the user agrees, call this again with confirm: true.` });

const list = (names: string[]) => (names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`);

/** How the budgets these entries fall in stand once they are saved. */
function budgetEffects(ctx: Ctx, saved: Transaction[], transactions: Transaction[]): string[] {
    const ids = new Set(saved.map(t => (t.type === 'expense' ? resolveTransactionBudget(t, ctx.budgets, ctx.startDay) : undefined)));
    const touched = ctx.budgets.filter(b => ids.has(b.id));
    return budgetRows({ ...ctx, transactions }, touched).map(b => (b.left >= 0
        ? `${b.name} budget: ${ctx.money(b.left)} left of ${ctx.money(b.limit)}`
        : `${b.name} budget: ${ctx.money(-b.left)} over its ${ctx.money(b.limit)}`));
}

export function cardOf(ctx: Ctx, entries: Transaction[], transactions: Transaction[]): Card {
    const named = (type: Transaction['type']) => ctx.categories.filter(c => c.type === type || c.type === 'both').map(c => c.name);
    return {
        entries: entries.map(t => {
            const date = t.date.slice(0, 10);
            return {
                id: shortId(t.id), type: t.type, amount: t.amount, shown: ctx.money(t.amount), description: t.description,
                date, day: sayDay(ctx, date), category: ctx.categoryName(t.categoryId),
            };
        }),
        budgets: budgetEffects(ctx, entries, transactions),
        categories: { expense: named('expense'), income: named('income') },
        symbol: formatMoneyParts(0, ctx.settings.currency).symbol,
        today: ctx.day,
        yesterday: ymd(addDays(ctx.today, -1)),
    };
}

/** The same card for entries saved earlier, for a chat that is opened again. */
export function entryCard(ctx: Ctx, a: { ids: string[] }): Card {
    const wanted = new Set(a.ids);
    return cardOf(ctx, ctx.transactions.filter(t => wanted.has(shortId(t.id))), ctx.transactions);
}

// ─── Entries ──────────────────────────────────────────────────────────────

/** "₹200 Auto (Transport, today)", with the id in brackets for the model. */
const line = (ctx: Ctx, t: Transaction, withId = false) =>
    `${ctx.money(t.amount)} ${t.description}${withId ? ` [${shortId(t.id)}]` : ''} (${ctx.categoryName(t.categoryId)}, ${sayDay(ctx, t.date.slice(0, 10))})`;

export interface NewEntry {
    amount: number;
    description: string;
    type?: 'expense' | 'income';
    category?: string;
    kind?: string;
    date?: string;
    notes?: string;
    tags?: string[];
}

function readEntryDate(ctx: Ctx, said: string | undefined): string {
    const date = said ? readDay(ctx, said) : ctx.day;
    if (Math.abs(differenceInCalendarDays(parseISO(date), ctx.today)) > 366 * 10) throw new AgentError(`${date} is too far away to be right. Check the date; today is ${ctx.day}.`);
    return date;
}

export function addEntries(ctx: Ctx, a: { entries: NewEntry[]; repeat?: boolean }): Plan {
    const notes: string[] = [];
    const added = a.entries.map((e): Transaction => {
        const type = e.type ?? 'expense';
        if (type === 'income' && ctx.incomeHidden) throw new AgentError(INCOME_OFF);
        const description = e.description.trim();
        if (!description) throw new AgentError('Each entry needs a few words saying what it was.');
        const names = () => ctx.categories.filter(c => c.type !== (type === 'income' ? 'expense' : 'income')).map(c => c.name).join(', ');
        const guess = e.category ? { category: findCategory(ctx, e.category, type), sure: true } : guessCategory(ctx, description, type, e.kind);
        if (!guess) throw new AgentError(`Which category is "${description}"? They are ${names()}.`);
        const { category, sure } = guess;
        const t: Transaction = {
            id: crypto.randomUUID(), amount: readAmount(e.amount), type, categoryId: category.id, description,
            date: readEntryDate(ctx, e.date), currency: ctx.settings.currency,
            ...(e.notes?.trim() && { notes: e.notes.trim() }),
            ...(e.tags?.length && { tags: e.tags }),
        };
        if (!sure) notes.push(`"${description}" went to ${category.name} because nothing else fitted. If one of these does, change it: ${names()}`);
        const odd = checkEntry(ctx.transactions, t);
        if (odd?.kind === 'duplicate') notes.push(`there was already a ${ctx.money(t.amount)} entry that day ("${odd.description}"); mention it in case this is the same one`);
        if (odd?.kind === 'unusual') notes.push(`${ctx.money(t.amount)} is far above the usual ${ctx.money(odd.low)}–${ctx.money(odd.high)} for ${category.name}; check the amount with them`);
        return t;
    });
    const summary = `Added ${list(added.map(t => line(ctx, t)))}`;
    const same = added.map(t => [t.type, toMinor(t.amount), t.categoryId, t.date, norm(t.description)].join('|')).sort().join('\n');
    const transactions = [...added, ...ctx.transactions];
    return {
        commit: { summary, changes: added.map(putEntry), ...(!a.repeat && { fingerprint: `add\n${same}` }) },
        reply: () => ({ added: added.map(t => line(ctx, t, true)), budgets: budgetEffects(ctx, added, transactions), notes }),
        card: () => cardOf(ctx, added, transactions),
    };
}

export interface EntryEdit {
    ids: string[];
    amount?: number;
    description?: string;
    category?: string;
    date?: string;
    type?: 'expense' | 'income';
    notes?: string;
    tags?: string[];
    budget?: string;
}

const pickEntries = (ctx: Ctx, ids: string[]) => [...new Set(ids)].map(id => findEntry(ctx, id));

export function updateEntries(ctx: Ctx, a: EntryEdit): Plan {
    const before = pickEntries(ctx, a.ids);
    if (a.type === 'income' && ctx.incomeHidden) throw new AgentError(INCOME_OFF);
    if (a.description !== undefined && !a.description.trim()) throw new AgentError('The new name is empty.');
    const after = before.map((t): Transaction => {
        const type = a.type ?? t.type;
        const date = a.date ? readEntryDate(ctx, a.date) : t.date;
        const category = a.category ? findCategory(ctx, a.category, type) : ctx.categories.find(c => c.id === t.categoryId);
        if (a.type && !a.category && category && category.type !== 'both' && category.type !== type) throw new AgentError(`${category.name} is not an ${type} category. Say which category it should move to.`);
        return {
            ...t, type, date,
            categoryId: category?.id ?? t.categoryId,
            ...(a.amount !== undefined && { amount: readAmount(a.amount) }),
            ...(a.description !== undefined && { description: a.description.trim() }),
            ...(a.notes !== undefined && { notes: a.notes.trim() || undefined }),
            ...(a.tags !== undefined && { tags: a.tags.length ? a.tags : undefined }),
            ...(a.budget !== undefined && { budgetId: a.budget.trim() ? budgetForDay(ctx, a.budget, date).id : undefined }),
        };
    });
    const changed = after.filter((t, i) => JSON.stringify(fromTransaction(t)) !== JSON.stringify(fromTransaction(before[i])));
    if (changed.length === 0) throw new AgentError('That changes nothing: it is already like that. Say what should be different.');
    const what = [
        a.amount !== undefined && `amount to ${ctx.money(roundMoney(a.amount))}`,
        a.description !== undefined && `name to "${a.description.trim()}"`,
        a.category && `category to ${ctx.categoryName(after[0].categoryId)}`,
        a.date && `date to ${sayDay(ctx, after[0].date)}`,
        a.type && `type to ${a.type}`,
        a.notes !== undefined && 'notes',
        a.tags !== undefined && 'tags',
        a.budget !== undefined && (a.budget.trim() ? 'budget' : 'budget back to automatic'),
    ].filter(Boolean).join(', ');
    const summary = `Changed ${before.length === 1 ? `${before[0].description} (${ctx.money(before[0].amount)})` : `${changed.length} entries`}: ${what}`;
    const byId = new Map(changed.map(t => [t.id, t]));
    const transactions = ctx.transactions.map(t => byId.get(t.id) ?? t);
    return {
        commit: { summary, changes: changed.map(putEntry) },
        reply: () => ({ done: summary, now: changed.slice(0, 5).map(t => line(ctx, t, true)), budgets: budgetEffects(ctx, changed, transactions) }),
        card: () => cardOf(ctx, changed, transactions),
    };
}

export interface Deletion {
    what: 'entries' | 'budget' | 'goal' | 'category';
    ids?: string[];
    name?: string;
    month?: string;
    moveTo?: string;
    confirm?: boolean;
}

export function remove(ctx: Ctx, { what, ids, name, ...rest }: Deletion): Plan {
    if (what === 'entries') {
        if (!ids?.length) throw new AgentError('Pass the ids of the entries to delete. search_entries finds them.');
        return deleteEntries(ctx, { ids, ...rest });
    }
    if (!name?.trim()) throw new AgentError(`Pass the name of the ${what} to delete.`);
    const run = { budget: deleteBudget, goal: deleteGoal, category: deleteCategory }[what];
    return run(ctx, { name, ...rest });
}

/** As in the app, a few entries go at once, because one undo brings them back. */
const DELETE_AT_ONCE = 3;

function deleteEntries(ctx: Ctx, a: { ids: string[]; confirm?: boolean }): Plan {
    const gone = pickEntries(ctx, a.ids);
    const names = list(gone.map(t => `${ctx.money(t.amount)} ${t.description} from ${sayDay(ctx, t.date.slice(0, 10))}`));
    if (gone.length > DELETE_AT_ONCE && !a.confirm) return confirmFirst(`This deletes ${gone.length} entries: ${names}.`);
    const summary = `Deleted ${names}`;
    const ids = new Set(gone.map(t => t.id));
    return {
        commit: { summary, changes: gone.map(t => drop('transactions', t.id)) },
        reply: () => ({ done: summary, budgets: budgetEffects(ctx, gone, ctx.transactions.filter(t => !ids.has(t.id))) }),
    };
}

// ─── Budgets ──────────────────────────────────────────────────────────────

function oneBudget(among: Budget[], spoken: string, when: string): Budget {
    const hits = matchName(among, spoken);
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) throw new AgentError(`"${spoken}" could be ${quoted(hits.map(b => b.name))}. Ask which one.`);
    throw new AgentError(among.length ? `No budget ${when} is called "${spoken}". They are ${quoted(among.map(b => b.name))}.` : `There are no budgets ${when}.`);
}

function budgetForDay(ctx: Ctx, spoken: string, day: string): Budget {
    const at = parseISO(day.slice(0, 10));
    return oneBudget(ctx.budgets.filter(b => {
        const { start, end } = budgetInterval(b, ctx.startDay);
        return at >= start && at <= end;
    }), spoken, 'for that date');
}

export interface BudgetInput {
    name: string;
    amount?: number;
    categories?: string[];
    month?: string;
    from?: string;
    to?: string;
    newName?: string;
}

function planBudget(ctx: Ctx, b: BudgetInput): { budget: Budget; isNew: boolean; when: string } {
    const name = b.name.trim();
    if (!name) throw new AgentError('The budget needs a name.');
    const custom = !!(b.from || b.to);
    if (custom && !(b.from && b.to)) throw new AgentError('A budget with its own dates needs both from and to.');
    const month = readMonth(ctx, b.month);
    const among = budgetsIn(ctx, month);
    const hits = matchName(among, name);
    // Only the very same name counts as the same budget once there are details to
    // make a new one, so "Food trip" doesn't overwrite "Food".
    const same = ctx.budgets.find(x => norm(x.name) === norm(name) && (custom ? x.startDate === readDay(ctx, b.from!) && x.endDate === readDay(ctx, b.to!) : among.includes(x)));
    const existing = same ?? (b.categories || custom ? undefined : hits.length === 1 ? hits[0] : undefined);
    if (!existing && hits.length > 1 && !b.categories) throw new AgentError(`"${name}" could be ${quoted(hits.map(x => x.name))}. Ask which one.`);

    const categoryIds = b.categories ? [...new Set(b.categories.map(c => findCategory(ctx, c, 'expense').id))] : undefined;
    if (existing) {
        const budget: Budget = {
            ...existing,
            name: b.newName?.trim() || existing.name,
            amount: b.amount !== undefined ? readAmount(b.amount, 'The limit') : existing.amount,
            categoryIds: categoryIds ?? existing.categoryIds,
            ...(custom && { timelineType: 'custom' as const, startDate: readDay(ctx, b.from!), endDate: readDay(ctx, b.to!) }),
        };
        if (JSON.stringify(budget) === JSON.stringify(existing)) throw new AgentError(`The ${existing.name} budget is already like that.`);
        return { budget, isNew: false, when: budget.timelineType === 'monthly' ? periodLabel(budget.month, ctx.startDay) : `${budget.startDate} to ${budget.endDate}` };
    }
    if (b.amount === undefined) throw new AgentError(`There is no "${name}" budget for ${periodLabel(month, ctx.startDay)}. To make one, give its amount.`);
    const ids = categoryIds ?? [findCategory(ctx, name, 'expense').id];
    const base = { id: crypto.randomUUID(), name: b.newName?.trim() || name, categoryIds: ids, amount: readAmount(b.amount, 'The limit') };
    if (!custom) return { budget: { ...base, month, timelineType: 'monthly' }, isNew: true, when: periodLabel(month, ctx.startDay) };
    const startDate = readDay(ctx, b.from!);
    const endDate = readDay(ctx, b.to!);
    if (startDate > endDate) throw new AgentError('The budget ends before it starts.');
    return { budget: { ...base, month: startDate.slice(0, 7), timelineType: 'custom', startDate, endDate }, isNew: true, when: `${startDate} to ${endDate}` };
}

export function saveBudgets(ctx: Ctx, a: { budgets: BudgetInput[] }): Plan {
    const budgets = [...ctx.budgets];
    const notes: string[] = [];
    const plans = a.budgets.map(b => {
        const p = planBudget({ ...ctx, budgets }, b);
        const at = budgets.findIndex(x => x.id === p.budget.id);
        if (at >= 0) budgets[at] = p.budget;
        else budgets.push(p.budget);
        if (p.isNew && p.budget.timelineType === 'monthly') {
            const other = budgets.find(x => x.id !== p.budget.id && x.timelineType === 'monthly' && x.month === p.budget.month && x.categoryIds.some(c => p.budget.categoryIds.includes(c)));
            if (other) notes.push(`the ${other.name} budget already covers ${list(p.budget.categoryIds.filter(c => other.categoryIds.includes(c)).map(ctx.categoryName))} that month, and spending counts toward the older one`);
        }
        return p;
    });
    const summary = list(plans.map(p => `${p.isNew ? 'New' : 'Changed'} budget ${p.budget.name}: ${ctx.money(p.budget.amount)} for ${p.when}`));
    return {
        commit: { summary, changes: plans.map(p => putBudget(p.budget)) },
        reply: () => ({
            done: summary,
            budgets: budgetRows({ ...ctx, budgets }, plans.map(p => p.budget)),
            notes,
        }),
    };
}

function deleteBudget(ctx: Ctx, a: { name: string; month?: string; confirm?: boolean }): Plan {
    const month = readMonth(ctx, a.month);
    const b = oneBudget(budgetsIn(ctx, month), a.name, `for ${periodLabel(month, ctx.startDay)}`);
    const what = `the ${b.name} budget of ${ctx.money(b.amount)}`;
    if (!a.confirm) return confirmFirst(`This removes ${what}. The entries in it stay.`);
    const pinned = ctx.allTransactions.filter(t => t.budgetId === b.id);
    const summary = `Removed ${what}`;
    return {
        commit: { summary, changes: [...pinned.map(t => putEntry({ ...t, budgetId: undefined })), drop('budgets', b.id)] },
        reply: () => ({ done: summary }),
    };
}

// ─── Goals ────────────────────────────────────────────────────────────────

export interface GoalInput {
    name: string;
    target?: number;
    deadline?: string;
    addAmount?: number;
    category?: string;
    newName?: string;
    repeat?: boolean;
}

export function saveGoal(ctx: Ctx, a: GoalInput): Plan {
    const now = new Date().toISOString();
    const hits = matchName(ctx.goals, a.name);
    // Target and deadline together describe a new goal, unless the name is taken.
    const creating = a.target !== undefined && a.deadline !== undefined && !hits.some(g => norm(g.name) === norm(a.name));
    if (creating || ctx.goals.length === 0) {
        if (a.target === undefined || !a.deadline) throw new AgentError(`There is no goal called "${a.name}". To start one, give its target and deadline.`);
        const deadline = readDay(ctx, a.deadline);
        if (deadline <= ctx.day) throw new AgentError(`The deadline ${deadline} has already passed. Today is ${ctx.day}.`);
        const target = readAmount(a.target, 'The target');
        const saved = a.addAmount === undefined ? 0 : readAmount(a.addAmount, 'The starting amount');
        const g: Goal = {
            id: crypto.randomUUID(), name: a.name.trim(), targetAmount: target, currentAmount: saved, deadline,
            categoryId: a.category ? findCategory(ctx, a.category).id : undefined,
            status: saved >= target ? 'completed' : 'active', createdAt: now, updatedAt: now,
        };
        if (!g.name) throw new AgentError('The goal needs a name.');
        const summary = `New goal ${g.name}: ${ctx.money(target)} by ${deadline}`;
        return { commit: { summary, changes: [putGoal(g)] }, reply: () => ({ done: summary, goal: goalRow(ctx, g) }) };
    }

    const prev = findGoal(ctx, a.name);
    const target = a.target !== undefined ? readAmount(a.target, 'The target') : prev.targetAmount;
    const saved = a.addAmount !== undefined ? addMoney(prev.currentAmount, a.addAmount) : prev.currentAmount;
    if (a.addAmount !== undefined && roundMoney(a.addAmount) === 0) throw new AgentError('The amount must not be zero.');
    if (saved < 0) throw new AgentError(`Only ${ctx.money(prev.currentAmount)} is saved in ${prev.name}.`);
    const next: Goal = {
        ...prev,
        name: a.newName?.trim() || prev.name,
        targetAmount: target,
        currentAmount: saved,
        deadline: a.deadline ? readDay(ctx, a.deadline) : prev.deadline,
        categoryId: a.category ? findCategory(ctx, a.category).id : prev.categoryId,
        status: saved >= target ? 'completed' : prev.status === 'completed' ? 'active' : prev.status,
        updatedAt: now,
    };
    const what = [
        a.addAmount !== undefined && (a.addAmount > 0 ? `added ${ctx.money(a.addAmount)}` : `took out ${ctx.money(-a.addAmount)}`),
        next.targetAmount !== prev.targetAmount && `target to ${ctx.money(target)}`,
        next.deadline !== prev.deadline && `deadline to ${next.deadline}`,
        next.name !== prev.name && `name to ${next.name}`,
        next.categoryId !== prev.categoryId && 'category',
    ].filter(Boolean).join(', ');
    if (!what) throw new AgentError(`The ${prev.name} goal is already like that. Say what should change.`);
    const summary = `Goal ${prev.name}: ${what}`;
    return {
        commit: {
            summary, changes: [putGoal(next)],
            ...(a.addAmount !== undefined && !a.repeat && { fingerprint: `goal\n${prev.id}|${toMinor(a.addAmount)}` }),
        },
        reply: () => ({ done: summary, goal: goalRow(ctx, next) }),
    };
}

function deleteGoal(ctx: Ctx, a: { name: string; confirm?: boolean }): Plan {
    const g = findGoal(ctx, a.name);
    if (!a.confirm) return confirmFirst(`This deletes the ${g.name} goal, with ${ctx.money(g.currentAmount)} saved of ${ctx.money(g.targetAmount)}.`);
    const summary = `Deleted the ${g.name} goal (${ctx.money(g.currentAmount)} of ${ctx.money(g.targetAmount)})`;
    return { commit: { summary, changes: [drop('goals', g.id)] }, reply: () => ({ done: summary }) };
}

// ─── Categories ───────────────────────────────────────────────────────────

const PALETTE = ['#e07a3f', '#3f8ae0', '#3fb87a', '#b05fd6', '#d6a23f', '#d65f7a', '#5fc4d6', '#8a8f3f'];

export function saveCategory(ctx: Ctx, a: { name: string; type?: Category['type']; newName?: string }): Plan {
    const name = a.name.trim();
    if (!name) throw new AgentError('The category needs a name.');
    const taken = (n: string, except?: string) => ctx.categories.find(c => c.id !== except && norm(c.name) === norm(n));
    const changing = a.newName?.trim() ? findCategory(ctx, name) : taken(name);
    if (!changing) {
        const c: Category = {
            id: crypto.randomUUID(), name, type: a.type ?? 'expense',
            icon: guessCategoryIcon(name) ?? 'other', color: PALETTE[ctx.categories.length % PALETTE.length],
        };
        const summary = `New category ${c.name} (${c.type === 'both' ? 'spending and income' : c.type})`;
        return { commit: { summary, changes: [putCategory(c)] }, reply: () => ({ done: summary }) };
    }
    const next: Category = { ...changing, name: a.newName?.trim() || changing.name, type: a.type ?? changing.type };
    const clash = taken(next.name, changing.id);
    if (clash) throw new AgentError(`A category called "${clash.name}" already exists.`);
    const wrong = next.type === 'both' ? 0 : ctx.allTransactions.filter(t => t.categoryId === next.id && t.type !== next.type).length;
    if (wrong) throw new AgentError(`${changing.name} holds ${wrong} ${next.type === 'income' ? 'expenses' : 'income entries'}, so it can't become ${next.type} only. Use both, or move them first.`);
    if (next.name === changing.name && next.type === changing.type) throw new AgentError(`The category "${changing.name}" already exists.`);
    const summary = `Changed category ${changing.name}${next.name !== changing.name ? `, now called ${next.name}` : ''}${next.type !== changing.type ? `, now for ${next.type}` : ''}`;
    return { commit: { summary, changes: [putCategory(next)] }, reply: () => ({ done: summary }) };
}

function deleteCategory(ctx: Ctx, a: { name: string; moveTo?: string; confirm?: boolean }): Plan {
    const c = findCategory(ctx, a.name);
    const used = ctx.allTransactions.filter(t => t.categoryId === c.id);
    if (used.length > 0 && !a.moveTo) throw new AgentError(`${c.name} has ${used.length} entries. Ask which category they should move to, then pass it as moveTo.`);
    const target = a.moveTo ? findCategory(ctx, a.moveTo) : null;
    if (target?.id === c.id) throw new AgentError('The entries can’t move to the category being deleted.');
    const misfit = target && target.type !== 'both' && used.some(t => t.type !== target.type);
    if (misfit) throw new AgentError(`${target.name} is for ${target.type} only, and some of these entries are not. Pick another category.`);
    const moved = target && used.length > 0 ? ` and moves its ${used.length} entries to ${target.name}` : '';
    if (!a.confirm) return confirmFirst(`This deletes the category ${c.name}${moved}.`);
    const summary = `Deleted category ${c.name}${target && used.length > 0 ? `, ${used.length} entries moved to ${target.name}` : ''}`;
    return {
        commit: {
            summary,
            changes: [
                ...(target ? used.map(t => putEntry({ ...t, categoryId: target.id })) : []),
                ...ctx.budgets.filter(b => b.categoryIds.includes(c.id)).map(b => putBudget({ ...b, categoryIds: swapCategory(b.categoryIds, c.id, target?.id) })),
                ...ctx.goals.filter(g => g.categoryId === c.id).map(g => putGoal({ ...g, categoryId: target?.id })),
                drop('categories', c.id),
            ],
        },
        reply: () => ({ done: summary }),
    };
}

// ─── Settings ─────────────────────────────────────────────────────────────

export function saveSettings(ctx: Ctx, a: { monthStartDay?: number; monthlyIncomeGoal?: number }): Plan {
    const changes: Change[] = [];
    const said: string[] = [];
    if (a.monthlyIncomeGoal !== undefined) {
        if (ctx.incomeHidden) throw new AgentError(INCOME_OFF);
        const goal = roundMoney(a.monthlyIncomeGoal);
        if (goal < 0 || goal > MAX_AMOUNT) throw new AgentError('That income goal is not a usable amount.');
        if (goal !== ctx.settings.monthlyIncomeGoal) said.push(`monthly income goal is now ${ctx.money(goal)}`);
    }
    if (a.monthStartDay !== undefined && a.monthStartDay !== ctx.startDay) {
        const shift = periodShift(ctx.today, ctx.startDay, a.monthStartDay);
        if (shift !== 0) changes.push(...ctx.budgets.filter(b => b.timelineType === 'monthly').map(b => putBudget({ ...b, month: shiftPeriod(b.month, shift) })));
        said.push(`months now start on the ${ordinal(a.monthStartDay)}`);
    }
    if (said.length === 0) throw new AgentError('That changes nothing. Say the new month start day or income goal.');
    const fields: Partial<ReturnType<typeof fromSettings>> = {
        ...(a.monthlyIncomeGoal !== undefined && { monthly_income_goal: roundMoney(a.monthlyIncomeGoal) }),
        ...(a.monthStartDay !== undefined && { cycle_start_day: a.monthStartDay }),
    };
    changes.push({ table: 'settings', id: ctx.userId, after: fields });
    const summary = `Settings: ${said.join(', ')}`;
    return { commit: { summary, changes }, reply: () => ({ done: summary }) };
}
