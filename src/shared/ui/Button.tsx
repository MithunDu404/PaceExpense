import { type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/shared/lib/cn';

type ButtonVariant = 'primary' | 'key' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md';

type SharedProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> & {
    variant?: ButtonVariant;
    size?: ButtonSize;
    loading?: boolean;
    className?: string;
    children: ReactNode;
};

/** Icon-only buttons must carry an aria-label — enforced at compile time so
 * an unlabeled icon button (debt A6) simply cannot be written. */
type LabeledButtonProps = SharedProps & { iconOnly?: false };
type IconOnlyButtonProps = SharedProps & { iconOnly: true; 'aria-label': string };

export type ButtonProps = LabeledButtonProps | IconOnlyButtonProps;

const variantClass: Record<ButtonVariant, string> = {
    primary: 'bg-action text-action-ink hover:opacity-90 active:opacity-80 active:scale-[0.98] disabled:bg-well disabled:text-ink-faint disabled:opacity-100',
    /** The capture key: the one orange button, for adding money in or out. */
    key: 'bg-accent text-on-accent shadow-[inset_0_-2px_0_rgb(0_0_0/0.18)] hover:brightness-105 active:scale-[0.97] disabled:bg-well disabled:text-ink-faint disabled:shadow-none disabled:opacity-100',
    secondary: 'bg-surface text-ink border border-line hover:bg-raised hover:border-line-strong active:bg-raised active:scale-[0.98]',
    ghost: 'bg-transparent text-ink-dim hover:bg-surface hover:text-ink active:bg-surface',
    danger: 'bg-danger text-canvas hover:opacity-90 active:opacity-80 active:scale-[0.98]',
};

const sizeClass: Record<ButtonSize, string> = {
    sm: 'h-10 px-3.5 text-label gap-1.5 lg:h-8 lg:px-3',
    md: 'h-11 lg:h-10 px-4 text-sm gap-2',
};

// Icon-only controls get a larger hit area below lg, which is this app's real
// pointer boundary: under it the shell is the touch layout (bottom nav, no
// sidebar) on both phones and tablets, so tablets keep touch-sized targets.
const iconOnlySizeClass: Record<ButtonSize, string> = {
    sm: 'h-10 w-10 lg:h-8 lg:w-8',
    md: 'h-11 w-11 lg:h-10 lg:w-10',
};

export function Button({
    variant = 'secondary',
    size = 'md',
    loading = false,
    iconOnly = false,
    className,
    children,
    disabled,
    ...rest
}: ButtonProps) {
    return (
        <button
            className={cn(
                'inline-flex items-center justify-center rounded-md font-medium transition-[color,background-color,border-color,transform] duration-150 shrink-0',
                'disabled:opacity-50 disabled:pointer-events-none',
                variantClass[variant],
                iconOnly ? iconOnlySizeClass[size] : sizeClass[size],
                className,
            )}
            disabled={disabled || loading}
            aria-busy={loading || undefined}
            {...rest}
        >
            {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {iconOnly ? (loading ? null : children) : children}
        </button>
    );
}
