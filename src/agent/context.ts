import { addDays, format, isValid, parseISO, startOfWeek } from 'date-fns';
import type { Snapshot, UserData } from '../../supabase/functions/pace-mcp/contract';
import type { AppSettings, Budget, Category, Goal, Transaction } from '@/shared/types';
import { DEFAULT_SETTINGS } from '@/shared/data/types';
import {
    toBudget, toCategory, toGoal, toSettings, toTransactions, type GoalRow, type Row, type SettingsRow, type TransactionColumns,
} from '@/shared/data/rows';
import { categoryForDescription } from '@/shared/lib/categoryGuess';
import { categoryIconKey, guessCategoryIcon, type CategoryIconKey } from '@/shared/lib/categoryIcon';
import { formatMoneyParts } from '@/shared/lib/currency';
import { periodBounds, periodLabel, periodOf, shiftPeriod } from '@/shared/lib/cycle';

/** A problem the model can fix or pass on, said in plain words. */
export class AgentError extends Error {}

export interface Ctx {
    userId: string;
    today: Date;
    /** Today as yyyy-MM-dd where the user lives. */
    day: string;
    startDay: number;
    /** The current budgeting month's key. */
    month: string;
    incomeHidden: boolean;
    /** Everything, including income while it is hidden: for checks, never for replies. */
    allTransactions: Transaction[];
    transactions: Transaction[];
    categories: Category[];
    budgets: Budget[];
    goals: Goal[];
    settings: AppSettings;
    changes: Snapshot['changes'];
    categoryName: (id: string) => string;
    money: (amount: number) => string;
}

type Known = Pick<Ctx, 'allTransactions' | 'categories' | 'budgets' | 'goals' | 'settings'>;

// The server hands over the same object while nothing has changed, so this is
// worked out once per change. Tools copy these lists; they never edit them.
const read = new WeakMap<UserData, Known>();

function readData(data: UserData): Known {
    let known = read.get(data);
    if (!known) {
        known = {
            settings: data.settings ? toSettings(data.settings as unknown as SettingsRow) : DEFAULT_SETTINGS,
            allTransactions: toTransactions(data.transactions as unknown as TransactionColumns),
            categories: (data.categories as unknown as Row<'categories'>[]).map(toCategory),
            budgets: (data.budgets as unknown as Row<'budgets'>[]).map(toBudget),
            goals: (data.goals as unknown as GoalRow[]).map(toGoal),
        };
        read.set(data, known);
    }
    return known;
}

export function buildCtx(s: Snapshot, now: Date): Ctx {
    const { settings, allTransactions, categories, budgets, goals } = readData(s.data);
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: s.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    const today = parseISO(day);
    const names = new Map(categories.map(c => [c.id, c.name]));
    return {
        userId: s.userId,
        today,
        day,
        startDay: settings.cycleStartDay,
        month: periodOf(today, settings.cycleStartDay),
        incomeHidden: !s.showIncome,
        allTransactions,
        transactions: s.showIncome ? allTransactions : allTransactions.filter(t => t.type !== 'income'),
        categories,
        budgets,
        goals,
        settings,
        changes: s.showIncome ? s.changes : s.changes.filter(c => !c.income),
        categoryName: id => names.get(id) ?? 'No category',
        money: amount => {
            const { sign, symbol, whole, fraction } = formatMoneyParts(amount, settings.currency, { trimZero: true });
            return `${sign}${symbol}${whole}${fraction}`;
        },
    };
}

// ─── Names, as heard ──────────────────────────────────────────────────────

export const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const stem = (w: string) => (w.length > 3 ? w.replace(/(?:ies|es|s|y)$/, '') : w);
const wordsOf = (s: string) => norm(s).split(' ').filter(w => w && w !== 'and' && w !== 'the').map(stem);

function bigrams(s: string): Map<string, number> {
    const out = new Map<string, number>();
    const text = ` ${norm(s)} `;
    for (let i = 0; i < text.length - 1; i++) {
        const pair = text.slice(i, i + 2);
        out.set(pair, (out.get(pair) ?? 0) + 1);
    }
    return out;
}

/** 0–1: how alike two names look. Forgives what speech recognition does to them. */
export function likeness(a: string, b: string): number {
    const x = bigrams(a);
    const y = bigrams(b);
    let shared = 0;
    let total = 0;
    for (const [pair, n] of x) {
        shared += Math.min(n, y.get(pair) ?? 0);
        total += n;
    }
    for (const n of y.values()) total += n;
    return total ? (2 * shared) / total : 0;
}

/** The items a spoken name fits best: the same name, then the same words, then
 * a close spelling. More than one means it is ambiguous. */
export function matchName<T extends { name: string }>(items: T[], spoken: string): T[] {
    const exact = items.filter(i => norm(i.name) === norm(spoken));
    if (exact.length) return exact;
    const said = wordsOf(spoken);
    if (said.length === 0) return [];
    const within = items.filter(i => {
        const own = wordsOf(i.name);
        return own.length > 0 && (said.every(w => own.includes(w)) || own.every(w => said.includes(w)));
    });
    if (within.length) return within;
    const close = items.map(item => ({ item, score: likeness(item.name, spoken) })).filter(c => c.score >= 0.7).sort((a, b) => b.score - a.score);
    return close.filter(c => close[0].score - c.score < 0.05).map(c => c.item);
}

export const quoted = (names: string[]) => names.map(n => `"${n}"`).join(', ');

const fits = (c: Category, type: Transaction['type'] | null) => !type || c.type === type || c.type === 'both';

/** Where a kind of spending goes when no category is made for it. */
const NEAR: Partial<Record<CategoryIconKey, CategoryIconKey[]>> = {
    groceries: ['food'], coffee: ['food'], drinks: ['food'], food: ['groceries'],
    fuel: ['car', 'bike', 'transit'], transit: ['car', 'travel'], car: ['transit', 'travel'], bike: ['car', 'transit'],
    stay: ['travel'], clothes: ['shopping'], furniture: ['home', 'shopping'], repairs: ['home'],
    subscriptions: ['entertainment', 'bills', 'utilities'], games: ['entertainment'], music: ['entertainment'],
    medicine: ['health'], fitness: ['health', 'personal-care'],
    internet: ['utilities', 'bills'], phone: ['utilities', 'bills'], utilities: ['bills'], bills: ['utilities'],
    books: ['education'], business: ['freelance'], savings: ['investments'],
};

function categoryByKind(ctx: Ctx, text: string, type: Transaction['type'] | null): Category | undefined {
    const key = guessCategoryIcon(text);
    if (!key || key === 'other') return undefined;
    for (const k of [key, ...(NEAR[key] ?? [])]) {
        const hit = ctx.categories.find(c => fits(c, type) && categoryIconKey(c) === k);
        if (hit) return hit;
    }
    return undefined;
}

export function findCategory(ctx: Ctx, spoken: string, type: Transaction['type'] | null = null): Category {
    const usable = ctx.categories.filter(c => fits(c, type));
    const hits = matchName(usable, spoken);
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) throw new AgentError(`"${spoken}" could be ${quoted(hits.map(c => c.name))}. Ask which one.`);
    const kind = categoryByKind(ctx, spoken, type);
    if (kind) return kind;
    throw new AgentError(`No ${type ? `${type} ` : ''}category is called "${spoken}". The categories are ${quoted(usable.map(c => c.name))}. Pick one, or make it with save_category if they want a new one.`);
}

/** The catch-all category, when there is one. */
const isOther = (c: Category) => categoryIconKey(c) === 'other';

/** A category the user didn't name: from past entries, then the kind of thing the
 * model took it for, then what the words mean. `sure` is false in the catch-all. */
export function guessCategory(ctx: Ctx, description: string, type: Transaction['type'], kind = ''): { category: Category; sure: boolean } | undefined {
    const usable = ctx.categories.filter(c => fits(c, type));
    const past = categoryForDescription(ctx.transactions, type, description);
    const said = ` ${norm(description)} `;
    const named = matchName(usable, kind);
    const known = usable.find(c => c.id === past)
        ?? usable.find(c => norm(c.name).length > 2 && said.includes(` ${norm(c.name)} `))
        ?? (named.length === 1 ? named[0] : undefined)
        ?? categoryByKind(ctx, kind, type)
        ?? categoryByKind(ctx, description, type);
    if (known) return { category: known, sure: true };
    const other = usable.find(isOther);
    return other && { category: other, sure: false };
}

/** Entries are named to the model by the start of their id, which it can repeat without slips. */
export const shortId = (id: string) => id.slice(0, 8);

export function findEntry(ctx: Ctx, id: string): Transaction {
    const key = id.trim().toLowerCase();
    const hits = key.length >= 8 ? ctx.transactions.filter(t => t.id.startsWith(key)) : [];
    if (hits.length !== 1) throw new AgentError(`No entry has the id "${id}". Ids come from search_entries; look it up first.`);
    return hits[0];
}

export function findGoal(ctx: Ctx, spoken: string): Goal {
    const hits = matchName(ctx.goals, spoken);
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) throw new AgentError(`"${spoken}" could be ${quoted(hits.map(g => g.name))}. Ask which one.`);
    throw new AgentError(ctx.goals.length ? `No goal is called "${spoken}". The goals are ${quoted(ctx.goals.map(g => g.name))}.` : 'There are no goals yet.');
}

// ─── Dates, as said ───────────────────────────────────────────────────────

export const ymd = (d: Date) => format(d, 'yyyy-MM-dd');
const nice = (day: string) => format(parseISO(day), 'd MMM yyyy');
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && isValid(parseISO(s));
const isMonth = (s: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/** "today", "yesterday", "monday" (the latest one, today included) or yyyy-MM-dd. */
export function readDay(ctx: Ctx, said: string): string {
    const s = said.trim().toLowerCase();
    if (isDay(s)) return s;
    if (s === 'today') return ctx.day;
    if (s === 'yesterday') return ymd(addDays(ctx.today, -1));
    if (s === 'tomorrow') return ymd(addDays(ctx.today, 1));
    const weekday = WEEKDAYS.indexOf(s);
    if (weekday >= 0) return ymd(addDays(ctx.today, -((ctx.today.getDay() - weekday + 7) % 7)));
    throw new AgentError(`"${said}" is not a date I can read. Use yyyy-MM-dd, today, yesterday or a weekday. Today is ${ctx.day}.`);
}

/** "today", "yesterday" or "Fri 11 Dec", for a reply. */
export function sayDay(ctx: Ctx, day: string): string {
    if (day === ctx.day) return 'today';
    if (day === ymd(addDays(ctx.today, -1))) return 'yesterday';
    return format(parseISO(day), day.slice(0, 4) === ctx.day.slice(0, 4) ? 'EEE d MMM' : 'd MMM yyyy');
}

const key = (said: string) => said.trim().toLowerCase().replace(/\s+/g, '_');

export function readMonth(ctx: Ctx, said: string | undefined): string {
    const s = key(said ?? 'this_month');
    if (s === 'this_month') return ctx.month;
    if (s === 'next_month') return shiftPeriod(ctx.month, 1);
    if (s === 'last_month') return shiftPeriod(ctx.month, -1);
    if (isMonth(s)) return s;
    throw new AgentError(`"${said}" is not a month I can read. Use this_month, next_month, last_month or yyyy-MM. This month is ${ctx.month}.`);
}

export interface Range {
    from: string;
    to: string;
    label: string;
    /** The budgeting month this is, when it is exactly one. */
    month?: string;
}

const monthRange = (ctx: Ctx, month: string): Range => ({ ...periodBounds(month, ctx.startDay), label: periodLabel(month, ctx.startDay), month });

export interface Span {
    period?: string;
    from?: string;
    to?: string;
}

export const BEGINNING = '1900-01-01';

export function readRange(ctx: Ctx, span: Span, fallback: string): Range {
    if (span.from || span.to) {
        const from = span.from ? readDay(ctx, span.from) : BEGINNING;
        const to = span.to ? readDay(ctx, span.to) : ctx.day;
        if (from > to) throw new AgentError(`The range starts (${from}) after it ends (${to}).`);
        return { from, to, label: span.from ? `${nice(from)} to ${nice(to)}` : `up to ${nice(to)}` };
    }
    const s = key(span.period ?? fallback);
    const days = s.match(/^last_(\d{1,4})_days$/);
    if (days) {
        const n = Math.max(1, Number(days[1]));
        return { from: ymd(addDays(ctx.today, 1 - n)), to: ctx.day, label: `the last ${n} days` };
    }
    const monday = startOfWeek(ctx.today, { weekStartsOn: 1 });
    const year = Number(ctx.day.slice(0, 4));
    switch (s) {
        case 'today': return { from: ctx.day, to: ctx.day, label: 'today' };
        case 'yesterday': {
            const d = ymd(addDays(ctx.today, -1));
            return { from: d, to: d, label: 'yesterday' };
        }
        case 'this_week': return { from: ymd(monday), to: ymd(addDays(monday, 6)), label: 'this week' };
        case 'last_week': return { from: ymd(addDays(monday, -7)), to: ymd(addDays(monday, -1)), label: 'last week' };
        case 'this_year': return { from: `${year}-01-01`, to: `${year}-12-31`, label: String(year) };
        case 'last_year': return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31`, label: String(year - 1) };
        case 'all': return { from: BEGINNING, to: '2999-12-31', label: 'all time' };
        case 'this_month':
        case 'last_month': return monthRange(ctx, readMonth(ctx, s));
    }
    if (isMonth(s)) return monthRange(ctx, s);
    throw new AgentError(`"${span.period}" is not a period I can read. Use today, yesterday, this_week, last_week, this_month, last_month, this_year, last_year, last_30_days (any number), all, yyyy-MM, or from and to.`);
}

export const inRange = (r: { from: string; to: string }) => (t: Transaction) => {
    const d = t.date.slice(0, 10);
    return d >= r.from && d <= r.to;
};
