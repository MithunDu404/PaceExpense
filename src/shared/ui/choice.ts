import { cn } from '@/shared/lib/cn';

/** The look of a tappable option in a form (a category, a day, a preset): a hairline
 * outline that turns into an ink ring when chosen. */
export function choiceClass(selected: boolean) {
    return cn(
        'inline-flex items-center gap-2 h-11 lg:h-9 px-3 rounded-md border text-label whitespace-nowrap transition-[color,border-color,transform] duration-150 active:scale-[0.97]',
        selected ? 'border-ink ring-1 ring-inset ring-ink text-ink font-medium' : 'border-line text-ink-dim hover:text-ink hover:border-line-strong',
    );
}
