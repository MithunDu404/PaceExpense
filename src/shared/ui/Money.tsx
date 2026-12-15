import { useApp } from '@/shared/context/AppContext';
import { formatMoneyParts } from '@/shared/lib/currency';
import { cn } from '@/shared/lib/cn';

interface MoneyProps {
    amount: number;
    /** Renders a privacy mask instead of the value. The one place masking happens;
     * the global "hide amounts" switch masks every figure too. */
    masked?: boolean;
    /** Shows "+" for positives (negatives always carry U+2212) and colours income. */
    signed?: boolean;
    /** income colours the figure green; expense and neutral stay ink. */
    tone?: 'income' | 'expense' | 'neutral';
    /** hero recesses the symbol and minor units for display-size figures. */
    variant?: 'inline' | 'hero';
    /** Drops ".00" on whole amounts (the default); false keeps it, for an amount being typed. */
    trimZero?: boolean;
    className?: string;
}

/** Locale-correct amount: grouping in the currency's locale, a true minus,
 * tabular lining numerals, and masking. */
export function Money({ amount, masked = false, signed = false, tone = 'neutral', variant = 'inline', trimZero = true, className }: MoneyProps) {
    const { settings, amountsHidden } = useApp();

    if (masked || amountsHidden) {
        return (
            <span className={cn('num tracking-wide', className)} aria-label="Hidden amount">
                ••••
            </span>
        );
    }

    const parts = formatMoneyParts(amount, settings.currency, { signed, trimZero });
    const income = tone === 'income' || (signed && tone === 'neutral' && amount > 0);

    return (
        <span className={cn('num whitespace-nowrap', variant === 'inline' && 'fig-inline', income && 'text-income-ink', className)}>
            {parts.sign && <span>{parts.sign}</span>}
            <span className="fig-sym">{settings.currencySymbol || parts.symbol}</span>
            {parts.whole}
            {parts.fraction && <span className="fig-frac">{parts.fraction}</span>}
        </span>
    );
}
