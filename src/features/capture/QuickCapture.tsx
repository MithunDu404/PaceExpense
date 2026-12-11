import { useState } from 'react';
import { useApp } from '@/shared/context/AppContext';
import { parseCaptureTextLocally } from '@/features/capture/captureParse';
import { parseCaptureTextRemote, CaptureError } from '@ai-impl';
import { FEATURES } from '@/shared/lib/mode';
import type { DraftTransaction } from '@/shared/types/capture';
import { CaptureReviewSheet } from '@/features/capture/CaptureReviewSheet';
import { Sheet } from '@/shared/ui/Sheet';
import { Button } from '@/shared/ui/Button';
import { Textarea } from '@/shared/ui/Input';

/** Fast-path transaction entry: type or paste free text (or a bank/UPI SMS,
 * one or many lines) instead of filling the six-field form. A client-side
 * pass tries to resolve amount/date/category for free first — the AI parser
 * (capture-parse) only runs when that pass can't confidently resolve every
 * line on its own. Either way, nothing is saved until the review sheet is
 * confirmed. */
export function QuickCapture({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
    const { categories, transactions, addToast } = useApp();
    const [text, setText] = useState('');
    const [parsing, setParsing] = useState(false);
    const [reviewDrafts, setReviewDrafts] = useState<DraftTransaction[] | null>(null);

    const handleParse = async () => {
        const trimmed = text.trim();
        if (!trimmed || parsing) return;

        const local = parseCaptureTextLocally(trimmed, { categories, transactions });
        if (local.allHighConfidence) {
            setReviewDrafts(local.drafts);
            onClose();
            setText('');
            return;
        }

        if (!FEATURES.ai) {
            if (local.drafts.length > 0) {
                setReviewDrafts(local.drafts);
                onClose();
                setText('');
            } else {
                addToast("Couldn't find a transaction in that text — try adding it manually.", 'info');
            }
            return;
        }

        setParsing(true);
        try {
            const drafts = await parseCaptureTextRemote(trimmed);
            if (drafts.length === 0) {
                addToast("Couldn't find a transaction in that text — try adding it manually.", 'info');
                return;
            }
            setReviewDrafts(drafts);
            onClose();
            setText('');
        } catch (err) {
            const message = err instanceof CaptureError ? err.message : 'Could not parse that text right now.';
            addToast(message, 'error');
        } finally {
            setParsing(false);
        }
    };

    return (
        <>
            <Sheet
                isOpen={isOpen}
                onClose={() => { if (!parsing) onClose(); }}
                title="Paste a message"
                footer={
                    <Button type="button" variant="primary" onClick={handleParse} loading={parsing} disabled={!text.trim()} className="w-full">
                        {parsing ? 'Reading…' : 'Read it'}
                    </Button>
                }
            >
                <div className="px-5 py-4 space-y-2">
                    <p className="text-label text-ink-faint">
                        A bank or UPI SMS, or plain words like &ldquo;chai 40 yesterday&rdquo;. Several lines add several entries; you check them before anything is saved.
                    </p>
                    <Textarea
                        aria-label="Message"
                        rows={5}
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        placeholder={'Rs.500 debited for Swiggy on 12-08-26\nchai 40 yesterday'}
                    />
                </div>
            </Sheet>

            <CaptureReviewSheet
                isOpen={reviewDrafts !== null}
                onClose={() => setReviewDrafts(null)}
                initialDrafts={reviewDrafts ?? []}
            />
        </>
    );
}
