import { type ForwardRefExoticComponent, type InputHTMLAttributes, type RefAttributes, forwardRef } from 'react';
import { Input } from '@/shared/ui/Input';

type DateFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>;

export const DateField: ForwardRefExoticComponent<DateFieldProps & RefAttributes<HTMLInputElement>> = forwardRef(
    function DateField(props, ref) {
        return <Input ref={ref} type="date" {...props} />;
    },
);
