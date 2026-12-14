import { differenceInCalendarDays, isValid, parseISO } from 'date-fns';
import type { AppSettings, Budget, Category, Goal, Transaction } from '@/shared/types';

export interface BackupData {
    transactions: Transaction[];
    categories: Category[];
    budgets: Budget[];
    goals: Goal[];
    settings: Partial<AppSettings>;
}

export interface Backup extends BackupData {
    app: 'pace';
    version: string;
    exportDate: string;
}

export const BACKUP_VERSION = '2';

export function buildBackup(data: BackupData, now = new Date()): Backup {
    return { app: 'pace', version: BACKUP_VERSION, exportDate: now.toISOString(), ...data };
}

export function backupFileName(now = new Date()): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `pace-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const isAmount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isDate = (v: unknown): v is string => typeof v === 'string' && isValid(parseISO(v));
const optional = (v: unknown, check: (v: unknown) => boolean) => v === undefined || v === null || check(v);
const isText = (v: unknown) => typeof v === 'string';

const isCategory = (c: unknown) => isObject(c) && isText(c.id) && isText(c.name) && isText(c.color)
    && (c.type === 'income' || c.type === 'expense' || c.type === 'both') && optional(c.icon, isText);
const isBudget = (b: unknown) => isObject(b) && isText(b.id) && optional(b.name, isText) && Array.isArray(b.categoryIds) && isAmount(b.amount)
    && (b.timelineType === 'custom' ? isDate(b.startDate) && isDate(b.endDate) : isText(b.month) && /^\d{4}-(0[1-9]|1[0-2])$/.test(b.month as string));
const isGoal = (g: unknown) => isObject(g) && isText(g.id) && isText(g.name) && isAmount(g.targetAmount) && isAmount(g.currentAmount)
    && isDate(g.deadline) && optional(g.categoryId, isText);

/** Accepts every backup this app has written (v1 had no `app` field and
 * sometimes no goals) and rejects anything that would break a restore. */
export function validateBackup(data: unknown): { ok: true; value: Backup } | { ok: false; reason: string } {
    if (!isObject(data)) return { ok: false, reason: 'not a Pace backup.' };
    if (!Array.isArray(data.transactions)) return { ok: false, reason: 'it has no transactions list.' };
    if (!Array.isArray(data.categories)) return { ok: false, reason: 'it has no categories list.' };
    if (!Array.isArray(data.budgets)) return { ok: false, reason: 'it has no budgets list.' };
    if (data.goals !== undefined && !Array.isArray(data.goals)) return { ok: false, reason: 'its goals are not a list.' };
    if (!isObject(data.settings)) return { ok: false, reason: 'it has no settings.' };

    const bad = (data.transactions as unknown[]).findIndex(t => !isObject(t)
        || typeof t.id !== 'string' || !isAmount(t.amount) || (t.type !== 'income' && t.type !== 'expense')
        || typeof t.categoryId !== 'string' || !isDate(t.date) || !optional(t.description, isText) || !optional(t.notes, isText)
        || !optional(t.tags, Array.isArray));
    if (bad !== -1) return { ok: false, reason: `transaction ${bad + 1} is damaged.` };
    if (!data.categories.every(isCategory)) return { ok: false, reason: 'a category is damaged.' };
    if (!data.budgets.every(isBudget)) return { ok: false, reason: 'a budget is damaged.' };
    if (!(data.goals ?? []).every(isGoal)) return { ok: false, reason: 'a goal is damaged.' };

    return {
        ok: true,
        value: {
            app: 'pace',
            version: typeof data.version === 'string' ? data.version : '1',
            exportDate: isDate(data.exportDate) ? data.exportDate : '',
            transactions: data.transactions as Transaction[],
            categories: data.categories as Category[],
            budgets: data.budgets as Budget[],
            goals: (data.goals ?? []) as Goal[],
            settings: data.settings as Partial<AppSettings>,
        },
    };
}

/** How many entries, budgets and goals a chosen file has that the app doesn't:
 * what would be lost by writing over it. 0 for a new file or another kind. */
export function onlyInFile(text: string, data: BackupData): number {
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        return 0; // Not JSON, so not a backup.
    }
    const file = validateBackup(parsed);
    if (!file.ok) return 0;
    const here = new Set([...data.transactions, ...data.budgets, ...data.goals].map(x => x.id));
    return [...file.value.transactions, ...file.value.budgets, ...file.value.goals].filter(x => !here.has(x.id)).length;
}

/** A cheap 53-bit hash (cyrb53) of the data, to tell whether anything
 * changed since the last backup without keeping a copy around. */
export function fingerprint(data: BackupData): string {
    const text = JSON.stringify([data.transactions, data.categories, data.budgets, data.goals, data.settings]);
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
        const ch = text.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export interface BackupRecord {
    at: string;
    fingerprint: string;
}

/** Whether to ask for a backup: something changed since the last one, and
 * either there's never been one and the data is worth keeping (5+ entries),
 * or the last one is a week old. */
export function backupDue(last: BackupRecord | null, current: string, entries: number, today: Date): boolean {
    if (last?.fingerprint === current) return false;
    if (!last) return entries >= 5;
    return differenceInCalendarDays(today, new Date(last.at)) >= 7;
}

export function countsOf(data: Pick<BackupData, 'transactions' | 'categories' | 'budgets' | 'goals'>) {
    return { transactions: data.transactions.length, categories: data.categories.length, budgets: data.budgets.length, goals: data.goals.length };
}
