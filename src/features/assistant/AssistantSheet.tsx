import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { AudioLines, Check, Mic, RotateCcw, SendHorizonal, Square, Undo2 } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/shared/context/AuthContext';
import { queryKeys, useApp } from '@/shared/context/AppContext';
import { useFormatCurrency } from '@/shared/hooks/useData';
import { getAiConfig, useAiReady } from '@/shared/ai/aiConfig';
import { micError, useVoice } from '@/shared/hooks/useVoice';
import ChatBubbleContent from '@/features/assistant/ChatBubbleContent';
import { askPace, type Turn } from '@/features/assistant/agent';
import { buildContext, Refs, type FinanceData } from '@/features/assistant/context';
import { LiveSession, liveSetup } from '@/features/assistant/live';
import { LIVE_TOOLS, liveSystem, runLiveTools } from '@/features/assistant/liveTools';
import type { ChatChart } from '@/shared/types/chat';
import { apply, propose, type Proposal, type Store } from '@/features/assistant/actions';
import { Button } from '@/shared/ui/Button';
import { Sheet } from '@/shared/ui/Sheet';
import { cn } from '@/shared/lib/cn';

type CardState = 'ready' | 'applying' | 'applied' | 'skipped' | 'failed' | 'undone';
interface Card extends Proposal {
    state: CardState;
    undo?: () => Promise<boolean>;
}
interface Bubble {
    id: string;
    role: 'user' | 'ai';
    text: string;
    status: 'pending' | 'error' | 'sent';
    cards?: Card[];
    chart?: ChatChart | null;
    /** Said while income was visible, so it is put away when income locks. */
    withIncome: boolean;
    /** The question a failed answer belongs to. */
    question?: string;
}

const CARD_OUTCOME: Record<CardState, string> = {
    ready: 'not applied yet', applying: 'not applied yet', applied: 'applied', skipped: 'skipped', failed: 'failed', undone: 'undone',
};

/** A message as the model sees it later, with what became of its cards. */
const asTurn = (m: Bubble): Turn => ({
    role: m.role,
    text: m.cards?.length ? `${m.text}\n[Proposed: ${m.cards.map(c => `${c.title}, ${c.detail} (${c.problem ? 'not possible' : CARD_OUTCOME[c.state]})`).join('; ')}]` : m.text,
});

const DEFAULT_SUGGESTIONS = ['How am I doing this month?', 'Plan my budgets for this month', 'Where could I cut back?', 'What did I spend on food last month?'];

interface AssistantSheetProps {
    isOpen: boolean;
    onClose: () => void;
    /** Sent once when the sheet opens, for questions asked from a page. */
    question?: string | null;
    suggestions?: string[];
}

function ActionCard({ card, onApply, onSkip, onUndo }: { card: Card; onApply: () => void; onSkip: () => void; onUndo: () => void }) {
    const done = card.state === 'applied';
    return (
        <div className={cn('rounded-md border px-3 py-2.5', card.problem ? 'border-line' : 'border-line-strong')}>
            <p className={cn('text-body font-medium', card.state === 'skipped' || card.state === 'undone' ? 'text-ink-faint line-through' : 'text-ink')}>{card.title}</p>
            {card.detail && <p className="text-label text-ink-dim mt-0.5">{card.detail}</p>}
            {card.problem && <p className="text-label text-danger-ink mt-1">{card.problem}</p>}
            {!card.problem && (
                <div className="flex items-center gap-2 mt-2">
                    {(card.state === 'ready' || card.state === 'applying' || card.state === 'failed') && (
                        <>
                            <Button size="sm" variant="primary" onClick={onApply} loading={card.state === 'applying'}>Apply</Button>
                            <Button size="sm" variant="ghost" onClick={onSkip} disabled={card.state === 'applying'}>Skip</Button>
                            {card.state === 'failed' && <span className="text-label text-danger-ink">Didn’t work. Try again?</span>}
                        </>
                    )}
                    {done && (
                        <>
                            <span className="inline-flex items-center gap-1 text-label text-income-ink"><Check className="w-3.5 h-3.5" strokeWidth={2} /> Done</span>
                            {card.undo && (
                                <Button size="sm" variant="ghost" onClick={onUndo}>
                                    <Undo2 className="w-3.5 h-3.5" strokeWidth={1.75} /> Undo
                                </Button>
                            )}
                        </>
                    )}
                    {card.state === 'skipped' && <span className="text-label text-ink-faint">Skipped</span>}
                    {card.state === 'undone' && <span className="text-label text-ink-faint">Undone</span>}
                </div>
            )}
        </div>
    );
}

/** "Ask Pace": answers from the person's own numbers and prepares changes
 * (entries, budgets, goals) as cards they apply, each with Undo. Uses their
 * OpenRouter key; the cloud build without a key falls back to its function. */
export function AssistantSheet({ isOpen, onClose, question, suggestions }: AssistantSheetProps) {
    const [draft, setDraft] = useState('');
    const lastQuestion = useRef<HTMLDivElement>(null);
    const request = useRef<AbortController | null>(null);
    const queryClient = useQueryClient();
    const { user } = useAuth();
    const app = useApp();
    const fmt = useFormatCurrency({ always: true });
    const ai = useAiReady();
    const refs = useRef(new Refs());
    const voice = useVoice({ onInterrupted: heard => setDraft(prev => [prev.trim(), heard].filter(Boolean).join(' ')) });
    const queryKey = useMemo(() => ['finance-assistant', user?.id ?? 'guest'], [user?.id]);
    const live = useRef<LiveSession | null>(null);
    const [talk, setTalk] = useState<'off' | 'starting' | 'on'>('off');
    const [speaking, setSpeaking] = useState(false);
    const [talkError, setTalkError] = useState<string | null>(null);
    /** The bubbles of the spoken turn in progress. A tool call ends Google's
     * turn before the spoken answer comes, so the answer bubble stays open
     * until the person speaks again. */
    const turn = useRef<{ user: string | null; heard: string; ai: string | null; spoke: boolean }>({ user: null, heard: '', ai: null, spoke: false });

    const store: Store = {
        transactions: app.transactions,
        categories: app.categories,
        budgets: app.budgets,
        goals: app.goals,
        incomeHidden: app.isIncomeLocked,
        addTransaction: app.addTransaction,
        updateTransaction: app.updateTransaction,
        deleteTransaction: app.deleteTransaction,
        saveBudget: app.saveBudget,
        deleteBudget: app.deleteBudget,
        saveGoal: app.saveGoal,
        deleteGoal: app.deleteGoal,
        addCategory: app.addCategory,
        deleteCategory: app.deleteCategory,
    };
    const latest = useRef(store);
    useEffect(() => { latest.current = store; });
    // Applying several cards in a row, each must see what the one before it
    // saved, which the cache has before this component renders again.
    const fresh = (): Store => ({
        ...latest.current,
        transactions: queryClient.getQueryData<Store['transactions']>(queryKeys.transactions(user?.id)) ?? latest.current.transactions,
        categories: queryClient.getQueryData<Store['categories']>(queryKeys.categories(user?.id)) ?? latest.current.categories,
        budgets: queryClient.getQueryData<Store['budgets']>(queryKeys.budgets(user?.id)) ?? latest.current.budgets,
        goals: queryClient.getQueryData<Store['goals']>(queryKeys.goals(user?.id)) ?? latest.current.goals,
    });

    const messagesQuery = useQuery({
        queryKey,
        queryFn: async () => [] as Bubble[],
        initialData: [] as Bubble[],
        staleTime: Number.POSITIVE_INFINITY,
    });
    const inView = (m: Bubble) => !(app.isIncomeLocked && m.withIncome);
    const messages = (messagesQuery.data ?? []).filter(inView);
    // Not send.isPending: a question sent from the opening effect loses its
    // mutation observer when StrictMode remounts, and that flag then sticks.
    const waiting = messages.some(m => m.status === 'pending');
    const setMessages = (update: (prev: Bubble[]) => Bubble[]) => queryClient.setQueryData<Bubble[]>(queryKey, prev => update(prev ?? []));

    const send = useMutation({
        mutationFn: async (text: string) => {
            const history: Turn[] = (queryClient.getQueryData<Bubble[]>(queryKey) ?? [])
                .filter(m => m.status === 'sent' && inView(m)).slice(0, -1).map(asTurn);
            const s = fresh();
            request.current = new AbortController();
            const result = await askPace(text, history, {
                transactions: s.transactions, categories: s.categories, budgets: s.budgets, goals: s.goals,
                settings: app.settings, incomeHidden: s.incomeHidden,
            }, refs.current, request.current.signal);
            const coming = result.actions.flatMap(a => (a.kind === 'add_category' ? [a.name] : []));
            const cards = result.actions.map(a => ({ ...propose(a, s, refs.current, fmt, coming), state: 'ready' as const }));
            return { text: result.reply, chart: result.chart, cards };
        },
        onMutate: async (text: string) => {
            await queryClient.cancelQueries({ queryKey });
            const withIncome = !app.isIncomeLocked;
            const typing: Bubble = { id: crypto.randomUUID(), role: 'ai', text: '', status: 'pending', withIncome };
            setMessages(prev => [...prev, { id: crypto.randomUUID(), role: 'user', text, status: 'sent', withIncome }, typing]);
            setDraft('');
            return { typingId: typing.id };
        },
        onError: (error: Error, question, context) => {
            const text = error.name === 'AbortError' ? 'Stopped.' : error.message || 'I could not answer that right now.';
            setMessages(prev => prev.map(m => (m.id === context?.typingId ? { ...m, text, status: 'error', question } : m)));
        },
        onSuccess: (reply, _text, context) => {
            setMessages(prev => prev.map(m => (m.id === context?.typingId ? { ...m, ...reply, status: 'sent' } : m)));
        },
    });

    const financeData = (s: Store): FinanceData => ({
        transactions: s.transactions, categories: s.categories, budgets: s.budgets, goals: s.goals,
        settings: app.settings, incomeHidden: s.incomeHidden,
    });

    const updateBubble = (id: string, update: (m: Bubble) => Bubble) => setMessages(prev => prev.map(m => (m.id === id ? update(m) : m)));

    const aiBubble = (): string => {
        if (turn.current.ai) return turn.current.ai;
        const id = crypto.randomUUID();
        turn.current.ai = id;
        setMessages(prev => [...prev, { id, role: 'ai', text: '', status: 'sent', withIncome: !app.isIncomeLocked }]);
        return id;
    };

    const endTalk = () => {
        live.current?.end();
        live.current = null;
        turn.current = { user: null, heard: '', ai: null, spoke: false };
        setTalk('off');
        setSpeaking(false);
    };

    const startTalk = async () => {
        if (live.current) return;
        voice.cancel();
        setTalkError(null);
        setTalk('starting');
        const config = getAiConfig();
        const system = liveSystem(buildContext(financeData(fresh()), new Date(), refs.current), latest.current.incomeHidden);
        const choice = { voice: config.liveVoice, language: config.liveLanguage, thinking: config.liveThinking };
        const session = new LiveSession(config.geminiKey.trim(), handle => liveSetup(system, LIVE_TOOLS, choice, handle), {
            onHeard: (text, final) => {
                // Google may send the last words heard after the tool call they led to:
                // they belong to the same question until the answer has been spoken.
                if (turn.current.spoke) turn.current = { user: null, heard: '', ai: null, spoke: false };
                if (!turn.current.user) {
                    const id = crypto.randomUUID();
                    const bubble: Bubble = { id, role: 'user', text: '', status: 'sent', withIncome: !app.isIncomeLocked };
                    const before = turn.current.ai;
                    turn.current.user = id;
                    // A tool call can come before the words that asked for it: the question goes above its answer.
                    setMessages(prev => {
                        const at = before ? prev.findIndex(m => m.id === before) : -1;
                        return at === -1 ? [...prev, bubble] : [...prev.slice(0, at), bubble, ...prev.slice(at)];
                    });
                }
                const shown = final ? (turn.current.heard += text) : turn.current.heard + text;
                updateBubble(turn.current.user!, m => ({ ...m, text: shown.trim() }));
            },
            onSaid: text => {
                turn.current.spoke = true;
                const id = aiBubble();
                updateBubble(id, m => ({ ...m, text: m.text + text }));
            },
            onTools: async calls => {
                // A new question whose words haven't arrived yet: its cards go in a new answer.
                if (turn.current.spoke) turn.current = { user: null, heard: '', ai: null, spoke: false };
                const s = fresh();
                const outcome = runLiveTools(calls, financeData(s), refs.current);
                if (outcome.actions.length) {
                    const coming = outcome.actions.flatMap(a => (a.kind === 'add_category' ? [a.name] : []));
                    const cards = outcome.actions.map(a => ({ ...propose(a, s, refs.current, fmt, coming), state: 'ready' as const }));
                    updateBubble(aiBubble(), m => ({ ...m, cards: [...(m.cards ?? []), ...cards] }));
                }
                return outcome.results;
            },
            onTurnDone: () => {},
            onSpeaking: setSpeaking,
            onError: message => {
                live.current = null;
                turn.current = { user: null, heard: '', ai: null, spoke: false };
                setTalk('off');
                setSpeaking(false);
                setTalkError(message);
            },
        });
        live.current = session;
        try {
            await session.start();
            if (live.current === session) setTalk('on');
        } catch (err) {
            if (live.current !== session) return;
            live.current = null;
            setTalk('off');
            setTalkError(err instanceof DOMException ? micError(err) : err instanceof Error ? err.message : String(err));
        }
    };

    useEffect(() => () => live.current?.end(), []);
    // The session was told the figures when it began, income included: locking income ends it.
    const incomeLocked = app.isIncomeLocked;
    const [lockSeen, setLockSeen] = useState(incomeLocked);
    if (incomeLocked !== lockSeen) {
        setLockSeen(incomeLocked);
        if (incomeLocked) {
            setTalk('off');
            setSpeaking(false);
        }
    }
    useEffect(() => {
        if (!incomeLocked || !live.current) return;
        live.current.end();
        live.current = null;
        turn.current = { user: null, heard: '', ai: null, spoke: false };
    }, [incomeLocked]);

    const updateCard = (cardId: string, patch: Partial<Card>) => setMessages(prev => prev.map(m => (
        m.cards?.some(c => c.id === cardId) ? { ...m, cards: m.cards.map(c => (c.id === cardId ? { ...c, ...patch } : c)) } : m
    )));

    const retry = (failed: Bubble) => {
        setMessages(prev => {
            const at = prev.findIndex(m => m.id === failed.id);
            return prev.filter((_, i) => i !== at && i !== at - 1);
        });
        if (failed.question) send.mutate(failed.question);
    };

    // The card as it is now: the one a button was drawn with may have been applied since.
    const current = (cardId: string) => queryClient.getQueryData<Bubble[]>(queryKey)?.flatMap(m => m.cards ?? []).find(c => c.id === cardId);

    const applyCard = async (card: Card) => {
        const state = current(card.id)?.state;
        if (state !== 'ready' && state !== 'failed') return;
        updateCard(card.id, { state: 'applying' });
        const undo = await apply(card, fresh());
        updateCard(card.id, undo ? { state: 'applied', undo } : { state: 'failed' });
        if (undo) live.current?.say(`(The person tapped Apply: ${card.title}, ${card.detail}.)`, false);
    };

    const undoCard = async (card: Card) => {
        const undo = current(card.id)?.undo;
        if (!undo) return;
        updateCard(card.id, { undo: undefined });
        updateCard(card.id, (await undo()) ? { state: 'undone' } : { undo });
    };

    const { mutate } = send;
    const asked = useRef<string | null>(null);
    useEffect(() => {
        if (!isOpen) {
            asked.current = null;
            return;
        }
        if (question && asked.current !== question) {
            asked.current = question;
            mutate(question);
        }
    }, [isOpen, question, mutate]);

    // Each new question goes to the top, so its answer reads from the start.
    const last = messages[messages.length - 1]?.id;
    useEffect(() => {
        if (isOpen) lastQuestion.current?.scrollIntoView({ block: 'start' });
    }, [last, waiting, isOpen]);

    const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const value = draft.trim();
        if (!value) return;
        if (live.current) {
            if (!live.current.say(value)) return;
            const id = crypto.randomUUID();
            turn.current = { user: id, heard: value, ai: null, spoke: false };
            setMessages(prev => [...prev, { id, role: 'user', text: value, status: 'sent', withIncome: !app.isIncomeLocked }]);
            setDraft('');
            return;
        }
        if (!waiting) send.mutate(value);
    };

    const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
        }
    };

    const listening = voice.state !== 'idle';
    const toggleVoice = async () => {
        if (!listening) return voice.start();
        const said = (await voice.stop()).trim();
        const text = [draft.trim(), said].filter(Boolean).join(' ');
        if (text && !waiting) send.mutate(text);
        else setDraft(text);
    };

    const close = () => {
        voice.cancel();
        endTalk();
        onClose();
    };
    const talking = talk !== 'off';

    const lastAsked = messages.filter(m => m.role === 'user').at(-1)?.id;
    const chips = suggestions?.length ? suggestions : DEFAULT_SUGGESTIONS;

    return (
        <Sheet
            isOpen={isOpen}
            onClose={close}
            title="Ask Pace"
            footer={
                <div className="space-y-2">
                    {voice.error && <p className="text-label text-danger-ink" role="alert">{voice.error}</p>}
                    {talkError && <p className="text-label text-danger-ink" role="alert">{talkError}</p>}
                    {talking && (
                        <p className="flex items-center gap-2 unit-label text-ink-dim" role="status">
                            <span className={cn('h-1.5 w-1.5 rounded-[1px]', speaking ? 'bg-ink' : 'bg-accent')} aria-hidden="true" />
                            {talk === 'starting' ? 'Connecting' : speaking ? 'Pace is speaking. Talk to interrupt' : 'Listening'}
                        </p>
                    )}
                    <form onSubmit={submit} className="flex items-end gap-2">
                        <textarea
                            value={listening ? [draft, voice.text].filter(Boolean).join(' ') : draft}
                            readOnly={listening}
                            onChange={e => setDraft(e.target.value)}
                            onKeyDown={onKeyDown}
                            placeholder={listening ? 'Listening…' : talking ? 'Or type to Pace…' : 'Ask or tell Pace…'}
                            aria-label="Ask about your money"
                            rows={1}
                            className="min-h-10 max-h-28 flex-1 resize-none rounded-md border border-line-strong bg-surface px-3 py-2 text-base lg:text-body text-ink placeholder:text-ink-faint"
                        />
                        {ai.gemini && (
                            <Button iconOnly type="button" variant={talking ? 'primary' : 'secondary'} onClick={() => (talking ? endTalk() : void startTalk())} aria-label={talking ? 'End the conversation' : 'Talk to Pace'} aria-pressed={talking} disabled={waiting || listening}>
                                {talking ? <Square className="h-3.5 w-3.5" strokeWidth={2} /> : <AudioLines className="h-4 w-4" strokeWidth={1.5} />}
                            </Button>
                        )}
                        {ai.voice && !talking && (
                            <Button iconOnly type="button" variant={listening ? 'primary' : 'secondary'} onClick={() => void toggleVoice()} aria-label={listening ? 'Stop and send' : 'Speak'} disabled={waiting}>
                                {listening ? <Square className="h-3.5 w-3.5" strokeWidth={2} /> : <Mic className="h-4 w-4" strokeWidth={1.5} />}
                            </Button>
                        )}
                        {waiting ? (
                            <Button iconOnly type="button" variant="secondary" onClick={() => request.current?.abort()} aria-label="Stop answering">
                                <Square className="h-3.5 w-3.5" strokeWidth={2} />
                            </Button>
                        ) : (
                            <Button iconOnly type="submit" variant="primary" disabled={waiting || listening || talk === 'starting' || !draft.trim()} aria-label="Send">
                                <SendHorizonal className="h-4 w-4" strokeWidth={1.5} />
                            </Button>
                        )}
                    </form>
                </div>
            }
        >
            <div className="px-5 py-4 space-y-4 min-h-[40vh]">
                {messages.length === 0 && (
                    <div className="space-y-3">
                        <p className="text-body text-ink-dim">
                            Ask about your spending, or tell it what to do: &ldquo;add 250 for lunch&rdquo;, &ldquo;set a 6,000 food budget&rdquo;, &ldquo;move yesterday&rsquo;s Uber to Travel&rdquo;. Changes wait for your Apply.
                        </p>
                        <div className="flex flex-wrap gap-2">
                            {chips.map(s => (
                                <button key={s} type="button" onClick={() => send.mutate(s)} className="h-9 px-3 rounded-md border border-line text-label text-ink hover:bg-raised transition-colors text-left">
                                    {s}
                                </button>
                            ))}
                        </div>
                        <p className="text-label text-ink-faint">The conversation clears when you reload.{app.isIncomeLocked ? ' Income stays out of it while it is locked.' : ''}</p>
                    </div>
                )}
                {messages.map(m => {
                    const ready = m.cards?.filter(c => c.state === 'ready' && !c.problem) ?? [];
                    return (
                        <div key={m.id} ref={m.id === lastAsked ? lastQuestion : undefined} className={`scroll-mt-4 flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                            <div className={m.role === 'user'
                                ? 'max-w-[85%] rounded-lg bg-action text-action-ink px-3.5 py-2.5'
                                : `w-full max-w-[92%] text-ink ${m.status === 'error' ? 'text-danger-ink' : ''}`}
                            >
                                {m.status === 'pending' ? (
                                    <span className="unit-label text-ink-faint" role="status">Working it out…</span>
                                ) : m.role === 'ai' ? (
                                    <div className="space-y-3">
                                        {m.text && <ChatBubbleContent rawText={m.text} chart={m.chart} />}
                                        {m.question && (
                                            <Button size="sm" variant="secondary" disabled={waiting} onClick={() => retry(m)}>
                                                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} /> Try again
                                            </Button>
                                        )}
                                        {m.cards && m.cards.length > 0 && (
                                            <div className="space-y-2" role="group" aria-label="Proposed changes">
                                                {m.cards.map(c => (
                                                    <ActionCard
                                                        key={c.id}
                                                        card={c}
                                                        onApply={() => void applyCard(c)}
                                                        onSkip={() => updateCard(c.id, { state: 'skipped' })}
                                                        onUndo={() => void undoCard(c)}
                                                    />
                                                ))}
                                                {ready.length > 1 && (
                                                    <Button size="sm" variant="secondary" loading={m.cards.some(c => c.state === 'applying')} onClick={async () => { for (const c of ready) await applyCard(c); }}>
                                                        Apply all {ready.length}
                                                    </Button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    <p className="whitespace-pre-wrap text-body">{m.text}</p>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
        </Sheet>
    );
}
