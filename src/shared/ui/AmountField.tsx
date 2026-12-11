import { type ForwardRefExoticComponent, type InputHTMLAttributes, type RefAttributes, forwardRef } from 'react';
import { useApp } from '@/shared/context/AppContext';
import { Input } from '@/shared/ui/Input';

type AmountFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'inputMode'> & {
    /** Renders larger, for the one hero amount field (TransactionModal). */
    large?: boolean;
};

export const AmountField: ForwardRefExoticComponent<AmountFieldProps & RefAttributes<HTMLInputElement>> = forwardRef(
    function AmountField({ large, className, ...rest }, ref) {
        const { settings } = useApp();
        return (
            <Input
                ref={ref}
                type="number"
                inputMode="decimal"
                step="0.01"
                leading={settings.currencySymbol}
                className={large ? `text-2xl num font-semibold h-14 pl-9 ${className ?? ''}` : className}
                {...rest}
            />
        );
    },
);
