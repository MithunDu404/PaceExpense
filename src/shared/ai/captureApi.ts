import { z } from 'zod';
import { AiError, callEdgeFunction, type AiErrorCode } from '@/shared/ai/edgeFunction';
import type { DraftTransaction } from '@/shared/types/capture';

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

/** Sends raw text to the capture-parse edge function and returns draft
 * transactions. Called only when the local pre-pass (captureParse.ts)
 * couldn't confidently resolve every line on its own. */
export async function parseCaptureTextRemote(rawText: string): Promise<DraftTransaction[]> {
    const { drafts } = await callEdgeFunction('capture-parse', { text: rawText }, responseSchema, 'the AI parser');
    const batch = Date.now();
    return drafts.map((d, index) => ({
        key: `ai-${index}-${batch}`,
        amount: d.amount,
        type: d.type,
        description: d.description,
        categoryId: d.categoryId,
        date: d.dateISO,
        confidence: d.confidence,
        source: 'ai' as const,
        sourceLine: d.sourceLine,
        included: true,
    }));
}
