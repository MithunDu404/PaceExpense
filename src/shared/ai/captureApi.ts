import { z } from 'zod';
import { AiError, callEdgeFunction, type AiErrorCode } from '@/shared/ai/edgeFunction';
import type { RawDraft } from '@/shared/types/capture';

export { AiError as CaptureError };
export type CaptureErrorCode = AiErrorCode;

const responseSchema = z.object({
    drafts: z.array(z.object({
        amount: z.number().positive(),
        type: z.enum(['income', 'expense']),
        description: z.string(),
        dateISO: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        categoryId: z.string().nullable(),
        confidence: z.enum(['high', 'low']),
        sourceLine: z.string(),
    })),
});

/** Sends raw text to the capture-parse edge function. Called only when the
 * local pre-pass (captureParse.ts) couldn't confidently resolve every line on
 * its own; the caller checks the drafts before showing them. */
export async function parseCaptureTextRemote(rawText: string): Promise<RawDraft[]> {
    return (await callEdgeFunction('capture-parse', { text: rawText }, responseSchema, 'the AI parser')).drafts;
}
