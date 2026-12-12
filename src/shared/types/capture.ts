export type DraftConfidence = 'high' | 'low';
export type DraftSource = 'local' | 'ai';

export interface DraftTransaction {
    /** Client-only key for list rendering/editing — not a transaction id. */
    key: string;
    amount: number;
    type: 'income' | 'expense';
    description: string;
    categoryId: string | null;
    date: string; // yyyy-MM-dd
    /** Manual budget override — undefined means "auto-detect from category". */
    budgetId?: string;
    confidence: DraftConfidence;
    source: DraftSource;
    sourceLine?: string;
    /** From a bank statement, whose wording rarely matches what was typed by hand. */
    statement?: boolean;
    isDuplicate?: boolean;
    /** Whether this draft is selected for import in the review sheet. */
    included: boolean;
}
