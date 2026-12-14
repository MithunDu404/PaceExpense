import type { Category, Transaction } from '@/shared/types';
import { dayKey, dayNumber } from '@/shared/lib/days';
import { toMinor } from '@/shared/lib/money';
import { niceAmount } from '@/shared/lib/patterns';

type Kind = Transaction['type'];

export interface Repeat {
    description: string;
    categoryId: string;
    amount: number;
}

const key = (description: string) => description.trim().toLowerCase();
const fits = (c: Category, kind: Kind) => c.type === kind || c.type === 'both';

/** How much one past entry counts: halves every `halfLife` days, so habits that
 * changed (a new commute, a cancelled subscription) fade out of suggestions. */
function weigher(today: Date, halfLife: number): (t: Transaction) => number {
    const now = dayNumber(dayKey(today));
    return t => 0.5 ** (Math.max(0, now - dayNumber(t.date)) / halfLife);
}

/** Categories ranked by recent use for this kind (older uses count for less),
 * then the remaining ones in the user's order, so new users still get chips. */
export function topCategories(categories: Category[], transactions: Transaction[], kind: Kind, limit = 6, today = new Date()): Category[] {
    const uses = new Map<string, number>();
    const weight = weigher(today, 60);
    for (const t of transactions) if (t.type === kind) uses.set(t.categoryId, (uses.get(t.categoryId) ?? 0) + weight(t));
    return categories
        .filter(c => fits(c, kind))
        .map((c, order) => ({ c, order, n: uses.get(c.id) ?? 0 }))
        .sort((a, b) => b.n - a.n || a.order - b.order)
        .slice(0, limit)
        .map(x => x.c);
}

interface Group {
    latest: Transaction;
    n: number;
    score: number;
}

function groupByEntry(transactions: Transaction[], kind: Kind, today: Date): Group[] {
    const groups = new Map<string, Group>();
    const weight = weigher(today, 30);
    for (const t of transactions) {
        if (t.type !== kind || !t.description.trim()) continue;
        const k = `${key(t.description)}|${t.categoryId}`;
        const w = weight(t);
        const g = groups.get(k);
        if (!g) groups.set(k, { latest: t, n: 1, score: w });
        else {
            g.n += 1;
            g.score += w;
            if (t.date > g.latest.date) g.latest = t;
        }
    }
    return [...groups.values()];
}

const toRepeat = ({ latest }: Group): Repeat => ({ description: latest.description.trim(), categoryId: latest.categoryId, amount: latest.amount });

/** Entries logged at least twice with the same description and category,
 * the ones logged most lately first, carrying the most recent amount. */
export function repeats(transactions: Transaction[], kind: Kind, limit = 3, today = new Date()): Repeat[] {
    return groupByEntry(transactions, kind, today)
        .filter(g => g.n >= 2)
        .sort((a, b) => b.score - a.score || b.latest.date.localeCompare(a.latest.date))
        .slice(0, limit)
        .map(toRepeat);
}

/** Past entries whose description starts with (or has a word starting with)
 * what's being typed, best match first, then the most used lately. */
export function matchDescriptions(transactions: Transaction[], kind: Kind, text: string, limit = 4, today = new Date()): Repeat[] {
    const q = key(text);
    if (q.length < 2) return [];
    const rank = (description: string) => {
        const d = key(description);
        if (d.startsWith(q)) return 3;
        if (d.split(/[^a-z0-9]+/).some(w => w.startsWith(q))) return 2;
        return d.includes(q) ? 1 : 0;
    };
    return groupByEntry(transactions, kind, today)
        .map(g => ({ g, r: rank(g.latest.description) }))
        .filter(x => x.r > 0)
        .sort((a, b) => b.r - a.r || b.g.score - a.g.score)
        .slice(0, limit)
        .map(x => toRepeat(x.g));
}

/** Amounts this category usually takes: exact amounts paid at least twice
 * (a ₹40 chai, a ₹649 subscription), most frequent first; with none, the
 * middle of its recent entries. Looks back a year. */
export function usualAmounts(transactions: Transaction[], kind: Kind, categoryId: string, limit = 3, today = new Date()): number[] {
    const weight = weigher(today, 60);
    const now = dayNumber(dayKey(today));
    const recent = transactions.filter(t => t.type === kind && t.categoryId === categoryId && now - dayNumber(t.date) <= 365);
    if (recent.length === 0) return [];
    const counts = new Map<number, { amount: number; n: number; score: number }>();
    for (const t of recent) {
        const c = counts.get(toMinor(t.amount)) ?? { amount: t.amount, n: 0, score: 0 };
        c.n += 1;
        c.score += weight(t);
        counts.set(toMinor(t.amount), c);
    }
    const frequent = [...counts.values()].filter(c => c.n >= 2).sort((a, b) => b.score - a.score).map(c => c.amount);
    if (frequent.length > 0) return frequent.slice(0, limit);
    const sorted = recent.map(t => t.amount).sort((a, b) => a - b);
    return recent.length >= 3 ? [niceAmount(sorted[Math.floor(sorted.length / 2)])] : [];
}

export type EntryCheck =
    | { kind: 'duplicate'; description: string }
    | { kind: 'unusual'; low: number; high: number };

/** A second look before saving: the same amount already logged that day for
 * the same category or description, or an expense far above anything this
 * category has taken (a slipped extra zero). Null when nothing stands out. */
export function checkEntry(
    transactions: Transaction[],
    entry: { type: Kind; amount: number; categoryId: string; description: string; date: string },
): EntryCheck | null {
    const cents = toMinor(entry.amount);
    const day = entry.date.slice(0, 10);
    const desc = key(entry.description);
    const twin = transactions.find(t => t.type === entry.type && t.date.slice(0, 10) === day && toMinor(t.amount) === cents
        && (t.categoryId === entry.categoryId || (!!desc && key(t.description) === desc)));
    if (twin) return { kind: 'duplicate', description: twin.description };

    if (entry.type !== 'expense') return null;
    const history = transactions.filter(t => t.type === 'expense' && t.categoryId === entry.categoryId).map(t => t.amount).sort((a, b) => a - b);
    if (history.length < 6) return null;
    const median = history[Math.floor(history.length / 2)];
    const max = history[history.length - 1];
    if (entry.amount < 4 * median || entry.amount < 1.5 * max) return null;
    return { kind: 'unusual', low: history[Math.floor(history.length / 4)], high: history[Math.floor((history.length * 3) / 4)] };
}

/** Applies one keypad key to the amount string: digits, one decimal point with
 * at most two places, backspace, and a sane length cap. */
export function pressKey(amount: string, k: string): string {
    if (k === 'back') return amount.slice(0, -1);
    if (k === '.') return amount.includes('.') ? amount : (amount || '0') + '.';
    if (!/^\d$/.test(k)) return amount;
    const [whole, frac] = amount.split('.');
    if (frac !== undefined) return frac.length >= 2 ? amount : amount + k;
    if (whole.length >= 9) return amount;
    return whole === '0' ? k : amount + k;
}
