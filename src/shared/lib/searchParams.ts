/** URL search params some pages read, so links can open them pre-filtered
 * (Insights → Spend for one category and month, Home → last month's wrap). */
export interface SpendSearch {
    category?: string;
    month?: string;
}

export interface InsightsSearch {
    month?: string;
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined);
const month = (value: unknown) => (typeof value === 'string' && MONTH.test(value) ? value : undefined);

export function spendSearch(search: Record<string, unknown>): SpendSearch {
    return { category: text(search.category), month: month(search.month) };
}

export function insightsSearch(search: Record<string, unknown>): InsightsSearch {
    return { month: month(search.month) };
}
