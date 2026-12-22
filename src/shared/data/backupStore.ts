import Dexie, { type Table } from 'dexie';
import type { Backup } from '@/shared/lib/backup';

export type SnapshotReason = 'daily' | 'before-restore' | 'before-import' | 'before-clear' | 'before-reset' | 'before-tidy';

export interface Snapshot {
    id: number;
    /** Whose data it is. Missing on copies made before 22 December 2026. */
    userId?: string;
    createdAt: string;
    reason: SnapshotReason;
    fingerprint: string;
    counts: { transactions: number; categories: number; budgets: number; goals: number };
}

/** The backup JSON, kept as text so a snapshot restores exactly like a file,
 * and apart from the list so listing doesn't load every copy. */
interface SnapshotData {
    id: number;
    data: string;
}

interface HandleRow {
    key: string;
    handle: FileSystemFileHandle;
}

/** Separate from the main database so its schema never has to change for
 * this. Snapshots guard against mistakes (a wrong import, Clear all data);
 * they share the browser's storage, so they don't replace a backup file. */
class BackupDatabase extends Dexie {
    snapshots!: Table<Omit<Snapshot, 'id'> & { id?: number }, number>;
    snapshotData!: Table<SnapshotData, number>;
    handles!: Table<HandleRow, string>;

    constructor() {
        super('pace_backups');
        this.version(1).stores({ snapshots: '++id, createdAt', snapshotData: 'id', handles: 'key' });
    }
}

const db = new BackupDatabase();
const KEEP = 10;

/** `protect` is a snapshot about to be restored, which must not be the one that makes room. */
export async function addSnapshot(userId: string, backup: Backup, reason: SnapshotReason, fp: string, protect?: number): Promise<number> {
    return db.transaction('rw', db.snapshots, db.snapshotData, async () => {
        const id = await db.snapshots.add({
            userId,
            createdAt: new Date().toISOString(),
            reason,
            fingerprint: fp,
            counts: { transactions: backup.transactions.length, categories: backup.categories.length, budgets: backup.budgets.length, goals: backup.goals.length },
        });
        await db.snapshotData.put({ id, data: JSON.stringify(backup) });
        const old = (await listSnapshots(userId)).slice(KEEP).map(s => s.id).filter(old => old !== protect);
        await db.snapshots.bulkDelete(old);
        await db.snapshotData.bulkDelete(old);
        return id;
    });
}

/** Gives copies made before they had an owner to this user, where `isTheirs` recognises the data. */
export async function claimSnapshots(userId: string, isTheirs: (data: string) => boolean): Promise<void> {
    await db.transaction('rw', db.snapshots, db.snapshotData, async () => {
        for (const { id } of await db.snapshots.filter(s => !s.userId).toArray()) {
            const row = await db.snapshotData.get(id as number);
            if (row && isTheirs(row.data)) await db.snapshots.update(id as number, { userId });
        }
    });
}

export async function listSnapshots(userId: string): Promise<Snapshot[]> {
    const rows = await db.snapshots.orderBy('createdAt').reverse().filter(s => s.userId === userId).toArray();
    return rows.map(r => ({ ...r, id: r.id as number }));
}

export async function readSnapshot(id: number): Promise<string> {
    const row = await db.snapshotData.get(id);
    if (!row) throw new Error('That snapshot is gone.');
    return row.data;
}

export async function getBackupHandle(userId: string): Promise<FileSystemFileHandle | null> {
    return (await db.handles.get(userId))?.handle ?? null;
}

export async function setBackupHandle(userId: string, handle: FileSystemFileHandle | null): Promise<void> {
    if (handle) await db.handles.put({ key: userId, handle });
    else await db.handles.delete(userId);
}

/** The file chosen before files had an owner. Goes to `userId`, or to nobody: another person's
 * backup may be in it. Returns whether there was one. */
export async function settleSharedHandle(userId: string | null): Promise<boolean> {
    return db.transaction('rw', db.handles, async () => {
        const shared = await db.handles.get('auto');
        if (!shared) return false;
        if (userId) await db.handles.put({ key: userId, handle: shared.handle });
        await db.handles.delete('auto');
        return true;
    });
}
