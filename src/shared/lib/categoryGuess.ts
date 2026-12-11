import type { Transaction } from '@/shared/types';

type Kind = Transaction['type'];

const key = (description: string) => description.trim().toLowerCase();

/** The category last used with this exact description (case-insensitive), if any. */
export function categoryForDescription(transactions: Transaction[], kind: Kind, description: string): string | undefined {
    const k = key(description);
    if (!k) return undefined;
    let best: Transaction | undefined;
    for (const t of transactions) {
        if (t.type === kind && key(t.description) === k && (!best || t.date > best.date)) best = t;
    }
    return best?.categoryId ?? categoryForWords(transactions, kind, k);
}

/** No exact match: let the description's words vote. A word counts only if
 * nearly all its past uses went to one category ("uber" → Transport), so
 * "uber to the office" still lands right but "pay" or "the" never decide. */
function categoryForWords(transactions: Transaction[], kind: Kind, text: string): string | undefined {
    const words = new Set(text.split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !/^\d+$/.test(w)));
    if (words.size === 0) return undefined;
    const byWord = new Map<string, Map<string, number>>();
    for (const t of transactions) {
        if (t.type !== kind) continue;
        for (const w of new Set(key(t.description).split(/[^a-z0-9]+/))) {
            if (!words.has(w)) continue;
            const m = byWord.get(w) ?? new Map<string, number>();
            m.set(t.categoryId, (m.get(t.categoryId) ?? 0) + 1);
            byWord.set(w, m);
        }
    }
    const votes = new Map<string, number>();
    for (const m of byWord.values()) {
        const total = [...m.values()].reduce((a, b) => a + b, 0);
        const [top, n] = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
        if (total >= 2 && n / total >= 0.8) votes.set(top, (votes.get(top) ?? 0) + n);
    }
    return [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}
