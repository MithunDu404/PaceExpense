import type { Category, Transaction } from '@/shared/types';
import { toMinor } from '@/shared/lib/money';

/** Descriptions a bank wrote rather than a person: UPI/NEFT/POS strings,
 * long reference numbers, or barely any letters. */
export function isVague(description: string): boolean {
    const d = description.trim();
    if (!d) return true;
    if (/^(upi|neft|imps|rtgs|pos|ach|nach|ecs|atm|bil|mb|inb|vps|vin)[\s/:-]/i.test(d)) return true;
    if (/\d{6,}/.test(d)) return true;
    if ((d.match(/[/|@#*]/g)?.length ?? 0) >= 3) return true;
    return (d.match(/[a-z]/gi)?.length ?? 0) < 3;
}

const key = (t: Transaction) => `${t.type}|${t.date.slice(0, 10)}|${toMinor(t.amount)}|${t.description.trim().toLowerCase()}|${t.categoryId}`;

/** Entries that are exact copies of each other (same day, amount, name and
 * category), oldest-kept first; the rest of each group are the extras. */
export function duplicateGroups(transactions: Transaction[]): Transaction[][] {
    const groups = new Map<string, Transaction[]>();
    for (const t of transactions) groups.set(key(t), [...(groups.get(key(t)) ?? []), t]);
    return [...groups.values()].filter(g => g.length > 1);
}

/** Entries worth a better name or category: vague bank text, a category
 * that no longer exists, or the catch-all "Other". Newest first, capped. */
export function tidyCandidates(transactions: Transaction[], categories: Category[], limit = 150): Transaction[] {
    const known = new Set(categories.map(c => c.id));
    const other = new Set(categories.filter(c => /^(other|misc|miscellaneous|uncategori[sz]ed)\b/i.test(c.name.trim())).map(c => c.id));
    return transactions.filter(t => isVague(t.description) || !known.has(t.categoryId) || other.has(t.categoryId)).slice(0, limit);
}
