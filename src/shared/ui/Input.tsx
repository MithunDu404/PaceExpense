import {
    forwardRef,
    type ForwardRefExoticComponent,
    type InputHTMLAttributes,
    type ReactNode,
    type RefAttributes,
    type SelectHTMLAttributes,
    type TextareaHTMLAttributes,
    useState,
} from 'react';
import { ChevronDown, Eye, EyeOff } from 'lucide-react';
import { cn } from '@/shared/lib/cn';

// text-base (16px) below lg is deliberate: iOS Safari auto-zooms the viewport
// when a focused control is under 16px, which visibly distorts the layout on
// every form. Shrink to 14px only at lg, where a pointer is likely.
const fieldBase =
    'w-full rounded-md bg-canvas border border-line text-ink text-base lg:text-sm placeholder:text-ink-faint transition-colors duration-150 hover:border-line-strong focus:border-line-strong disabled:opacity-50';

// 44px below lg is the touch target; 40px with a pointer.
const fieldHeight = 'h-11 lg:h-10';

type InputProps = InputHTMLAttributes<HTMLInputElement> & { leading?: ReactNode };

export const Input: ForwardRefExoticComponent<InputProps & RefAttributes<HTMLInputElement>> = forwardRef(
    function Input({ className, leading, ...rest }, ref) {
        if (leading) {
            return (
                <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint text-sm">
                        {leading}
                    </span>
                    <input ref={ref} className={cn(fieldBase, fieldHeight, 'pl-8 pr-3', className)} {...rest} />
                </div>
            );
        }
        return <input ref={ref} className={cn(fieldBase, fieldHeight, 'px-3', className)} {...rest} />;
    },
);

export const Textarea: ForwardRefExoticComponent<TextareaHTMLAttributes<HTMLTextAreaElement> & RefAttributes<HTMLTextAreaElement>> = forwardRef(
    function Textarea({ className, ...rest }, ref) {
        return <textarea ref={ref} className={cn(fieldBase, 'px-3 py-2 resize-none', className)} {...rest} />;
    },
);

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
    /** Applied to the wrapper (controls width/visibility) rather than the
     * native <select> — the chevron icon lives in the same wrapper, so
     * hiding just the select would otherwise strand a floating icon. */
    className?: string;
};

export const Select: ForwardRefExoticComponent<SelectProps & RefAttributes<HTMLSelectElement>> = forwardRef(
    function Select({ className, children, ...rest }, ref) {
        return (
            <div className={cn('relative', className)}>
                <select ref={ref} className={cn(fieldBase, fieldHeight, 'w-full pl-3 pr-8 appearance-none')} {...rest}>
                    {children}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-faint" aria-hidden="true" />
            </div>
        );
    },
);

/** A password field with a button that shows what was typed. */
export const PasswordInput: ForwardRefExoticComponent<Omit<InputProps, 'type' | 'leading'> & RefAttributes<HTMLInputElement>> = forwardRef(
    function PasswordInput({ className, ...rest }, ref) {
        const [shown, setShown] = useState(false);
        return (
            <div className="relative">
                <input ref={ref} type={shown ? 'text' : 'password'} className={cn(fieldBase, fieldHeight, 'pl-3 pr-11', className)} {...rest} />
                <button
                    type="button"
                    onClick={() => setShown(s => !s)}
                    aria-label={shown ? 'Hide password' : 'Show password'}
                    aria-pressed={shown}
                    className="absolute right-0 top-0 h-full w-11 flex items-center justify-center text-ink-faint hover:text-ink transition-colors"
                >
                    {shown ? <EyeOff className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" /> : <Eye className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />}
                </button>
            </div>
        );
    },
);
