import type { Ref } from 'react';
import { useApp } from '@/shared/context/AppContext';
import { cn } from '@/shared/lib/cn';
import { formatMoneyParts } from '@/shared/lib/currency';
import { Input } from '@/shared/ui/Input';

interface AmountFieldProps {
    id: string;
    ref?: Ref<HTMLInputElement>;
    /** What is typed, kept as text so it can be cleared and half-written. */
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    autoFocus?: boolean;
    required?: boolean;
    /** The form's hero figure: large, with no box (TransactionModal). */
    large?: boolean;
    /** Colours a large figure as income. */
    income?: boolean;
    className?: string;
}

/** Digits with at most one point and two decimals, or null when it can't be an amount. */
function clean(typed: string, decimalComma: boolean): string | null {
    const text = decimalComma && typed.includes(',') ? typed.replace(/[.\s]/g, '').replace(',', '.') : typed.replace(/[,\s]/g, '');
    return /^\d{0,10}(\.\d{0,2})?$/.test(text) ? text : null;
}

/** A text field on purpose: type=number changes the amount when the mouse
 * wheel moves over it, and hides what was typed when it can't read it. */
export function AmountField({ value, onChange, large, income, className, placeholder = '0', ...rest }: AmountFieldProps) {
    const { settings } = useApp();
    const decimalComma = formatMoneyParts(0.5, settings.currency).fraction.startsWith(',');
    const change = (typed: string) => {
        const next = clean(typed, decimalComma);
        if (next !== null) onChange(next);
    };
    if (large) {
        return (
            <label className={cn('flex items-baseline gap-1 border-b border-line-strong has-[:focus]:border-ink pb-1 transition-colors', className)}>
                <span className={cn('text-[clamp(1.5rem,7vw,2rem)] leading-none', value ? (income ? 'text-income-ink' : 'text-ink-dim') : 'text-ink-faint')}>
                    {income && value ? '+' : ''}{settings.currencySymbol}
                </span>
                <input
                    {...rest}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    enterKeyHint="next"
                    placeholder={placeholder}
                    pattern={rest.required ? '.*[1-9].*' : undefined}
                    title={rest.required ? 'More than zero' : undefined}
                    value={value}
                    onChange={e => change(e.target.value)}
                    className={cn(
                        'num min-w-0 flex-1 bg-transparent text-[clamp(2.5rem,12vw,3.25rem)] leading-none font-medium tracking-[-0.04em] placeholder:text-ink-faint focus-visible:outline-none',
                        income ? 'text-income-ink' : 'text-ink',
                    )}
                />
            </label>
        );
    }
    return (
        <Input
            {...rest}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder={placeholder}
            pattern={rest.required ? '.*[1-9].*' : undefined}
            title={rest.required ? 'More than zero' : undefined}
            leading={settings.currencySymbol}
            value={value}
            onChange={e => change(e.target.value)}
            className={cn('num', settings.currencySymbol.length > 1 && 'pl-10', className)}
        />
    );
}
