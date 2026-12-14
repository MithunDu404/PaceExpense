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
    /** Renders larger, for the one hero amount field (TransactionModal). */
    large?: boolean;
    className?: string;
}

/** Digits with at most one point and two decimals, or null when it can't be an amount. */
function clean(typed: string, decimalComma: boolean): string | null {
    const text = decimalComma && typed.includes(',') ? typed.replace(/[.\s]/g, '').replace(',', '.') : typed.replace(/[,\s]/g, '');
    return /^\d{0,10}(\.\d{0,2})?$/.test(text) ? text : null;
}

/** A text field on purpose: type=number changes the amount when the mouse
 * wheel moves over it, and hides what was typed when it can't read it. */
export function AmountField({ value, onChange, large, className, placeholder = '0', ...rest }: AmountFieldProps) {
    const { settings } = useApp();
    const decimalComma = formatMoneyParts(0.5, settings.currency).fraction.startsWith(',');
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
            onChange={e => {
                const next = clean(e.target.value, decimalComma);
                if (next !== null) onChange(next);
            }}
            className={cn('num', settings.currencySymbol.length > 1 && 'pl-10', large && 'text-title-lg! font-semibold h-14 pl-10', className)}
        />
    );
}
