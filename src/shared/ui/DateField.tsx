import { type ForwardRefExoticComponent, type InputHTMLAttributes, type RefAttributes, forwardRef } from 'react';
import { CalendarDays } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { Input } from '@/shared/ui/Input';
import { dayKey, dayNumber } from '@/shared/lib/days';
import { cn } from '@/shared/lib/cn';
import { useToday } from '@/shared/hooks/useToday';

type DateFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>;

export const DateField: ForwardRefExoticComponent<DateFieldProps & RefAttributes<HTMLInputElement>> = forwardRef(
    function DateField(props, ref) {
        return <Input ref={ref} type="date" {...props} />;
    },
);

/** A day as words ("Today", "Yesterday", "13 Dec") that opens the device's own
 * date picker, for forms where the day is nearly always today. */
export function DayButton({ value, onChange, className }: { value: string; onChange: (day: string) => void; className?: string }) {
    const ago = dayNumber(dayKey(useToday())) - dayNumber(value);
    const label = ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : format(parseISO(value), 'd MMM');
    return (
        <label className={cn('relative inline-flex h-10 items-center gap-1.5 px-3 rounded-md border border-line bg-canvas text-ink text-base lg:text-sm has-[:focus-visible]:border-line-strong', className)}>
            <CalendarDays className="w-4 h-4 text-ink-faint" strokeWidth={1.5} aria-hidden="true" />
            {label}
            <input
                type="date"
                aria-label={`Date: ${label}`}
                value={value}
                onChange={e => onChange(e.target.value)}
                onClick={e => e.currentTarget.showPicker?.()}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
        </label>
    );
}
