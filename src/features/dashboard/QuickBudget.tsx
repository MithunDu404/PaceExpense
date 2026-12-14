import { useMemo, useState, type FormEvent } from 'react';
import { useApp } from '@/shared/context/AppContext';
import { useCarryOver } from '@/shared/hooks/useCarryOver';
import { AmountField } from '@/shared/ui/AmountField';
import { Button } from '@/shared/ui/Button';
import { useFormatCurrency } from '@/shared/hooks/useData';
import { typicalSpend } from '@/shared/lib/patterns';

/** First-run (and every new month) setup: one amount makes an "Everyday
 * spending" budget over every expense category, or last month's budgets carry over. */
export function QuickBudget({ month, onAdvanced }: { month: string; onAdvanced: () => void }) {
    const { categories, transactions, saveBudget, settings } = useApp();
    const fmt = useFormatCurrency();
    const [amount, setAmount] = useState('');
    const [saving, setSaving] = useState(false);
    const spendingIds = useMemo(() => categories.filter(c => c.type !== 'income').map(c => c.id), [categories]);
    const usual = useMemo(
        () => typicalSpend(transactions, spendingIds, month, settings.cycleStartDay),
        [transactions, spendingIds, month, settings.cycleStartDay],
    );

    const carryOver = useCarryOver(month);
    const { previous, from } = carryOver;

    const create = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const value = parseFloat(amount);
        if (!(value > 0)) return;
        setSaving(true);
        await saveBudget({
            id: crypto.randomUUID(),
            name: 'Everyday spending',
            amount: value,
            categoryIds: spendingIds,
            month,
            timelineType: 'monthly',
        });
        setSaving(false);
    };

    return (
        <div className="mt-4 border-l-2 border-accent pl-4 space-y-3" aria-label="Set up a budget" role="group">
            {previous.length > 0 ? (
                <>
                    <p className="text-body text-ink-dim">
                        {previous.length} budget{previous.length === 1 ? '' : 's'} from {from} can carry over to this month.
                    </p>
                    <div className="flex flex-wrap gap-2">
                        <Button variant="primary" onClick={() => void carryOver.copy()} loading={carryOver.copying}>
                            {previous.length === 1 ? 'Copy it' : 'Copy them'}
                        </Button>
                        <Button variant="ghost" onClick={onAdvanced}>Set up differently</Button>
                    </div>
                </>
            ) : (
                <form onSubmit={create} className="space-y-3">
                    <label htmlFor="quick-budget" className="block text-body text-ink-dim">
                        How much do you want to spend this month? Pace turns it into a daily amount.
                    </label>
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 max-w-sm">
                        <AmountField id="quick-budget" placeholder={usual ? String(usual.typical) : '20000'} value={amount} onChange={setAmount} />
                        <Button type="submit" variant="primary" loading={saving} disabled={!(parseFloat(amount) > 0)}>Set budget</Button>
                    </div>
                    {usual && Number(amount) !== usual.typical && (
                        <p className="text-label text-ink-faint">
                            You've spent about <span className="text-ink-dim num">{fmt(usual.typical)}</span> a month lately.{' '}
                            <button type="button" onClick={() => setAmount(String(usual.typical))} className="text-ink underline underline-offset-4 decoration-line-strong hover:decoration-ink">
                                Use {fmt(usual.typical)}
                            </button>
                        </p>
                    )}
                    <p className="text-label text-ink-faint">
                        It covers every expense category; split it into smaller budgets later in{' '}
                        <button type="button" onClick={onAdvanced} className="text-ink-dim underline underline-offset-4 decoration-line-strong hover:decoration-ink">Plan</button>.
                    </p>
                </form>
            )}
        </div>
    );
}
