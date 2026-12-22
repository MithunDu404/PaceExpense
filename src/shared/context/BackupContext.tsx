/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { format, parseISO } from 'date-fns';
import { useApp } from '@/shared/context/AppContext';
import { useAuth } from '@/shared/context/AuthContext';
import { useToday } from '@/shared/hooks/useToday';
import { restoreUserData } from '@/shared/data/db';
import { DEFAULT_CATEGORIES } from '@/shared/data/types';
import { FEATURES } from '@/shared/lib/mode';
import type { Snapshot, SnapshotReason } from '@/shared/data/backupStore';
import {
    backupDue, backupFileName, buildBackup, fingerprint, mergeBackup, onlyInFile, validateBackup,
    type Backup, type BackupData, type BackupRecord,
} from '@/shared/lib/backup';

const store = () => import('@/shared/data/backupStore');

/** Per account online, where several people may share a browser. */
const lastKey = (userId: string) => (FEATURES.cloudSync ? `pace-last-backup:${userId}` : 'pace-last-backup');
const AUTO_NAME = 'pace-backup.json';

// The File System Access API isn't in TypeScript's DOM types yet.
type Permission = 'granted' | 'denied' | 'prompt';
interface PermissionedHandle extends FileSystemFileHandle {
    queryPermission(options: { mode: 'readwrite' }): Promise<Permission>;
    requestPermission(options: { mode: 'readwrite' }): Promise<Permission>;
}
type SavePicker = (options: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle>;
const savePicker = (): SavePicker | undefined => (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;

export type AutoFileState = { name: string; state: 'on' | 'needs-permission' } | null;
export type RestoreMode = 'replace' | 'merge';

interface BackupContextType {
    last: BackupRecord | null;
    /** Something changed and the last backup is old (or missing). */
    due: boolean;
    autoFile: AutoFileState;
    /** This browser can keep a backup file up to date by itself (desktop Chromium). */
    canAutoFile: boolean;
    /** Null when the browser can't tell. */
    persisted: boolean | null;
    usage: number | null;
    snapshots: Snapshot[];
    busy: boolean;
    backUpNow: () => Promise<void>;
    startAutoFile: () => Promise<void>;
    reconnectAutoFile: () => Promise<void>;
    stopAutoFile: () => Promise<void>;
    askPersist: () => Promise<void>;
    snapshot: (reason: SnapshotReason) => Promise<number | null>;
    restore: (backup: Backup, mode: RestoreMode, source?: 'file' | 'copy') => Promise<boolean>;
    restoreSnapshot: (id: number) => Promise<boolean>;
}

const BackupContext = createContext<BackupContextType | null>(null);

function readLast(userId: string): BackupRecord | null {
    const raw = localStorage.getItem(lastKey(userId));
    if (!raw) return null;
    let r: Partial<BackupRecord>;
    try {
        r = JSON.parse(raw) as Partial<BackupRecord>;
    } catch (err) {
        // A damaged record only means the next backup reminder comes early.
        console.warn('Dropping an unreadable last-backup record', err);
        localStorage.removeItem(lastKey(userId));
        return null;
    }
    return typeof r.at === 'string' && typeof r.fingerprint === 'string' ? { at: r.at, fingerprint: r.fingerprint } : null;
}

const isAbort = (err: unknown) => err instanceof DOMException && err.name === 'AbortError';
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

async function writeFile(handle: FileSystemFileHandle, text: string) {
    const writable = await handle.createWritable();
    await writable.write(text);
    await writable.close();
}

function download(text: string, name: string) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const sameCategories = (categories: BackupData['categories']) => categories.length === DEFAULT_CATEGORIES.length
    && DEFAULT_CATEGORIES.every(d => categories.some(c => c.name === d.name && c.icon === d.icon && c.color === d.color && c.type === d.type));

/** Keeps the user's data safe while it lives only in this browser: remembers
 * the last backup, keeps a chosen backup file current on its own, takes a
 * daily snapshot on the device, asks the browser not to evict storage, and
 * restores (replacing, with Undo) or merges a backup. */
export function BackupProvider({ children }: { children: ReactNode }) {
    const { transactions, categories, budgets, goals, settings, isLoading, loadError, reloadError, isCurrent, refreshData, addToast } = useApp();
    const userId = useAuth().user?.id ?? '';
    const today = useToday();

    const [last, setLast] = useState<BackupRecord | null>(() => readLast(userId));
    const [handle, setHandle] = useState<PermissionedHandle | null>(null);
    const [permission, setPermission] = useState<Permission | null>(null);
    const [persisted, setPersisted] = useState<boolean | null>(null);
    const [usage, setUsage] = useState<number | null>(null);
    const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
    const [busy, setBusy] = useState(false);

    const data = useMemo<BackupData>(() => ({ transactions, categories, budgets, goals, settings }), [transactions, categories, budgets, goals, settings]);
    // A read that failed or is still on its way leaves old or empty lists, which must never be backed up.
    const ready = isCurrent && !isLoading && !loadError && !reloadError && !!userId;
    const entries = transactions.length + budgets.length + goals.length;
    // Reading every entry takes a moment, so it waits until a change is on screen.
    const settled = useDeferredValue(useMemo(() => ({ data, ready, entries }), [data, ready, entries]));
    const fp = useMemo(() => fingerprint(settled.data), [settled.data]);

    const markBackedUp = useCallback((at: Date, print: string) => {
        const record = { at: at.toISOString(), fingerprint: print };
        localStorage.setItem(lastKey(userId), JSON.stringify(record));
        setLast(record);
    }, [userId]);

    const refreshStorage = useCallback(async () => {
        if (!navigator.storage?.estimate) return;
        const [estimate, isPersisted] = await Promise.all([navigator.storage.estimate(), navigator.storage.persisted?.() ?? Promise.resolve(null)]);
        setUsage(estimate.usage ?? null);
        setPersisted(isPersisted);
    }, []);

    const refreshSnapshots = useCallback(async () => setSnapshots(await (await store()).listSnapshots(userId)), [userId]);

    const snapshot = useCallback(async (reason: SnapshotReason, protect?: number) => {
        if (!ready) throw new Error("Your data isn't up to date yet. Try again in a moment.");
        if (entries === 0 && sameCategories(data.categories)) return null;
        const id = await (await store()).addSnapshot(userId, buildBackup(data), reason, fingerprint(data), protect);
        await refreshSnapshots();
        return id;
    }, [userId, data, ready, entries, refreshSnapshots]);

    // Once loaded: find the remembered backup file, read storage state, ask
    // the browser to keep storage (Chrome decides silently; Firefox asks), and
    // take today's snapshot if the data moved since the last one.
    const started = useRef(false);
    useEffect(() => {
        if (!settled.ready || started.current) return;
        started.current = true;
        const { data } = settled;
        void (async () => {
            const { addSnapshot, claimSnapshots, getBackupHandle, listSnapshots, settleSharedHandle } = await store();
            const ids = new Set([...data.transactions, ...data.categories].map(x => x.id));
            await claimSnapshots(userId, text => {
                if (!FEATURES.cloudSync) return true;
                const copy = JSON.parse(text) as Backup;
                return [...copy.transactions, ...copy.categories].some(x => ids.has(x.id));
            });
            const unowned = await settleSharedHandle(FEATURES.cloudSync ? null : userId);
            if (unowned && FEATURES.cloudSync) addToast('Automatic backup now belongs to one account. Choose your file again in Settings.', 'info');
            const saved = (await getBackupHandle(userId)) as PermissionedHandle | null;
            if (saved) {
                setHandle(saved);
                setPermission(await saved.queryPermission({ mode: 'readwrite' }));
            }
            if (!FEATURES.cloudSync && data.transactions.length > 0 && navigator.storage?.persist && !(await navigator.storage.persisted())) {
                await navigator.storage.persist();
            }
            await refreshStorage();
            const list = await listSnapshots(userId);
            const newest = list[0];
            const stale = !newest || Date.now() - parseISO(newest.createdAt).getTime() > 20 * 60 * 60 * 1000;
            if (stale && newest?.fingerprint !== fp && data.transactions.length > 0) {
                await addSnapshot(userId, buildBackup(data), 'daily', fp);
                setSnapshots(await listSnapshots(userId));
            } else {
                setSnapshots(list);
            }
        })().catch(err => addToast(`Couldn't check your backups: ${message(err)}`, 'error'));
    }, [userId, settled, fp, refreshStorage, addToast]);

    // Keep the backup file current: write a couple of seconds after the data
    // settles, so a burst of edits writes once. An empty app never replaces it.
    const failed = useRef(false);
    useEffect(() => {
        if (!settled.ready || !handle || permission !== 'granted' || last?.fingerprint === fp || settled.entries === 0) return;
        const timer = setTimeout(() => {
            const at = new Date();
            writeFile(handle, JSON.stringify(buildBackup(settled.data, at), null, 2))
                .then(() => {
                    failed.current = false;
                    markBackedUp(at, fp);
                })
                .catch(async err => {
                    setPermission(await handle.queryPermission({ mode: 'readwrite' }));
                    if (failed.current) return;
                    failed.current = true;
                    addToast(`Couldn't update ${handle.name}: ${message(err)}`, 'error');
                });
        }, 2000);
        return () => clearTimeout(timer);
    }, [settled, handle, permission, last, fp, markBackedUp, addToast]);

    const backUpNow = useCallback(async () => {
        const at = new Date();
        const fp = fingerprint(data);
        const text = JSON.stringify(buildBackup(data, at), null, 2);
        const name = backupFileName(at);
        setBusy(true);
        try {
            if (handle && permission === 'granted') {
                if (entries === 0) {
                    addToast(`There's nothing here to back up, so ${handle.name} was left as it is.`, 'info');
                    return;
                }
                await writeFile(handle, text);
                markBackedUp(at, fp);
                addToast(`Saved to ${handle.name}.`);
                return;
            }
            const file = new File([text], name, { type: 'application/json' });
            const touch = window.matchMedia('(pointer: coarse)').matches;
            if (touch && navigator.canShare?.({ files: [file] })) {
                try {
                    await navigator.share({ files: [file], title: 'Pace backup' });
                    markBackedUp(at, fp);
                    addToast('Backup shared. Keep it somewhere other than this phone, like Drive.');
                    return;
                } catch (err) {
                    if (isAbort(err)) return;
                    addToast(`Sharing didn't work (${message(err)}), so it was downloaded instead.`, 'info');
                }
            }
            download(text, name);
            markBackedUp(at, fp);
            addToast(`Downloaded ${name}.`);
        } catch (err) {
            addToast(`Backup failed: ${message(err)}`, 'error');
        } finally {
            setBusy(false);
        }
    }, [data, entries, handle, permission, markBackedUp, addToast]);

    const startAutoFile = useCallback(async () => {
        const pick = savePicker();
        if (!pick) return;
        if (entries === 0) {
            addToast('There is nothing here to back up yet. If you already have a backup, use "Restore from a file" first.', 'info');
            return;
        }
        let picked: PermissionedHandle;
        try {
            picked = (await pick({ suggestedName: AUTO_NAME, types: [{ description: 'Pace backup', accept: { 'application/json': ['.json'] } }] })) as PermissionedHandle;
        } catch (err) {
            if (!isAbort(err)) addToast(`Couldn't choose a file: ${message(err)}`, 'error');
            return;
        }
        const start = async () => {
            const at = new Date();
            try {
                await writeFile(picked, JSON.stringify(buildBackup(data, at), null, 2));
                await (await store()).setBackupHandle(userId, picked);
            } catch (err) {
                addToast(`Couldn't write ${picked.name}: ${message(err)}`, 'error');
                return;
            }
            setHandle(picked);
            setPermission('granted');
            markBackedUp(at, fingerprint(data));
            addToast(`Backing up to ${picked.name} after every change.`);
        };
        let extra: number;
        try {
            extra = onlyInFile(await (await picked.getFile()).text(), data);
        } catch (err) {
            addToast(`Couldn't read ${picked.name}: ${message(err)}`, 'error');
            return;
        }
        if (extra > 0) {
            addToast(
                `${picked.name} holds ${extra} ${extra === 1 ? 'entry that is' : 'entries that are'} not here, so it was left alone. Restore it first, or pick a new file.`,
                'info',
                { label: 'Replace it', run: () => void start() },
            );
            return;
        }
        await start();
    }, [userId, data, entries, markBackedUp, addToast]);

    const reconnectAutoFile = useCallback(async () => {
        if (!handle) return;
        const result = await handle.requestPermission({ mode: 'readwrite' });
        setPermission(result);
        if (result !== 'granted') addToast(`Pace can't write ${handle.name} until you allow it.`, 'info');
    }, [handle, addToast]);

    const stopAutoFile = useCallback(async () => {
        await (await store()).setBackupHandle(userId, null);
        setHandle(null);
        setPermission(null);
        addToast('Automatic backup stopped. The file stays where it is.', 'info');
    }, [userId, addToast]);

    const askPersist = useCallback(async () => {
        if (!navigator.storage?.persist) return;
        const granted = await navigator.storage.persist();
        await refreshStorage();
        addToast(
            granted ? 'The browser will keep your data.' : 'The browser said no for now. Installing Pace as an app usually changes that.',
            granted ? 'success' : 'info',
        );
    }, [refreshStorage, addToast]);

    const restoreSnapshotRef = useRef<(id: number) => Promise<boolean>>(async () => false);

    const restore = useCallback(async (backup: Backup, mode: RestoreMode, source: 'file' | 'copy' = 'file', snapshotId?: number) => {
        if (!userId) return false;
        setBusy(true);
        let before: number | null = null;
        try {
            before = await snapshot(mode === 'replace' ? 'before-restore' : 'before-import', snapshotId);
            const undo = before === null ? undefined : { label: 'Undo', run: () => void restoreSnapshotRef.current(before as number) };
            const what = (b: Pick<BackupData, 'transactions' | 'budgets' | 'goals'>) =>
                `${count(b.transactions.length, 'entry', 'entries')}, ${count(b.budgets.length, 'budget')}, ${count(b.goals.length, 'goal')}`;
            if (mode === 'replace') {
                await restoreUserData(userId, { ...backup, settings: { ...settings, ...backup.settings } });
                await refreshData();
                const from = backup.exportDate ? ` from ${format(parseISO(backup.exportDate), 'd MMM yyyy')}` : '';
                addToast(`Restored the ${source === 'copy' ? 'copy' : 'backup'}${from}: ${what(backup)}.`, 'success', undo);
            } else {
                const merged = mergeBackup(backup, { ...data, settings }, new Date());
                await restoreUserData(userId, merged.data);
                await refreshData();
                const nothing = merged.added.transactions.length + merged.added.budgets.length + merged.added.goals.length === 0;
                if (nothing) addToast('Everything in that file was already here.', 'info');
                else addToast(`Added ${what(merged.added)}.`, 'success', undo);
            }
            return true;
        } catch (err) {
            await refreshData();
            addToast(`${mode === 'replace' ? 'Restore' : 'Import'} failed, nothing changed: ${message(err)}`, 'error');
            return false;
        } finally {
            setBusy(false);
        }
    }, [userId, settings, data, snapshot, refreshData, addToast]);

    const restoreSnapshot = useCallback(async (id: number) => {
        let result: ReturnType<typeof validateBackup>;
        try {
            result = validateBackup(JSON.parse(await (await store()).readSnapshot(id)));
        } catch (err) {
            addToast(`Couldn't read that copy, nothing changed: ${message(err)}`, 'error');
            return false;
        }
        if (!result.ok) {
            addToast(`That snapshot can't be read: ${result.reason}`, 'error');
            return false;
        }
        return restore(result.value, 'replace', 'copy', id);
    }, [restore, addToast]);

    useEffect(() => {
        restoreSnapshotRef.current = restoreSnapshot;
    }, [restoreSnapshot]);

    const autoFile = useMemo<AutoFileState>(() => handle && { name: handle.name, state: permission === 'granted' ? 'on' : 'needs-permission' }, [handle, permission]);
    const due = settled.ready && autoFile?.state !== 'on' && backupDue(last, fp, settled.entries, today);

    const value = useMemo(() => ({
        last, due, autoFile, canAutoFile: !!savePicker(), persisted, usage, snapshots, busy,
        backUpNow, startAutoFile, reconnectAutoFile, stopAutoFile, askPersist, snapshot, restore, restoreSnapshot,
    }), [
        last, due, autoFile, persisted, usage, snapshots, busy,
        backUpNow, startAutoFile, reconnectAutoFile, stopAutoFile, askPersist, snapshot, restore, restoreSnapshot,
    ]);

    return <BackupContext.Provider value={value}>{children}</BackupContext.Provider>;
}

export function useBackup(): BackupContextType {
    const ctx = useContext(BackupContext);
    if (!ctx) throw new Error('useBackup must be used inside BackupProvider');
    return ctx;
}
