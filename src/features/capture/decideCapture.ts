import type { Category, Transaction } from '@/shared/types';
import type { DraftTransaction } from '@/shared/types/capture';
import { decideChoice, decideNoul, imagePart } from '@/shared/ai/decision';

/** A pick below this keeps today's path. */
export const CATEGORY_CONFIDENCE = 0.6;
/** A photo below this isn't read. */
export const RECEIPT_THRESHOLD = 0.3;

/** The user's categories of one type, each described by what they filed
 * under it, since categories carry no description of their own. */
export function categoryCriteria(categories: Category[], transactions: Transaction[], type: 'income' | 'expense'): Record<string, string> {
    const fits = categories.filter(c => c.type === 'both' || c.type === type);
    const examples = new Map<string, string[]>();
    for (const t of transactions) {
        const list = examples.get(t.categoryId) ?? [];
        const d = t.description.trim();
        if (list.length >= 4 || !d || list.some(x => x.toLowerCase() === d.toLowerCase())) continue;
        list.push(d);
        examples.set(t.categoryId, list);
    }
    const criteria: Record<string, string> = {};
    for (const c of fits) {
        if (criteria[c.name]) continue;
        const seen = examples.get(c.id);
        criteria[c.name] = `${type === 'income' ? 'Money received' : 'Spending'} on ${c.name.toLowerCase()}${seen?.length ? `, e.g. ${seen.join(', ')}` : ''}.`;
    }
    return criteria;
}

/** Gemini picks a category for each draft whose only gap was the category,
 * one request each, in parallel. `complete` is true when every such draft
 * got a pick at or above CATEGORY_CONFIDENCE and nothing else was unsure.
 * Failures throw (the caller shows them). */
export async function pickCategories(
    drafts: DraftTransaction[],
    categoryOnly: boolean[],
    ctx: { categories: Category[]; transactions: Transaction[] },
    signal?: AbortSignal,
): Promise<{ drafts: DraftTransaction[]; complete: boolean }> {
    let complete = true;
    const picked = await Promise.all(drafts.map(async (d, i) => {
        if (d.confidence === 'high') return d;
        if (!categoryOnly[i]) {
            complete = false;
            return d;
        }
        const criteria = categoryCriteria(ctx.categories, ctx.transactions, d.type);
        if (Object.keys(criteria).length === 0) {
            complete = false;
            return d;
        }
        const answer = await decideChoice(
            `A ${d.type === 'income' ? 'payment received' : 'payment made'}: "${d.sourceLine || d.description}"`,
            'Which of the person\'s categories does this entry belong in?',
            criteria,
            signal,
        );
        const category = ctx.categories.find(c => c.name === answer.choice && (c.type === 'both' || c.type === d.type));
        if (!category || answer.confidence < CATEGORY_CONFIDENCE) {
            complete = false;
            return d;
        }
        return { ...d, categoryId: category.id, confidence: 'high' as const };
    }));
    return { drafts: picked, complete };
}

/** How likely (0..1) the photo shows a payment worth reading. */
export async function receiptLikelihood(dataUrl: string, signal?: AbortSignal): Promise<number> {
    const { noul } = await decideNoul([imagePart(dataUrl)], 'Is this a receipt, bill or payment screenshot?', signal);
    return noul;
}
