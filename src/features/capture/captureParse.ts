import { format, subDays } from 'date-fns';
import type { Transaction, Category } from '@/shared/types';
import type { DraftTransaction } from '@/shared/types/capture';

export interface LocalParseResult {
    drafts: DraftTransaction[];
    allHighConfidence: boolean;
}

const INCOME_KEYWORDS = ['credited', 'received', 'refund', 'cashback', 'salary', 'deposited', 'income'];
const EXPENSE_KEYWORDS = ['debited', 'spent', 'paid', 'purchase', 'payment', 'withdrawn'];
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export function normalizeWords(text: string): string[] {
    return text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2 && !/^\d+$/.test(w));
}

function extractAmount(line: string): number | null {
    const currencyMatch = line.match(/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i);
    if (currencyMatch) {
        const value = parseFloat(currencyMatch[1].replace(/,/g, ''));
        return Number.isFinite(value) && value > 0 ? value : null;
    }
    const bareMatch = line.match(/\b(\d{2,}(?:,\d{3})*(?:\.\d{1,2})?)\b/);
    if (bareMatch) {
        const value = parseFloat(bareMatch[1].replace(/,/g, ''));
        return Number.isFinite(value) && value > 0 ? value : null;
    }
    return null;
}

function extractDate(line: string, today: Date): { date: string; matched: boolean } {
    const lowered = line.toLowerCase();
    if (/\btoday\b/.test(lowered)) return { date: format(today, 'yyyy-MM-dd'), matched: true };
    if (/\byesterday\b/.test(lowered)) return { date: format(subDays(today, 1), 'yyyy-MM-dd'), matched: true };

    const daysAgoMatch = lowered.match(/(\d+)\s+days?\s+ago/);
    if (daysAgoMatch) {
        return { date: format(subDays(today, parseInt(daysAgoMatch[1], 10)), 'yyyy-MM-dd'), matched: true };
    }

    for (let i = 0; i < WEEKDAYS.length; i++) {
        if (lowered.includes(WEEKDAYS[i])) {
            const todayDow = today.getDay();
            let diff = todayDow - i;
            if (diff <= 0) diff += 7;
            return { date: format(subDays(today, diff), 'yyyy-MM-dd'), matched: true };
        }
    }

    const numericMatch = line.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/);
    if (numericMatch) {
        const day = parseInt(numericMatch[1], 10);
        const month = parseInt(numericMatch[2], 10);
        let year = parseInt(numericMatch[3], 10);
        if (year < 100) year += 2000;
        if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
            const parsedDate = new Date(year, month - 1, day);
            return { date: format(parsedDate, 'yyyy-MM-dd'), matched: true };
        }
    }

    return { date: format(today, 'yyyy-MM-dd'), matched: false };
}

function extractType(line: string): 'income' | 'expense' {
    const lowered = line.toLowerCase();
    if (INCOME_KEYWORDS.some((kw) => lowered.includes(kw))) return 'income';
    if (EXPENSE_KEYWORDS.some((kw) => lowered.includes(kw))) return 'expense';
    return 'expense';
}

interface CategoryHistory {
    categories: Category[];
    transactions: Transaction[];
}

/** Resolves a category deterministically: an exact category-name mention
 * wins outright; otherwise a frequency map built from the user's own past
 * transaction descriptions (per category) is scored against the line's
 * words. A weak/incidental overlap is reported as unconfident so the caller
 * falls back to the AI parser instead of guessing. */
function resolveCategory(line: string, { categories, transactions }: CategoryHistory): { categoryId: string | null; confident: boolean } {
    const lineWords = new Set(normalizeWords(line));
    if (lineWords.size === 0) return { categoryId: null, confident: false };

    for (const cat of categories) {
        const catWords = normalizeWords(cat.name);
        if (catWords.length > 0 && catWords.every((w) => lineWords.has(w))) {
            return { categoryId: cat.id, confident: true };
        }
    }

    const wordsByCategory = new Map<string, Map<string, number>>();
    for (const t of transactions) {
        const words = normalizeWords(t.description);
        if (words.length === 0) continue;
        const bucket = wordsByCategory.get(t.categoryId) ?? new Map<string, number>();
        for (const w of words) bucket.set(w, (bucket.get(w) ?? 0) + 1);
        wordsByCategory.set(t.categoryId, bucket);
    }

    let bestCategoryId: string | null = null;
    let bestScore = 0;
    for (const [categoryId, wordCounts] of wordsByCategory) {
        let score = 0;
        for (const w of lineWords) {
            const count = wordCounts.get(w);
            if (count) score += count;
        }
        if (score > bestScore) {
            bestScore = score;
            bestCategoryId = categoryId;
        }
    }

    if (bestCategoryId && bestScore >= 2) {
        return { categoryId: bestCategoryId, confident: true };
    }
    return { categoryId: bestCategoryId, confident: false };
}

/** Client-side, zero-cost first pass over pasted/typed text. If every line
 * resolves with high confidence, the caller should skip the AI parser
 * entirely — this is what makes routine, repeat-merchant capture free and
 * instant instead of an API round trip every time. */
export function parseCaptureTextLocally(rawText: string, history: CategoryHistory): LocalParseResult {
    const lines = rawText
        .split(/\n+/)
        .map((l) => l.trim())
        .filter(Boolean);

    if (lines.length === 0) {
        return { drafts: [], allHighConfidence: false };
    }

    const today = new Date();
    const drafts: DraftTransaction[] = lines.map((line, index) => {
        const amount = extractAmount(line);
        const { date, matched: dateMatched } = extractDate(line, today);
        const type = extractType(line);
        const { categoryId, confident: categoryConfident } = resolveCategory(line, history);

        const highConfidence = amount !== null && dateMatched && categoryConfident;

        return {
            key: `local-${index}-${Date.now()}`,
            amount: amount ?? 0,
            type,
            description: line.slice(0, 120),
            categoryId,
            date,
            confidence: highConfidence ? 'high' : 'low',
            source: 'local',
            sourceLine: line,
            included: true,
        };
    });

    const allHighConfidence = drafts.length > 0 && drafts.every((d) => d.confidence === 'high' && d.amount > 0);
    return { drafts, allHighConfidence };
}
