import { useState } from 'react';
import { useAuth } from '@/shared/context/AuthContext';
import type { AgentAccess } from '@/shared/data/types';
import { answerUrl, readSignIn } from '@/shared/lib/agentSignIn';
import { Button } from '@/shared/ui/Button';

/** Where Gemini sends the user to allow it in. The answer goes back with the browser. */
export function AgentSignInPage({ agent }: { agent: AgentAccess }) {
    const { user } = useAuth();
    const [request] = useState(() => readSignIn(window.location.search, agent.url));
    const [showIncome, setShowIncome] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const allow = async () => {
        setBusy(true);
        setError('');
        try {
            const code = await agent.approve('Gemini', request!, showIncome);
            window.location.assign(answerUrl(request!, { code }));
        } catch (err) {
            console.error('Could not allow Gemini', err);
            setError(err instanceof Error ? err.message : String(err));
            setBusy(false);
        }
    };

    return (
        <main className="min-h-dvh bg-canvas flex flex-col px-5 py-8">
            <div className="m-auto w-full max-w-sm">
                <p className="mb-10 flex items-center gap-2 text-title font-semibold text-ink">
                    <span className="h-2.5 w-2.5 rounded-[1px] bg-accent" aria-hidden="true" />
                    Pace
                </p>
                {request ? (
                    <>
                        <h1 className="text-title-lg font-semibold text-ink">Let Gemini use Pace?</h1>
                        <p className="mt-1 text-body text-ink-dim break-words">Signed in as {user?.email}.</p>
                        <p className="mt-6 text-body text-ink">
                            It can read your entries, budgets and goals, and add, change or delete them. Google sees what it reads.
                        </p>
                        <label className="mt-4 flex items-center gap-3 min-h-11 border-y border-line py-3 text-body text-ink">
                            <input
                                type="checkbox"
                                checked={showIncome}
                                disabled={busy}
                                onChange={e => setShowIncome(e.target.checked)}
                                className="h-4 w-4 accent-[var(--color-ink)]"
                            />
                            Can see income
                        </label>
                        <p className="mt-4 text-label text-ink-dim">
                            Allow this only if you just started it in Gemini. You can remove it any time in Settings, Voice agent.
                        </p>
                        {error && <p className="mt-4 border-l-2 border-danger pl-3 text-body text-danger-ink" role="alert">{error}</p>}
                        <div className="mt-6 space-y-2">
                            <Button variant="primary" className="w-full" loading={busy} onClick={() => void allow()}>Allow</Button>
                            <Button variant="ghost" className="w-full" disabled={busy} onClick={() => window.location.assign(answerUrl(request, { error: 'access_denied' }))}>Don’t allow</Button>
                        </div>
                    </>
                ) : (
                    <>
                        <h1 className="text-title-lg font-semibold text-ink">This link doesn’t work</h1>
                        <p className="mt-1 mb-6 text-body text-ink-dim">Nothing was shared. Start again from Gemini, with the server address in Settings, Voice agent.</p>
                        <Button variant="primary" className="w-full" onClick={() => window.location.assign('/')}>Open Pace</Button>
                    </>
                )}
            </div>
        </main>
    );
}
