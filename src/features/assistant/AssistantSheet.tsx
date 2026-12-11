import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Loader2, SendHorizonal } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/shared/context/AuthContext';
import { useApp } from '@/shared/context/AppContext';
import { sendFinanceChatMessage } from '@ai-impl';
import type { Message } from '@/shared/types/chat';
import ChatBubbleContent from '@/features/assistant/ChatBubbleContent';
import { Button } from '@/shared/ui/Button';
import { Sheet } from '@/shared/ui/Sheet';

const message = (role: Message['role'], text: string, status: Message['status'] = 'sent'): Message => ({
    id: crypto.randomUUID(),
    role,
    text,
    timestamp: new Date(),
    status,
});

interface AssistantSheetProps {
    isOpen: boolean;
    onClose: () => void;
    /** Sent once when the sheet opens, for the contextual questions in Insights. */
    question?: string | null;
    suggestions?: string[];
}

/** "Ask Pace": the finance assistant, reached from Insights rather than a floating bubble. */
export function AssistantSheet({ isOpen, onClose, question, suggestions = [] }: AssistantSheetProps) {
    const [draft, setDraft] = useState('');
    const scrollRef = useRef<HTMLDivElement>(null);
    const queryClient = useQueryClient();
    const { user } = useAuth();
    const { isIncomeLocked } = useApp();
    const queryKey = useMemo(() => ['finance-assistant', user?.id ?? 'guest'], [user?.id]);

    const messagesQuery = useQuery({
        queryKey,
        queryFn: async () => [] as Message[],
        initialData: [] as Message[],
        staleTime: Number.POSITIVE_INFINITY,
    });

    const send = useMutation({
        mutationFn: async (text: string) => sendFinanceChatMessage(text, isIncomeLocked),
        onMutate: async (text: string) => {
            await queryClient.cancelQueries({ queryKey });
            const typing = message('ai', '', 'pending');
            queryClient.setQueryData<Message[]>(queryKey, prev => [...(prev ?? []), message('user', text), typing]);
            setDraft('');
            return { typingId: typing.id };
        },
        onError: (error: Error, _text, context) => {
            queryClient.setQueryData<Message[]>(queryKey, prev => (prev ?? []).map(m =>
                m.id === context?.typingId ? message('ai', error.message || 'I could not answer that right now.', 'error') : m));
        },
        onSuccess: (reply, _text, context) => {
            queryClient.setQueryData<Message[]>(queryKey, prev => (prev ?? []).map(m =>
                m.id === context?.typingId ? message('ai', reply) : m));
        },
    });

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

    useEffect(() => {
        const el = scrollRef.current;
        if (el) el.scrollTop = el.scrollHeight;
    }, [messagesQuery.data]);

    const messages = messagesQuery.data ?? [];

    const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const value = draft.trim();
        if (value && !send.isPending) send.mutate(value);
    };

    const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
        }
    };

    return (
        <Sheet
            isOpen={isOpen}
            onClose={onClose}
            title="Ask Pace"
            footer={
                <form onSubmit={submit} className="flex items-end gap-2">
                    <textarea
                        value={draft}
                        onChange={e => setDraft(e.target.value)}
                        onKeyDown={onKeyDown}
                        placeholder="Ask about your money…"
                        aria-label="Ask about your money"
                        rows={1}
                        className="min-h-10 max-h-28 flex-1 resize-none rounded-md border border-line-strong bg-surface px-3 py-2 text-base lg:text-body text-ink placeholder:text-ink-faint"
                    />
                    <Button iconOnly type="submit" variant="primary" disabled={send.isPending || !draft.trim()} aria-label="Send">
                        {send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendHorizonal className="h-4 w-4" strokeWidth={1.5} />}
                    </Button>
                </form>
            }
        >
            <div ref={scrollRef} className="px-5 py-4 space-y-4 min-h-[40vh]">
                {messages.length === 0 && (
                    <div className="space-y-3">
                        <p className="text-body text-ink-dim">
                            Answers come from your own numbers. Income stays out of it while income is locked.
                        </p>
                        {suggestions.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                                {suggestions.map(s => (
                                    <button key={s} type="button" onClick={() => send.mutate(s)} className="h-9 px-3 rounded-md border border-line text-label text-ink hover:bg-raised transition-colors text-left">
                                        {s}
                                    </button>
                                ))}
                            </div>
                        )}
                        <p className="text-label text-ink-faint">The conversation clears when you reload.</p>
                    </div>
                )}
                {messages.map(m => (
                    <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                        <div className={m.role === 'user'
                            ? 'max-w-[85%] rounded-lg bg-action text-action-ink px-3.5 py-2.5'
                            : `max-w-[92%] text-ink ${m.status === 'error' ? 'text-danger-ink' : ''}`}
                        >
                            {m.status === 'pending' ? (
                                <span className="unit-label text-ink-faint" role="status">Working it out…</span>
                            ) : m.role === 'ai' ? (
                                <ChatBubbleContent rawText={m.text} />
                            ) : (
                                <p className="whitespace-pre-wrap text-body">{m.text}</p>
                            )}
                        </div>
                    </div>
                ))}
            </div>
        </Sheet>
    );
}
