import { useCallback, useMemo } from 'react';
import { useApp } from '@/shared/context/AppContext';
import type { Transaction } from '@/shared/types';
import { formatMoneyParts } from '@/shared/lib/currency';

/** Amounts as plain text, masked like <Money> while amounts are hidden.
 * `always` is for figures the user has to see: what they are typing, or a change to approve. */
export function useFormatCurrency({ always = false }: { always?: boolean } = {}) {
    const { settings, amountsHidden } = useApp();
    const { currency, currencySymbol } = settings;
    const masked = amountsHidden && !always;
    return useCallback((amount: number) => {
        if (masked) return '••••';
        const { sign, whole, fraction } = formatMoneyParts(amount, currency, { trimZero: true });
        return `${sign}${currencySymbol}${whole}${fraction}`;
    }, [currency, currencySymbol, masked]);
}

// What search looks at, kept per entry: joining it up again for every key typed is what made search slow.
const searchTexts = new WeakMap<Transaction, { category: string | undefined; text: string }>();

function searchText(t: Transaction, category: string | undefined): string {
    const known = searchTexts.get(t);
    if (known && known.category === category) return known.text;
    const text = [t.description, t.notes, category, ...(t.tags ?? [])].join(' ').toLowerCase();
    searchTexts.set(t, { category, text });
    return text;
}

export function useFilteredTransactions(filters: {
    search?: string;
    type?: string;
    categoryId?: string;
    /** Inclusive 'yyyy-MM-dd' bounds. */
    dateFrom?: string;
    dateTo?: string;
}) {
    const { transactions, categories } = useApp();

    return useMemo(() => {
        const names = new Map(categories.map(c => [c.id, c.name]));
        const words = (filters.search ?? '').toLowerCase().split(/\s+/).filter(Boolean);
        return transactions.filter((t: Transaction) => {
            if (words.length > 0) {
                const text = searchText(t, names.get(t.categoryId));
                const amount = String(t.amount);
                if (!words.every(w => text.includes(w) || amount.startsWith(w.replace(/,/g, '')))) return false;
            }
            if (filters.type && filters.type !== 'all' && t.type !== filters.type) return false;
            if (filters.categoryId && filters.categoryId !== 'all' && t.categoryId !== filters.categoryId) return false;
            const day = t.date.slice(0, 10);
            if (filters.dateFrom && day < filters.dateFrom) return false;
            if (filters.dateTo && day > filters.dateTo) return false;
            return true;
        });
    }, [transactions, categories, filters.search, filters.type, filters.categoryId, filters.dateFrom, filters.dateTo]);
}
