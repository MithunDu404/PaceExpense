import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { cn } from '@/shared/lib/cn';

interface SegmentedOption<T extends string> {
    value: T;
    label: string;
    icon?: ReactNode;
}

interface SegmentedProps<T extends string> {
    options: SegmentedOption<T>[];
    value: T;
    onChange: (value: T) => void;
    'aria-label': string;
    size?: 'sm' | 'md';
    /** `pills` (default): bare labels, the chosen one sitting on a soft ink
     * pill that slides between them; for settings and filters. `tabs`: bare
     * labels over a sliding ink underline, for switching what a whole page or
     * sheet shows. Neither draws a box or a track. */
    variant?: 'pills' | 'tabs';
    /** Stretch to the container width and give every segment an identical
     * share of it. Without this the group sizes to its content, so a w-full
     * wrapper leaves the segments uneven with dead space after the last one. */
    fill?: boolean;
    className?: string;
}

/** A real radiogroup with one marker (a thumb, or an underline for tabs) that
 * slides to the chosen segment. The marker is positioned from the DOM, so
 * labels of any length (and any fill mode) line up without fixed widths. */
export function Segmented<T extends string>({
    options,
    value,
    onChange,
    size = 'md',
    variant = 'pills',
    fill = false,
    className,
    ...rest
}: SegmentedProps<T>) {
    const groupRef = useRef<HTMLDivElement>(null);
    const thumbRef = useRef<HTMLSpanElement>(null);
    const segmentRefs = useRef<(HTMLButtonElement | null)[]>([]);
    const index = Math.max(0, options.findIndex(o => o.value === value));
    const tabs = variant === 'tabs';

    useLayoutEffect(() => {
        const group = groupRef.current;
        const thumb = thumbRef.current;
        if (!group || !thumb) return;
        const place = () => {
            const segment = segmentRefs.current[index];
            if (!segment) return;
            thumb.style.width = `${segment.offsetWidth}px`;
            thumb.style.transform = `translateX(${segment.offsetLeft}px)`;
            thumb.style.opacity = '1';
        };
        place();
        // Slide only after the first placement, so the thumb doesn't fly in from 0 on mount.
        const raf = requestAnimationFrame(() => thumb.classList.add('transition-[transform,width]'));
        const observer = new ResizeObserver(place);
        observer.observe(group);
        return () => {
            cancelAnimationFrame(raf);
            observer.disconnect();
        };
    }, [index, options.length]);

    const onKeyDown = (e: React.KeyboardEvent) => {
        const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const next = (index + step + options.length) % options.length;
        onChange(options[next].value);
        segmentRefs.current[next]?.focus();
    };

    return (
        <div
            ref={groupRef}
            role="radiogroup"
            aria-label={rest['aria-label']}
            onKeyDown={onKeyDown}
            className={cn(
                'relative items-center',
                tabs ? (fill ? 'border-b border-line' : 'gap-5') : 'gap-1',
                fill ? 'flex w-full' : 'inline-flex max-w-full overflow-x-auto',
                className,
            )}
        >
            <span
                ref={thumbRef}
                aria-hidden="true"
                className={cn(
                    'absolute left-0 opacity-0 duration-200 ease-[var(--ease-pace)]',
                    tabs
                        ? cn('h-0.5 rounded-[1px] bg-ink', fill ? '-bottom-px' : 'bottom-0')
                        : 'inset-y-0 rounded-full bg-ink/10',
                )}
            />
            {options.map((opt, i) => {
                const active = i === index;
                return (
                    <button
                        key={opt.value}
                        ref={el => { segmentRefs.current[i] = el; }}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        tabIndex={active ? 0 : -1}
                        onClick={() => onChange(opt.value)}
                        className={cn(
                            'relative z-10 inline-flex items-center justify-center gap-1.5 font-medium whitespace-nowrap transition-colors duration-150',
                            fill && 'flex-1 basis-0 min-w-0',
                            tabs
                                ? cn(size === 'sm' ? 'h-10 text-body' : 'h-11 text-title', fill ? 'px-3' : 'px-0')
                                // Touch-sized below lg; compact only where a mouse is likely.
                                : cn('rounded-full', size === 'sm' ? 'h-9 px-3.5 text-label lg:h-7 lg:px-3' : 'h-10 px-4 text-label lg:h-8 lg:px-3.5'),
                            active ? 'text-ink' : tabs ? 'text-ink-faint hover:text-ink-dim' : 'text-ink-faint hover:text-ink',
                        )}
                    >
                        {opt.icon}
                        {opt.label}
                    </button>
                );
            })}
        </div>
    );
}
