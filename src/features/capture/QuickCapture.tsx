import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, FileSpreadsheet, Mic, Square } from 'lucide-react';
import { useApp } from '@/shared/context/AppContext';
import { useAiReady } from '@/shared/ai/aiConfig';
import { useVoice } from '@/shared/hooks/useVoice';
import { imageToDataUrl } from '@/shared/lib/image';
import { parseCaptureTextLocally } from '@/features/capture/captureParse';
import { captureFromImage, captureFromStatement, captureFromText } from '@/features/capture/aiCapture';
import { pickCategories, receiptLikelihood, RECEIPT_THRESHOLD } from '@/features/capture/decideCapture';
import type { DraftTransaction } from '@/shared/types/capture';
import { CaptureReviewSheet } from '@/features/capture/CaptureReviewSheet';
import { Sheet } from '@/shared/ui/Sheet';
import { Button } from '@/shared/ui/Button';
import { Textarea } from '@/shared/ui/Input';
import { cn } from '@/shared/lib/cn';
import { pickFile, PHOTO_TYPES, STATEMENT_TYPES } from '@/shared/lib/pickFile';

export type CaptureStart =
    | { mode: 'text' }
    | { mode: 'voice' }
    | { mode: 'photo'; file: File }
    | { mode: 'statement'; file: File };

const NO_DRAFTS: DraftTransaction[] = [];

const toolClass = 'shrink-0 h-9 px-3 rounded-md border border-line text-label text-ink-dim whitespace-nowrap inline-flex items-center gap-1.5 hover:text-ink hover:bg-surface transition-colors disabled:opacity-50 disabled:pointer-events-none';

/** "Tell Pace": say it, type it, paste an SMS, snap a bill, or drop a bank
 * statement, and get draft entries to check. The free local parser goes
 * first; the AI (the user's OpenRouter key) only runs when that isn't enough. Nothing is saved until the review. */
export function QuickCapture({ start, onClose }: { start: CaptureStart | null; onClose: () => void }) {
    const { categories, transactions, settings, addToast } = useApp();
    const ai = useAiReady();
    const [text, setText] = useState('');
    const [busy, setBusy] = useState<string | null>(null);
    const [problem, setProblem] = useState<string | null>(null);
    const [preview, setPreview] = useState<string | null>(null);
    /** A photo Gemini Decision doubted, kept for "Read it anyway". */
    const [doubted, setDoubted] = useState<string | null>(null);
    const [reviewDrafts, setReviewDrafts] = useState<DraftTransaction[] | null>(null);
    const abort = useRef<AbortController | null>(null);

    const keyterms = useMemo(() => {
        const counts = new Map<string, number>();
        for (const t of transactions.slice(0, 400)) {
            for (const w of t.description.split(/[^A-Za-z]+/)) if (w.length >= 4) counts.set(w.toLowerCase(), (counts.get(w.toLowerCase()) ?? 0) + 1);
        }
        const words = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 150).map(([w]) => w);
        return [...new Set([...categories.map(c => c.name), ...words])].slice(0, 200);
    }, [transactions, categories]);
    const voice = useVoice({ keyterms, onInterrupted: heard => setText(prev => [prev.trim(), heard].filter(Boolean).join('\n')) });
    const listening = voice.state !== 'idle';
    const ctx = { categories, transactions, settings };

    const finish = (drafts: DraftTransaction[], note?: string) => {
        if (drafts.length === 0) {
            setProblem(note ?? "Couldn't find a payment in that. Try saying the amount and what it was for.");
            return;
        }
        setReviewDrafts(drafts);
        setText('');
        setPreview(null);
        onClose();
    };

    /** Runs one read; closing the sheet or starting another drops it. */
    const run = async (label: string, read: (signal: AbortSignal) => Promise<void>) => {
        abort.current?.abort();
        const mine = new AbortController();
        abort.current = mine;
        setProblem(null);
        setBusy(label);
        try {
            await read(mine.signal);
        } catch (err) {
            if (!mine.signal.aborted) setProblem(err instanceof Error ? err.message : String(err));
        } finally {
            if (abort.current === mine) setBusy(null);
        }
    };

    const readText = async (raw: string) => {
        const trimmed = raw.trim();
        if (!trimmed || busy) return;
        const local = parseCaptureTextLocally(trimmed, { categories, transactions });
        if (local.allHighConfidence) return finish(local.drafts);
        const decide = ai.decide.category && local.categoryOnly.some(Boolean);
        const noAi = 'Pace could not read that on its own. Add an AI key in Settings for the AI to help, or type it as "lunch 250".';
        if (!decide && !ai.own) return finish(local.drafts, noAi);
        await run(decide ? 'Picking the category…' : 'Reading…', async signal => {
            let start = local.drafts;
            let decisionProblem: string | null = null;
            if (decide) {
                try {
                    const picked = await pickCategories(local.drafts, local.categoryOnly, { categories, transactions }, signal);
                    if (signal.aborted) return;
                    if (picked.complete) return finish(picked.drafts);
                    start = picked.drafts;
                } catch (err) {
                    if (signal.aborted) throw err;
                    decisionProblem = `Gemini Decision couldn't pick the category: ${err instanceof Error ? err.message : String(err)}`;
                }
            }
            if (!ai.own) {
                if (decisionProblem) addToast(decisionProblem, 'error');
                return finish(start, noAi);
            }
            if (decisionProblem) addToast(`${decisionProblem} Reading it with the model instead.`, 'info');
            setBusy('Reading…');
            let drafts: DraftTransaction[];
            try {
                drafts = await captureFromText(trimmed, ctx, signal);
            } catch (err) {
                if (signal.aborted || start.length === 0) throw err;
                addToast(`${err instanceof Error ? err.message : String(err)} Showing what Pace read on its own.`, 'info');
                drafts = start;
            }
            if (!signal.aborted) finish(drafts);
        });
    };

    const readPhoto = async (file: File) => {
        if (!ai.photos) {
            setProblem('Reading photos needs a key for the photo model (Settings → AI).');
            return;
        }
        await run('Reading the photo…', async signal => {
            const url = await imageToDataUrl(file);
            if (signal.aborted) return;
            setPreview(url);
            setDoubted(null);
            if (ai.decide.receipt) {
                setBusy('Checking the photo…');
                let likely: number | null = null;
                try {
                    likely = await receiptLikelihood(url, signal);
                } catch (err) {
                    if (signal.aborted) throw err;
                    addToast(`Gemini Decision couldn't check the photo: ${err instanceof Error ? err.message : String(err)} Reading it anyway.`, 'info');
                }
                if (signal.aborted) return;
                if (likely !== null && likely < RECEIPT_THRESHOLD) {
                    setDoubted(url);
                    setProblem("This doesn't look like a receipt, bill or payment screenshot, so it wasn't read.");
                    return;
                }
                setBusy('Reading the photo…');
            }
            finish(await captureFromImage(url, text, ctx, signal), "Couldn't find a payment in that image.");
        });
    };

    const readDoubted = (url: string) => run('Reading the photo…', async signal => {
        setDoubted(null);
        finish(await captureFromImage(url, text, ctx, signal), "Couldn't find a payment in that image.");
    });

    const readStatement = (file: File) => run('Reading the statement…', async signal => {
        const { drafts, skipped, problem: naming } = await captureFromStatement(file, ctx, {
            useAi: ai.own,
            signal,
            onProgress: (done, total) => setBusy(`Naming entries, ${done} of ${total}…`),
        });
        if (signal.aborted) return;
        const notes = [
            skipped > 0 && `${skipped} ${skipped === 1 ? 'row' : 'rows'} without a date or amount ${skipped === 1 ? 'was' : 'were'} skipped.`,
            naming && `Some names are still the bank's: ${naming}`,
        ].filter(Boolean);
        if (notes.length > 0) addToast(notes.join(' '), 'info');
        finish(drafts);
    });

    const toggleVoice = async () => {
        if (!listening) {
            setProblem(null);
            await voice.start();
            return;
        }
        const said = await voice.stop();
        if (!said) return;
        const combined = [text.trim(), said].filter(Boolean).join('\n');
        setText(combined);
        await readText(combined);
    };

    // Open in the mode the user chose: listening, or already reading a file.
    const [started, setStarted] = useState<CaptureStart | null>(null);
    if (start !== started) {
        setStarted(start);
        if (start) {
            setProblem(null);
            setPreview(null);
            setDoubted(null);
        }
    }
    const kickoff = useRef<CaptureStart | null>(null);
    useEffect(() => {
        if (!start || kickoff.current === start) return;
        kickoff.current = start;
        if (start.mode === 'voice') void voice.start();
        if (start.mode === 'photo') void readPhoto(start.file);
        if (start.mode === 'statement') void readStatement(start.file);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per opening
    }, [start]);

    const close = () => {
        abort.current?.abort();
        voice.cancel();
        setBusy(null);
        onClose();
    };

    const shown = listening ? [text.trim(), voice.text].filter(Boolean).join('\n') : text;
    const error = problem ?? voice.error;

    return (
        <>
            <Sheet
                isOpen={start !== null}
                onClose={close}
                title="Tell Pace"
                footer={
                    listening ? (
                        <Button type="button" variant="primary" onClick={() => void toggleVoice()} loading={voice.state === 'stopping'} className="w-full">
                            <Square className="w-3.5 h-3.5" strokeWidth={2} /> Done
                        </Button>
                    ) : (
                        <Button type="button" variant="primary" onClick={() => void readText(text)} loading={!!busy} disabled={!text.trim()} className="w-full">
                            {busy ?? 'Read it'}
                        </Button>
                    )
                }
            >
                <div className="px-5 py-4 space-y-3">
                    <p className="text-label text-ink-faint">
                        Say or type it like you would to a friend: &ldquo;lunch 250, auto 80 yesterday&rdquo;. Paste bank SMS, snap a bill, or add a statement. You check everything before it&rsquo;s saved.
                    </p>
                    <div className="relative">
                        <Textarea
                            aria-label="Message"
                            rows={4}
                            value={shown}
                            readOnly={listening}
                            onChange={(e) => setText(e.target.value)}
                            onPaste={e => {
                                const image = [...e.clipboardData.files].find(f => f.type.startsWith('image/'));
                                if (!image || busy || listening) return;
                                e.preventDefault();
                                void readPhoto(image);
                            }}
                            placeholder={'chai 40, petrol 500 yesterday\nRs.500 debited for Swiggy on 12-08-26'}
                        />
                        {listening && (
                            <span className="absolute right-3 bottom-3 flex items-center gap-2 unit-label text-ink-dim" role="status">
                                <span className="h-1.5 w-1.5 rounded-[1px] bg-accent" aria-hidden="true" />
                                {voice.state === 'starting' ? 'Starting' : voice.state === 'stopping' ? 'Finishing' : 'Listening'}
                            </span>
                        )}
                    </div>

                    {preview && <img src={preview} alt="The photo being read" className="max-h-40 rounded-md border border-line object-contain" />}

                    <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => void toggleVoice()} disabled={!ai.voice || !!busy || voice.state === 'stopping'} className={cn(toolClass, listening && 'border-ink text-ink')} aria-pressed={listening}>
                            <Mic className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            {listening ? 'Stop' : 'Speak'}
                        </button>
                        <button type="button" onClick={() => pickFile(PHOTO_TYPES, f => void readPhoto(f))} disabled={!!busy || listening} className={toolClass}>
                            <Camera className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            Photo
                        </button>
                        <button type="button" onClick={() => pickFile(STATEMENT_TYPES, f => void readStatement(f))} disabled={!!busy || listening} className={toolClass}>
                            <FileSpreadsheet className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            Statement (CSV)
                        </button>
                    </div>

                    {error && <p className="text-label text-danger-ink" role="alert">{error}</p>}
                    {doubted && !busy && (
                        <Button type="button" variant="secondary" size="sm" onClick={() => void readDoubted(doubted)}>Read it anyway</Button>
                    )}
                    {!ai.own && !error && (
                        <p className="text-label text-ink-faint">Photos, and anything Pace can&rsquo;t read by itself, need an AI key in Settings.</p>
                    )}
                </div>
            </Sheet>

            <CaptureReviewSheet
                isOpen={reviewDrafts !== null}
                onClose={added => {
                    const left = reviewDrafts;
                    setReviewDrafts(null);
                    if (!added && left?.length) {
                        addToast('Closed the review.', 'info', { label: 'Open it again', run: () => setReviewDrafts(left) });
                    }
                }}
                initialDrafts={reviewDrafts ?? NO_DRAFTS}
            />
        </>
    );
}
