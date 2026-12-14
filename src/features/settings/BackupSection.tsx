import { useState } from 'react';
import { differenceInCalendarDays, format, isToday, isYesterday, parseISO } from 'date-fns';
import { FileClock, FolderSync, Share2, Upload, Download } from 'lucide-react';
import { useApp } from '@/shared/context/AppContext';
import { useBackup, type RestoreMode } from '@/shared/context/BackupContext';
import { useToday } from '@/shared/hooks/useToday';
import { validateBackup, type Backup } from '@/shared/lib/backup';
import { FEATURES } from '@/shared/lib/mode';
import type { Snapshot, SnapshotReason } from '@/shared/data/backupStore';
import { Button } from '@/shared/ui/Button';
import { Segmented } from '@/shared/ui/Segmented';
import { Sheet } from '@/shared/ui/Sheet';

const REASONS: Record<SnapshotReason, string> = {
    daily: 'Daily',
    'before-restore': 'Before a restore',
    'before-import': 'Before an import',
    'before-clear': 'Before clearing',
    'before-reset': 'Before a reset',
    'before-tidy': 'Before a tidy-up',
};

function when(iso: string, today: Date): string {
    const d = parseISO(iso);
    if (isToday(d)) return `Today, ${format(d, 'HH:mm')}`;
    if (isYesterday(d)) return `Yesterday, ${format(d, 'HH:mm')}`;
    const days = differenceInCalendarDays(today, d);
    return days < 7 ? `${days} days ago` : format(d, 'd MMM yyyy');
}

function bytes(n: number): string {
    if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
    return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function Readout({ label, children, attention, note }: { label: string; children: React.ReactNode; attention?: boolean; note?: string }) {
    return (
        <div className="min-w-0 py-3 pl-3 border-l border-line first:border-l-0 first:pl-0">
            <span className="unit-label block text-ink-faint mb-1">{label}</span>
            <span className="flex items-baseline gap-2 text-body text-ink">
                {attention && <span className="h-1.5 w-1.5 shrink-0 rounded-[1px] bg-accent translate-y-[-2px]" aria-hidden="true" />}
                {children}
            </span>
            {note && <span className="block mt-0.5 text-label text-ink-faint num">{note}</span>}
        </div>
    );
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Backups for data that lives only in this browser: a file now (shared to
 * Drive on a phone), a file kept current on its own (desktop), restore or
 * merge from a file, and the snapshots kept on this device. */
export function BackupSection() {
    const { transactions, budgets, goals, addToast } = useApp();
    const backup = useBackup();
    const today = useToday();
    const [pending, setPending] = useState<Backup | null>(null);
    const [mode, setMode] = useState<RestoreMode>('replace');
    const [snapshotToRestore, setSnapshotToRestore] = useState<Snapshot | null>(null);

    const share = window.matchMedia('(pointer: coarse)').matches && typeof navigator.canShare === 'function';

    const pickFile = () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,application/json';
        input.onchange = async () => {
            const file = input.files?.[0];
            if (!file) return;
            let parsed: unknown;
            try {
                parsed = JSON.parse(await file.text());
            } catch {
                addToast(`${file.name} isn't a backup file (it isn't JSON).`, 'error');
                return;
            }
            const result = validateBackup(parsed);
            if (!result.ok) {
                addToast(`${file.name} can't be restored: ${result.reason}`, 'error');
                return;
            }
            setMode('replace');
            setPending(result.value);
        };
        input.click();
    };

    const confirmRestore = async () => {
        if (!pending) return;
        if (await backup.restore(pending, mode)) setPending(null);
    };

    const confirmSnapshot = async () => {
        if (!snapshotToRestore) return;
        if (await backup.restoreSnapshot(snapshotToRestore.id)) setSnapshotToRestore(null);
    };

    const { last, autoFile, persisted, usage } = backup;

    return (
        <>
            <div className="grid grid-cols-2 border-y border-line">
                <Readout label="Last backup" attention={backup.due}>
                    {last ? when(last.at, today) : 'Never'}
                </Readout>
                {FEATURES.cloudSync ? (
                    <Readout label="In your account"><span className="num">{count(transactions.length, 'entry', 'entries')}</span></Readout>
                ) : (
                    <Readout label="Storage" attention={persisted === false} note={usage === null ? undefined : `${bytes(usage)} used`}>
                        {persisted === null ? 'Unknown' : persisted ? 'Kept' : 'May be cleared'}
                    </Readout>
                )}
            </div>

            {!FEATURES.cloudSync && persisted === false && (
                <p className="mt-3 text-label text-ink-faint">
                    The browser may clear Pace's data when space runs low.{' '}
                    <button type="button" onClick={() => void backup.askPersist()} className="text-ink underline underline-offset-4 decoration-line-strong hover:decoration-ink">
                        Ask it to keep it
                    </button>
                    {' '}(installing Pace as an app also does this).
                </p>
            )}

            <div className="flex flex-wrap gap-2 mt-4">
                <Button variant="primary" onClick={() => void backup.backUpNow()} loading={backup.busy}>
                    {autoFile?.state === 'on' ? <FolderSync className="w-4 h-4" strokeWidth={1.75} /> : share ? <Share2 className="w-4 h-4" strokeWidth={1.75} /> : <Download className="w-4 h-4" strokeWidth={1.75} />}
                    Back up now
                </Button>
                <Button variant="secondary" onClick={pickFile}>
                    <Upload className="w-4 h-4" strokeWidth={1.75} /> Restore from a file
                </Button>
            </div>
            <p className="mt-2 text-label text-ink-faint">
                {autoFile?.state === 'on'
                    ? `Writes ${autoFile.name} now.`
                    : share
                        ? 'Opens the share sheet: save it to Drive, Files, or send it to yourself.'
                        : 'Downloads one file with everything in it.'}
            </p>

            {backup.canAutoFile && (
                <div className="mt-5 pt-4 border-t border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                        <p className="text-body text-ink font-medium">Automatic backup file</p>
                        <p className="text-label text-ink-faint mt-0.5">
                            {autoFile?.state === 'on'
                                ? <>Rewrites <span className="text-ink-dim">{autoFile.name}</span> a moment after every change.</>
                                : autoFile
                                    ? <>Paused: the browser needs your OK to keep writing <span className="text-ink-dim">{autoFile.name}</span>.</>
                                    : 'Name a new file once, ideally inside a Google Drive or OneDrive folder, and Pace keeps it current. To load an existing backup, use Restore from a file instead.'}
                        </p>
                    </div>
                    <div className="flex gap-2 shrink-0">
                        {autoFile?.state === 'needs-permission' && (
                            <Button variant="primary" onClick={() => void backup.reconnectAutoFile()}>Allow</Button>
                        )}
                        {autoFile ? (
                            <Button variant="secondary" onClick={() => void backup.stopAutoFile()}>Stop</Button>
                        ) : (
                            <Button variant="secondary" onClick={() => void backup.startAutoFile()}>
                                <FolderSync className="w-4 h-4" strokeWidth={1.75} /> Choose a file
                            </Button>
                        )}
                    </div>
                </div>
            )}

            <div className="mt-5 pt-4 border-t border-line">
                <p className="text-body text-ink font-medium">On this device</p>
                <p className="text-label text-ink-faint mt-0.5">
                    A copy a day, and one before every restore, import or clear: the last 10, to undo mistakes. Clearing the browser removes them too.
                </p>
                {backup.snapshots.length === 0 ? (
                    <p className="mt-3 text-label text-ink-faint">None yet. The first one is taken once there are entries.</p>
                ) : (
                    <ul className="mt-2 divide-y divide-line" aria-label="Snapshots on this device">
                        {backup.snapshots.map(s => (
                            <li key={s.id} className="flex items-center justify-between gap-3 py-2">
                                <span className="flex items-center gap-2.5 min-w-0">
                                    <FileClock className="w-4 h-4 shrink-0 text-ink-faint" strokeWidth={1.5} aria-hidden="true" />
                                    <span className="min-w-0">
                                        <span className="block text-body text-ink truncate">{when(s.createdAt, today)}</span>
                                        <span className="block text-label text-ink-faint truncate">
                                            {REASONS[s.reason]} · {count(s.counts.transactions, 'entry', 'entries')}
                                        </span>
                                    </span>
                                </span>
                                <Button variant="ghost" size="sm" onClick={() => setSnapshotToRestore(s)} aria-label={`Restore the copy from ${when(s.createdAt, today)}`}>
                                    Restore
                                </Button>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <Sheet isOpen={!!pending} onClose={() => setPending(null)} title="Restore this backup?">
                {pending && (
                    <div className="p-5 space-y-4">
                        <div className="grid grid-cols-2 border-y border-line">
                            <Readout label="In the file">
                                <span className="num">{pending.transactions.length}</span>&nbsp;entries
                            </Readout>
                            <Readout label="Here now">
                                <span className="num">{transactions.length}</span>&nbsp;entries
                            </Readout>
                        </div>
                        <p className="text-label text-ink-faint">
                            {pending.exportDate ? `Saved ${format(parseISO(pending.exportDate), 'd MMM yyyy, HH:mm')}. ` : ''}
                            {count(pending.budgets.length, 'budget')}, {count(pending.goals.length, 'goal')}, {count(pending.categories.length, 'category', 'categories')}.
                        </p>
                        <Segmented
                            aria-label="How to restore"
                            value={mode}
                            onChange={setMode}
                            options={[{ value: 'replace', label: 'Replace what’s here' }, { value: 'merge', label: 'Add to it' }]}
                        />
                        <p className="text-body text-ink-dim">
                            {mode === 'replace'
                                ? 'Everything here becomes exactly what the file holds, settings included. Use this to get your data back.'
                                : 'The file’s entries, budgets and goals are added next to yours; categories with the same name are shared, and your settings stay. Anything already here is skipped.'}
                        </p>
                        <p className="text-label text-ink-faint">A copy of what’s here now is kept first, so you can undo it.</p>
                        <Button variant="primary" className="w-full" onClick={() => void confirmRestore()} loading={backup.busy}>
                            {mode === 'replace' ? 'Replace with this backup' : `Add ${count(pending.transactions.length, 'entry', 'entries')}`}
                        </Button>
                    </div>
                )}
            </Sheet>

            <Sheet isOpen={!!snapshotToRestore} onClose={() => setSnapshotToRestore(null)} title="Go back to this copy?">
                {snapshotToRestore && (
                    <div className="p-5 space-y-4">
                        <p className="text-body text-ink-dim">
                            Everything here is replaced with the copy from{' '}
                            <span className="text-ink">{format(parseISO(snapshotToRestore.createdAt), 'd MMM, HH:mm')}</span>:{' '}
                            {count(snapshotToRestore.counts.transactions, 'entry', 'entries')}, {count(snapshotToRestore.counts.budgets, 'budget')}, {count(snapshotToRestore.counts.goals, 'goal')}.
                            {' '}Now: {count(transactions.length, 'entry', 'entries')}, {count(budgets.length, 'budget')}, {count(goals.length, 'goal')}.
                        </p>
                        <p className="text-label text-ink-faint">What’s here now is kept as a copy first, so this can be undone.</p>
                        <Button variant="primary" className="w-full" onClick={() => void confirmSnapshot()} loading={backup.busy}>
                            Restore this copy
                        </Button>
                    </div>
                )}
            </Sheet>
        </>
    );
}
