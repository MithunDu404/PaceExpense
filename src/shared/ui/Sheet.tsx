import { type PointerEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { usePresence } from '@/shared/hooks/usePresence';
import { useKeyboardInset } from '@/shared/hooks/useKeyboardInset';

interface SheetProps {
    isOpen: boolean;
    onClose: () => void;
    title: string;
    /** Replaces the visible title (e.g. with tabs); `title` still names the dialog. */
    heading?: ReactNode;
    children: ReactNode;
    /** Sticky action bar pinned to the bottom (never scrolls away). */
    footer?: ReactNode;
    maxWidth?: string;
}

/** Matches --dur-slow, the exit animation's length in index.css. */
const EXIT_MS = 240;

const FOCUSABLE_SELECTOR =
    'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The one modal/bottom-sheet primitive for the whole app: focus trap, focus
 * restore on close, Escape to close, backdrop click to close, and full
 * dialog semantics. Everything that used to hand-roll a modal moves here. */
export function Sheet({ isOpen, onClose, title, heading, children, footer, maxWidth = 'max-w-lg' }: SheetProps) {
    const panelRef = useRef<HTMLDivElement>(null);
    const backdropRef = useRef<HTMLDivElement>(null);
    const { mounted, closing } = usePresence(isOpen, EXIT_MS);
    const keyboard = useKeyboardInset(isOpen);
    const [draggedOut, setDraggedOut] = useState(false);
    const [openSeen, setOpenSeen] = useState(isOpen);
    if (isOpen !== openSeen) {
        setOpenSeen(isOpen);
        if (isOpen) setDraggedOut(false);
    }
    const previouslyFocused = useRef<HTMLElement | null>(null);
    const titleId = useId();
    const drag = useRef<{ y: number; t: number; dy: number } | null>(null);
    // Callers usually clear what the sheet shows as they close it; the exit
    // animation keeps showing the last open content instead of an empty form.
    const lastOpen = useRef({ title, heading, children, footer });
    useEffect(() => {
        if (isOpen) lastOpen.current = { title, heading, children, footer };
    });

    // Drag the grabber or title bar down to dismiss: past a third of the panel,
    // or a quick flick, slides it away; anything less springs back.
    const onDragStart = (e: PointerEvent<HTMLDivElement>) => {
        if (e.pointerType === 'mouse' || (e.target as Element).closest('button')) return;
        drag.current = { y: e.clientY, t: e.timeStamp, dy: 0 };
        e.currentTarget.setPointerCapture(e.pointerId);
        if (panelRef.current) panelRef.current.style.transition = 'none';
        if (backdropRef.current) backdropRef.current.style.transition = 'none';
    };
    const onDragMove = (e: PointerEvent<HTMLDivElement>) => {
        const panel = panelRef.current;
        if (!drag.current || !panel) return;
        drag.current.dy = Math.max(0, e.clientY - drag.current.y);
        panel.style.transform = `translateY(${drag.current.dy}px)`;
        if (backdropRef.current) backdropRef.current.style.opacity = String(1 - Math.min(1, drag.current.dy / panel.offsetHeight) * 0.8);
    };
    const onDragEnd = (e: PointerEvent<HTMLDivElement>) => {
        const panel = panelRef.current;
        const d = drag.current;
        drag.current = null;
        if (!d || !panel) return;
        const velocity = d.dy / Math.max(1, e.timeStamp - d.t);
        const dismiss = d.dy > panel.offsetHeight / 3 || (velocity > 0.6 && d.dy > 24);
        panel.style.transition = 'transform var(--dur-slow) var(--ease-sheet)';
        panel.style.transform = dismiss ? 'translateY(100%)' : '';
        const backdrop = backdropRef.current;
        if (backdrop) {
            backdrop.style.transition = 'opacity var(--dur-slow) linear';
            backdrop.style.opacity = dismiss ? '0' : '';
        }
        if (dismiss) {
            setDraggedOut(true);
            onClose();
        }
    };
    const dragHandlers = { onPointerDown: onDragStart, onPointerMove: onDragMove, onPointerUp: onDragEnd, onPointerCancel: onDragEnd };

    useEffect(() => {
        const focused = document.activeElement;
        if (keyboard.inset && focused instanceof HTMLElement && panelRef.current?.contains(focused)) {
            focused.scrollIntoView({ block: 'nearest' });
        }
    }, [keyboard.inset]);

    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [isOpen, onClose]);

    useEffect(() => {
        if (!isOpen) return;
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = prev;
        };
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen) return;
        previouslyFocused.current = document.activeElement as HTMLElement | null;
        const panel = panelRef.current;
        // Reopened mid-exit: drop whatever a drag left on the panel and backdrop.
        for (const el of [panel, backdropRef.current]) el?.removeAttribute('style');

        const focusables = () =>
            panel
                ? Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(el => el.offsetParent !== null)
                : [];

        // Focus the dialog itself: screen readers announce its title, Tab reaches the
        // first control, and no focus ring lands on the close button on open.
        const raf = requestAnimationFrame(() => panel?.focus());

        const onKeydown = (e: KeyboardEvent) => {
            if (e.key !== 'Tab') return;
            const els = focusables();
            if (els.length === 0) {
                e.preventDefault();
                return;
            }
            const first = els[0];
            const last = els[els.length - 1];
            if (document.activeElement === panel) {
                e.preventDefault();
                (e.shiftKey ? last : first).focus();
            } else if (e.shiftKey && document.activeElement === first) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first.focus();
            }
        };
        document.addEventListener('keydown', onKeydown);

        return () => {
            cancelAnimationFrame(raf);
            document.removeEventListener('keydown', onKeydown);
            previouslyFocused.current?.focus();
        };
    }, [isOpen]);

    if (!mounted) return null;
    // eslint-disable-next-line react-hooks/refs -- read only while closing, after the last open render committed
    const shown = closing ? lastOpen.current : { title, heading, children, footer };

    return createPortal(
        <div
            ref={backdropRef}
            className={cn(
                'fixed inset-0 z-[998] flex items-end sm:items-center justify-center bg-overlay p-0 sm:p-4',
                closing ? 'animate-backdrop-out pointer-events-none' : 'animate-backdrop-in',
            )}
            inert={closing || undefined}
            style={keyboard.inset ? { paddingBottom: keyboard.inset } : undefined}
            onClick={onClose}
        >
            <div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={shown.heading ? undefined : titleId}
                aria-label={shown.heading ? shown.title : undefined}
                tabIndex={-1}
                className={cn(
                    'w-full bg-raised border border-line rounded-t-lg sm:rounded-lg shadow-raised flex flex-col max-h-[calc(100dvh-2.5rem)] min-h-0',
                    closing ? !draggedOut && 'animate-sheet-down sm:animate-scale-out' : 'animate-sheet-up sm:animate-scale-in',
                    maxWidth,
                )}
                style={keyboard.inset ? { maxHeight: keyboard.visible - 8 } : undefined}
                onClick={e => e.stopPropagation()}
            >
                <div className="sm:hidden flex justify-center pt-2 shrink-0 touch-none" {...dragHandlers}>
                    <div className="w-10 h-1 rounded-full bg-line-strong" />
                </div>

                <div className={cn('flex items-center justify-between px-5 border-b border-line shrink-0 touch-none sm:touch-auto', shown.heading ? 'pt-1 sm:pt-2' : 'py-2.5 sm:py-4')} {...dragHandlers}>
                    {shown.heading ?? (
                        <h2 id={titleId} className="text-ink font-semibold text-body">
                            {shown.title}
                        </h2>
                    )}
                    <Button iconOnly variant="ghost" size="sm" aria-label="Close" onClick={onClose}>
                        <X className="w-4 h-4" />
                    </Button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">{shown.children}</div>

                {shown.footer && <div className="shrink-0 border-t border-line bg-raised px-5 py-3 sm:py-4 safe-bottom">{shown.footer}</div>}
            </div>
        </div>,
        document.body,
    );
}
