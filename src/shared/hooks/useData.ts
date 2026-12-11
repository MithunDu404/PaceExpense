import { useCallback, useMemo } from 'react';
import { useApp } from '@/shared/context/AppContext';
import type { Transaction } from '@/shared/types';
import { localeForCurrency } from '@/shared/lib/currency';

export function useFormatCurrency() {
    const { settings } = useApp();
    const locale = localeForCurrency(settings.currency);
    return useCallback((amount: number) => {
        return `${settings.currencySymbol}${amount.toLocaleString(locale, { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 })}`;
    }, [settings.currencySymbol, locale]);
}

export function useFilteredTransactions(filters: {
    search?: string;
    type?: string;
    categoryId?: string;
    /** Inclusive 'yyyy-MM-dd' bounds. */
    dateFrom?: string;
    dateTo?: string;
}) {
    const { transactions } = useApp();

    return useMemo(() => {
        const search = filters.search?.toLowerCase();
        return transactions.filter((t: Transaction) => {
            if (search && !t.description.toLowerCase().includes(search) && !t.notes?.toLowerCase().includes(search)) return false;
            if (filters.type && filters.type !== 'all' && t.type !== filters.type) return false;
            if (filters.categoryId && filters.categoryId !== 'all' && t.categoryId !== filters.categoryId) return false;
            const day = t.date.slice(0, 10);
            if (filters.dateFrom && day < filters.dateFrom) return false;
            if (filters.dateTo && day > filters.dateTo) return false;
            return true;
        });
    }, [transactions, filters.search, filters.type, filters.categoryId, filters.dateFrom, filters.dateTo]);
}
