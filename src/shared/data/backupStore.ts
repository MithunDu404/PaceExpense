import Dexie, { type Table } from 'dexie';
import type { Backup } from '@/shared/lib/backup';

export type SnapshotReason = 'daily' | 'before-restore' | 'before-import' | 'before-clear' | 'before-reset' | 'before-tidy';

export interface Snapshot {
    id: number;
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
export async function addSnapshot(backup: Backup, reason: SnapshotReason, fp: string, protect?: number): Promise<number> {
    return db.transaction('rw', db.snapshots, db.snapshotData, async () => {
        const id = await db.snapshots.add({
            createdAt: new Date().toISOString(),
            reason,
            fingerprint: fp,
            counts: { transactions: backup.transactions.length, categories: backup.categories.length, budgets: backup.budgets.length, goals: backup.goals.length },
        });
        await db.snapshotData.put({ id, data: JSON.stringify(backup) });
        const old = (await db.snapshots.orderBy('createdAt').reverse().primaryKeys()).slice(KEEP).filter(old => old !== protect);
        await db.snapshots.bulkDelete(old);
        await db.snapshotData.bulkDelete(old);
        return id;
    });
}

export async function listSnapshots(): Promise<Snapshot[]> {
    const rows = await db.snapshots.orderBy('createdAt').reverse().toArray();
    return rows.map(r => ({ ...r, id: r.id as number }));
}

export async function readSnapshot(id: number): Promise<string> {
    const row = await db.snapshotData.get(id);
    if (!row) throw new Error('That snapshot is gone.');
    return row.data;
}

export async function getBackupHandle(): Promise<FileSystemFileHandle | null> {
    return (await db.handles.get('auto'))?.handle ?? null;
}

export async function setBackupHandle(handle: FileSystemFileHandle | null): Promise<void> {
    if (handle) await db.handles.put({ key: 'auto', handle });
    else await db.handles.delete('auto');
}
