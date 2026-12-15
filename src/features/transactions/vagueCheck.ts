import type { Transaction } from '@/shared/types';
import { decideNoul } from '@/shared/ai/decision';
import { AiError } from '@/shared/ai/errors';

/** At or above this, Gemini Decision's "too vague" counts. */
export const VAGUE_THRESHOLD = 0.6;
const LIMIT = 50;
const AT_ONCE = 4;
export const VAGUE_QUESTION = 'Is this transaction description too vague to know what it was for?';

/** Answers so far this session, by description, so opening Tidy up again
 * doesn't spend the daily limit twice. */
const seen = new Map<string, number>();

/** Asks Gemini Decision about the newest distinct descriptions the pattern
 * check didn't flag (at most 50), four at a time. Returns the ids of entries
 * whose description it calls vague. A quota or key failure stops the rest and
 * comes back in `problem`, with whatever was answered before it. */
export async function vagueByDecision(
    transactions: Transaction[],
    flagged: ReadonlySet<string>,
    { signal, onProgress }: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): Promise<{ ids: Set<string>; problem: string | null }> {
    const descriptions: string[] = [];
    const known = new Set<string>();
    for (const t of transactions) {
        const d = t.description.trim();
        if (flagged.has(t.id) || !d || known.has(d.toLowerCase())) continue;
        known.add(d.toLowerCase());
        descriptions.push(d);
        if (descriptions.length >= LIMIT) break;
    }
    const queue = descriptions.filter(d => !seen.has(d.toLowerCase()));
    let problem: string | null = null;
    let done = descriptions.length - queue.length;
    const worker = async () => {
        for (let d = queue.shift(); d !== undefined && !problem; d = queue.shift()) {
            try {
                const { noul } = await decideNoul(`Transaction description: "${d}"`, VAGUE_QUESTION, signal);
                seen.set(d.toLowerCase(), noul);
            } catch (err) {
                if (signal?.aborted) throw err;
                problem = err instanceof Error ? err.message : String(err);
                if (!(err instanceof AiError)) throw err;
            }
            onProgress?.(++done, descriptions.length);
        }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
    const vague = new Set(descriptions.filter(d => (seen.get(d.toLowerCase()) ?? 0) >= VAGUE_THRESHOLD).map(d => d.toLowerCase()));
    const ids = new Set(transactions.filter(t => !flagged.has(t.id) && vague.has(t.description.trim().toLowerCase())).map(t => t.id));
    return { ids, problem };
}

/** For tests: forget earlier answers. */
export function forgetVagueAnswers(): void {
    seen.clear();
}
