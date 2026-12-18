import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDistanceToNow, parseISO } from 'date-fns';
import { useApp } from '@/shared/context/AppContext';
import { useAuth } from '@/shared/context/AuthContext';
import type { AgentAccess, AgentChange, AgentKey } from '@/shared/data/types';
import { Button } from '@/shared/ui/Button';
import { Field } from '@/shared/ui/Field';
import { Input } from '@/shared/ui/Input';
import { Sheet } from '@/shared/ui/Sheet';

const ago = (at: string) => formatDistanceToNow(parseISO(at), { addSuffix: true });
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

const notUndone = {
    changed: 'Not undone: something it touched has been edited since.',
    in_use: 'Not undone: entries or budgets use that category now.',
    nothing: 'That was already undone.',
};

function CopyField({ id, label, value, hint }: { id: string; label: string; value: string; hint?: string }) {
    const { addToast } = useApp();
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(value);
            addToast(`${label} copied`);
        } catch (err) {
            addToast(`Couldn't copy: ${message(err)}`, 'error');
        }
    };
    return (
        <Field label={label} htmlFor={id} hint={hint}>
            <div className="flex gap-2">
                <Input id={id} readOnly value={value} onFocus={e => e.target.select()} className="font-mono" />
                <Button variant="secondary" type="button" onClick={() => void copy()}>Copy</Button>
            </div>
        </Field>
    );
}

/** The form most MCP clients take their servers in. */
const connection = (url: string, key: string) => JSON.stringify({ mcpServers: { pace: { type: 'http', url, headers: { 'x-api-key': key } } } }, null, 2);

/** Keys for outside voice agents, and what those agents have changed. */
export function AgentSection({ agent }: { agent: AgentAccess }) {
    const { addToast, refreshData } = useApp();
    const { user } = useAuth();
    const queryClient = useQueryClient();
    const [newKey, setNewKey] = useState<string | null>(null);
    const [removing, setRemoving] = useState<AgentKey | null>(null);
    const [busy, setBusy] = useState(false);

    const keys = useQuery({ queryKey: ['agent-keys', user?.id], queryFn: () => agent.listKeys() });
    const changes = useQuery({ queryKey: ['agent-changes', user?.id], queryFn: () => agent.listChanges() });
    const error = keys.error ?? changes.error;

    const act = async (failure: string, run: () => Promise<void>) => {
        setBusy(true);
        try {
            await run();
        } catch (err) {
            console.error(failure, err);
            addToast(`${failure} ${message(err)}`, 'error');
        } finally {
            setBusy(false);
            await queryClient.invalidateQueries({ predicate: q => String(q.queryKey[0]).startsWith('agent-') });
        }
    };

    const create = () => act('Could not make a key.', async () => {
        setNewKey(await agent.createKey(`Agent ${(keys.data?.length ?? 0) + 1}`));
    });

    const undo = (c: AgentChange) => act('Could not undo.', async () => {
        const status = await agent.undoChange(user!.id, c.id);
        if (status === 'ok') {
            await refreshData();
            addToast(`Undone: ${c.summary}`, 'info');
        } else {
            addToast(notUndone[status], 'error');
        }
    });

    if (error) {
        return (
            <div className="space-y-3">
                <p className="text-label text-danger-ink">{message(error)}</p>
                <Button variant="secondary" onClick={() => void Promise.all([keys.refetch(), changes.refetch()])}>Try again</Button>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <div className="space-y-3">
                <CopyField id="agent-url" label="Server address" value={agent.url} hint="Add this in your voice agent as an MCP server or custom connector. Gemini needs only this: it asks you to sign in." />
                {keys.data && keys.data.length > 0 && (
                    <ul className="divide-y divide-line border-y border-line">
                        {keys.data.map(k => (
                            <li key={k.id} className="flex items-center gap-3 py-3">
                                <div className="flex-1 min-w-0">
                                    <p className="text-body text-ink">{k.name}</p>
                                    <p className="text-label text-ink-faint">{k.lastUsedAt ? `Last used ${ago(k.lastUsedAt)}` : 'Not used yet'}</p>
                                    <label className="inline-flex items-center gap-2 min-h-9 text-label text-ink-dim">
                                        <input
                                            type="checkbox"
                                            checked={k.showIncome}
                                            disabled={busy}
                                            className="h-4 w-4 accent-[var(--color-ink)]"
                                            onChange={e => void act('Could not save.', () => agent.setShowIncome(k.id, e.target.checked))}
                                        />
                                        Can see income
                                    </label>
                                </div>
                                <Button variant="ghost" onClick={() => setRemoving(k)} disabled={busy}>Remove</Button>
                            </li>
                        ))}
                    </ul>
                )}
                <Button variant={keys.data?.length ? 'secondary' : 'primary'} onClick={() => void create()} loading={busy} disabled={!keys.data}>
                    {keys.data?.length ? 'Make another key' : 'Make a key'}
                </Button>
            </div>

            {changes.data && changes.data.length > 0 && (
                <div>
                    <p className="text-label text-ink-dim mb-1">What it changed</p>
                    <ul className="divide-y divide-line">
                        {changes.data.map(c => (
                            <li key={c.id} className="flex items-center gap-3 py-2.5">
                                <div className="flex-1 min-w-0">
                                    <p className={c.undone ? 'text-body text-ink-faint line-through' : 'text-body text-ink'}>{c.summary}</p>
                                    <p className="text-label text-ink-faint">{c.agent} · {ago(c.at)}{c.undone && ' · undone'}</p>
                                </div>
                                {!c.undone && <Button variant="ghost" onClick={() => void undo(c)} disabled={busy} aria-label={`Undo: ${c.summary}`}>Undo</Button>}
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            <p className="text-label text-ink-faint">
                Whoever has a key can read and change your data here, so treat it like a password. The agent reads what it needs when you ask, and the company behind it sees that. Remove a key to cut it off at once.
            </p>

            <Sheet isOpen={newKey !== null} onClose={() => setNewKey(null)} title="Your agent key">
                <div className="p-5 space-y-4">
                    <p className="text-ink-dim text-body">Copy it now. Only a fingerprint of it is stored, so it can’t be shown again.</p>
                    <CopyField id="agent-new-key" label="Key" value={newKey ?? ''} hint="In the agent’s settings, choose API key or a request header named x-api-key, and paste it there." />
                    <CopyField id="agent-connection" label="Address and key together" value={newKey ? connection(agent.url, newKey) : ''} hint="For an orchestrator or app that takes MCP servers as JSON. It includes the key." />
                    <p className="text-label text-ink-faint">In Claude, open the connector’s tool permissions and set the tools you trust to Always allow, or it asks before each one.</p>
                    <Button variant="primary" className="w-full" onClick={() => setNewKey(null)}>I’ve saved it</Button>
                </div>
            </Sheet>

            <Sheet isOpen={removing !== null} onClose={() => setRemoving(null)} title="Remove this key?">
                <div className="p-5 space-y-4">
                    <p className="text-ink-dim text-body">Any agent using {removing?.name} loses access right away. What it already changed stays.</p>
                    <Button variant="danger" className="w-full" loading={busy} onClick={() => void act('Could not remove the key.', async () => {
                        await agent.removeKey(removing!.id);
                        setRemoving(null);
                    })}>Remove key</Button>
                </div>
            </Sheet>
        </div>
    );
}
