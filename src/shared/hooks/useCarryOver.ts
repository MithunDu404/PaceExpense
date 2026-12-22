import { useState } from 'react';
import { useApp } from '@/shared/context/AppContext';
import { periodLabel, shiftPeriod } from '@/shared/lib/cycle';

/** The month before's monthly budgets, and a way to repeat them in `month`. */
export function useCarryOver(month: string) {
    const { budgets, settings, addBudgets, addToast } = useApp();
    const [copying, setCopying] = useState(false);
    const before = shiftPeriod(month, -1);
    const previous = budgets.filter(b => b.timelineType === 'monthly' && b.month === before);
    const from = settings.cycleStartDay === 1 ? periodLabel(before, 1, 'name') : 'the month before';

    const copy = async () => {
        setCopying(true);
        const saved = await addBudgets(previous.map(b => ({ ...b, id: crypto.randomUUID(), month })));
        setCopying(false);
        if (saved) addToast(`Copied ${previous.length} budget${previous.length === 1 ? '' : 's'} from ${from}`);
    };

    return { previous, from, copy, copying };
}
