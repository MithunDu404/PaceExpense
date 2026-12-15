import { useMemo, useRef, useState } from 'react';
import { format, parseISO } from 'date-fns';
import type { Transaction } from '@/shared/types';
import { useApp } from '@/shared/context/AppContext';
import { useAuth } from '@/shared/context/AuthContext';
import { useBackup } from '@/shared/context/BackupContext';
import { useAiReady } from '@/shared/ai/aiConfig';
import { suggestNames } from '@/shared/ai/names';
import { deleteTransactions, saveTransactions } from '@/shared/data/db';
import { duplicateGroups, mergeCopies, tidyCandidates } from '@/features/transactions/tidy';
import { vagueByDecision } from '@/features/transactions/vagueCheck';
import { Sheet } from '@/shared/ui/Sheet';
import { Button } from '@/shared/ui/Button';
import { Money } from '@/shared/ui/Money';

const NONE: Transaction[] = [];

interface Fix {
    id: string;
    name: string;
    categoryId: string;
    on: boolean;
}

/** Tidy up: delete exact duplicates (found by code, ticked by the person,
 * since two equal bus fares on one day can both be real) and give vague bank
 * entries proper names and categories (suggested by the model). One Undo
 * reverses it all. */
export function TidySheet({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
    const { transactions, categories, refreshData, addToast, isIncomeLocked } = useApp();
    const { user } = useAuth();
    const { snapshot, restoreSnapshot } = useBackup();
    const ai = useAiReady();
    const names = useMemo(() => new Map(categories.map(c => [c.id, c.name])), [categories]);

    const visible = useMemo(() => (!isOpen ? NONE : isIncomeLocked ? transactions.filter(t => t.type !== 'income') : transactions), [isOpen, transactions, isIncomeLocked]);
    const byId = useMemo(() => new Map(visible.map(t => [t.id, t])), [visible]);
    const groups = useMemo(() => duplicateGroups(visible), [visible]);
    const found = useMemo(() => tidyCandidates(visible, categories), [visible, categories]);
    /** Entries Gemini Decision called vague, beside the pattern check. */
    const [geminiVague, setGeminiVague] = useState<ReadonlySet<string> | null>(null);
    const candidates = useMemo(() => {
        if (!geminiVague?.size) return found;
        const ids = new Set(found.map(t => t.id));
        return [...found, ...visible.filter(t => geminiVague.has(t.id) && !ids.has(t.id))];
    }, [found, geminiVague, visible]);
    const [dropped, setDropped] = useState<ReadonlySet<string>>(new Set());
    const [fixes, setFixes] = useState<Fix[] | null>(null);
    const [busy, setBusy] = useState<'asking' | 'checking' | 'applying' | null>(null);
    const [progress, setProgress] = useState('');
    const [problem, setProblem] = useState<string | null>(null);
    const request = useRef<AbortController | null>(null);

    const close = () => {
        if (busy === 'applying') return;
        request.current?.abort();
        setDropped(new Set());
        setFixes(null);
        setGeminiVague(null);
        setProblem(null);
        setBusy(null);
        onClose();
    };

    const checkNames = async () => {
        const mine = new AbortController();
        request.current = mine;
        setProblem(null);
        setProgress('');
        setBusy('checking');
        try {
            const result = await vagueByDecision(visible, new Set(found.map(t => t.id)), {
                signal: mine.signal,
                onProgress: (done, total) => setProgress(` ${done} of ${total}`),
            });
            if (mine.signal.aborted) return;
            setGeminiVague(result.ids);
            setFixes(null);
            if (result.problem) setProblem(`Gemini Decision stopped partway: ${result.problem}`);
        } catch (err) {
            if (!mine.signal.aborted) setProblem(`Gemini Decision couldn't check the names: ${err instanceof Error ? err.message : String(err)}`);
        } finally {
            if (request.current === mine) setBusy(null);
        }
    };

    const suggest = async () => {
        const mine = new AbortController();
        request.current = mine;
        setProblem(null);
        setProgress('');
        setBusy('asking');
        try {
            const result = await suggestNames(candidates.map(t => ({ key: t.id, text: t.description, type: t.type })), { categories, transactions: visible }, {
                signal: mine.signal,
                onProgress: (done, total) => setProgress(` ${done} of ${total}`),
            });
            if (mine.signal.aborted) return;
            setFixes(candidates.flatMap(t => {
                const s = result.names.get(t.id);
                if (!s) return [];
                const categoryId = s.categoryId ?? t.categoryId;
                if (s.name === t.description && categoryId === t.categoryId) return [];
                return [{ id: t.id, name: s.name, categoryId, on: true }];
            }));
            if (result.problem) setProblem(`Some entries got no suggestion: ${result.problem}`);
        } catch (err) {
            if (!mine.signal.aborted) setProblem(err instanceof Error ? err.message : String(err));
        } finally {
            if (request.current === mine) setBusy(null);
        }
    };

    const merged = groups.filter(g => dropped.has(g[0].id)).map(g => ({ keep: mergeCopies(g), extras: g.slice(0, -1) }));
    const extras = merged.flatMap(m => m.extras);
    const goingAway = new Set(extras.map(t => t.id));
    const chosen = (fixes ?? []).filter(f => f.on && f.name.trim() && byId.has(f.id) && !goingAway.has(f.id));
    const total = chosen.length + extras.length;

    const applyAll = async () => {
        if (!user || total === 0) return;
        setBusy('applying');
        setProblem(null);
        try {
            const before = await snapshot('before-tidy');
            const kept = new Map(merged.map(m => [m.keep.id, m.keep]));
            for (const f of chosen) kept.set(f.id, { ...(kept.get(f.id) ?? byId.get(f.id)!), description: f.name.trim(), categoryId: f.categoryId });
            await saveTransactions(user.id, [...kept.values()]);
            await deleteTransactions(user.id, extras.map(t => t.id));
            await refreshData();
            addToast(`Tidied ${total} ${total === 1 ? 'entry' : 'entries'}.`, 'success', before === null ? undefined : { label: 'Undo', run: () => void restoreSnapshot(before) });
            setDropped(new Set());
            setFixes(null);
            onClose();
        } catch (err) {
            await refreshData();
            setProblem(`Stopped partway: ${err instanceof Error ? err.message : String(err)}. The copy kept first in Settings → Backups can undo it.`);
        } finally {
            setBusy(null);
        }
    };

    const set = (id: string, patch: Partial<Fix>) => setFixes(prev => prev?.map(f => (f.id === id ? { ...f, ...patch } : f)) ?? null);
    const nothing = groups.length === 0 && candidates.length === 0 && !ai.decide.vague;

    return (
        <Sheet
            isOpen={isOpen}
            onClose={close}
            title="Tidy up"
            footer={!nothing && (
                <Button variant="primary" className="w-full" onClick={() => void applyAll()} loading={busy === 'applying'} disabled={total === 0 || !!busy}>
                    {total === 0 ? 'Nothing selected' : `Apply ${total} ${total === 1 ? 'change' : 'changes'}`}
                </Button>
            )}
        >
            <div className="px-5 py-4 space-y-6">
                {nothing && <p className="text-body text-ink-dim">Everything looks tidy: no copies, and every entry has a clear name and category.</p>}

                {groups.length > 0 && (
                    <section aria-label="Duplicates" className="space-y-2">
                        <div>
                            <p className="text-body text-ink font-medium">{groups.length === 1 ? 'One entry appears' : `${groups.length} entries appear`} more than once</p>
                            <p className="text-label text-ink-faint">Same day, amount, name and category. Tick the ones logged twice by mistake; one of each is kept.</p>
                        </div>
                        <ul className="divide-y divide-line">
                            {groups.map(([first, ...rest]) => (
                                <li key={first.id}>
                                    <label className="flex items-center gap-3 py-2.5">
                                        <input
                                            type="checkbox"
                                            checked={dropped.has(first.id)}
                                            onChange={e => {
                                                const next = new Set(dropped);
                                                if (e.target.checked) next.add(first.id);
                                                else next.delete(first.id);
                                                setDropped(next);
                                            }}
                                            className="h-4 w-4 shrink-0 accent-[var(--color-ink)]"
                                        />
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-body text-ink">{first.description}</span>
                                            <span className="block text-label text-ink-faint">{format(parseISO(first.date.slice(0, 10)), 'd MMM')} · {rest.length + 1} times, delete {rest.length}</span>
                                        </span>
                                        <Money amount={first.amount} trimZero className="text-body text-ink-dim" />
                                    </label>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}

                {ai.decide.vague && geminiVague === null && (
                    <section aria-label="Vague names" className="space-y-2">
                        <Button variant="secondary" onClick={() => void checkNames()} loading={busy === 'checking'} disabled={!!busy && busy !== 'checking'}>
                            {busy === 'checking' ? `Checking names…${progress}` : 'Find vague names with Gemini'}
                        </Button>
                        <p className="text-label text-ink-faint">Asks about your 50 newest distinct names that look fine to the pattern check.</p>
                    </section>
                )}
                {geminiVague !== null && geminiVague.size === 0 && !problem && (
                    <p className="text-label text-ink-faint">Gemini found no other vague names.</p>
                )}

                {candidates.length > 0 && (
                    <section aria-label="Names and categories" className="space-y-3">
                        <div>
                            <p className="text-body text-ink font-medium">{candidates.length} {candidates.length === 1 ? 'entry needs' : 'entries need'} a clearer name or category</p>
                            <p className="text-label text-ink-faint">Bank-style names like &ldquo;UPI/DR/4123…&rdquo;, filed under Other{geminiVague?.size ? ', or called vague by Gemini' : ''}.</p>
                        </div>
                        {fixes === null ? (
                            ai.own ? (
                                <Button variant="secondary" onClick={() => void suggest()} loading={busy === 'asking'}>{busy === 'asking' ? `Asking for better names…${progress}` : 'Suggest names and categories'}</Button>
                            ) : (
                                <p className="text-label text-ink-faint">Add an AI key in Settings and Pace can suggest them.</p>
                            )
                        ) : fixes.length === 0 ? (
                            <p className="text-label text-ink-faint">No better names came back for these.</p>
                        ) : (
                            <ul className="divide-y divide-line" aria-label="Suggested changes">
                                {fixes.map(f => {
                                    const t = byId.get(f.id);
                                    return t && (
                                    <li key={f.id} className="py-2.5 flex items-start gap-3">
                                        <input type="checkbox" aria-label={`Apply to ${t.description}`} checked={f.on} onChange={e => set(f.id, { on: e.target.checked })} className="mt-1.5 h-4 w-4 accent-[var(--color-ink)]" />
                                        <span className="min-w-0 flex-1 space-y-1">
                                            <span className="block text-label text-ink-faint truncate">{t.description} · <Money amount={t.amount} trimZero /></span>
                                            <input
                                                aria-label="New name"
                                                value={f.name}
                                                onChange={e => set(f.id, { name: e.target.value })}
                                                className="w-full h-9 px-2 rounded-md border border-line bg-surface text-base lg:text-body text-ink"
                                            />
                                            <select
                                                aria-label="Category"
                                                value={f.categoryId}
                                                onChange={e => set(f.id, { categoryId: e.target.value })}
                                                className="w-full h-9 px-2 rounded-md border border-line bg-surface text-base lg:text-label text-ink-dim"
                                            >
                                                {categories.filter(c => c.type === t.type || c.type === 'both').map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                                                {!names.has(f.categoryId) && <option value={f.categoryId}>(missing category)</option>}
                                            </select>
                                        </span>
                                    </li>
                                    );
                                })}
                            </ul>
                        )}
                    </section>
                )}

                {problem && <p className="text-label text-danger-ink" role="alert">{problem}</p>}
                {!nothing && <p className="text-label text-ink-faint">A copy is kept first, so the whole tidy-up can be undone.</p>}
            </div>
        </Sheet>
    );
}
