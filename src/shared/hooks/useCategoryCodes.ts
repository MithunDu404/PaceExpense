import { useMemo } from 'react';
import { useApp } from '@/shared/context/AppContext';
import { categoryCodes } from '@/shared/lib/categoryCode';

/** Two-letter code per category id, stable for the user's category order. */
export function useCategoryCodes(): Map<string, string> {
    const { categories } = useApp();
    return useMemo(() => categoryCodes(categories), [categories]);
}
