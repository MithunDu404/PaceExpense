import { useRef, type PointerEvent, type MouseEvent } from 'react';

const LOCK = 10;

function paint(el: HTMLElement, dx: number, settle: boolean) {
    el.style.transition = settle ? 'transform 180ms var(--ease-pace)' : 'none';
    el.style.transform = dx ? `translateX(${dx}px)` : '';
    const reveal = el.previousElementSibling;
    if (reveal instanceof HTMLElement) reveal.style.opacity = dx ? '1' : '0';
}

/** Swipe a row left with a finger to run `onSwipe` (touch only; mice and pens
 * keep their buttons). Spread the handlers on the part that slides; the element
 * just before it is what shows behind. That part needs `touch-action: pan-y` so
 * vertical scrolling stays native. */
export function useSwipeAction(onSwipe: () => unknown) {
    const drag = useRef<{ x: number; y: number; dx: number; locked: boolean; armed: boolean; width: number } | null>(null);
    const swiped = useRef(false);

    const end = (e: PointerEvent<HTMLElement>) => {
        const d = drag.current;
        drag.current = null;
        if (!d?.locked) return;
        swiped.current = true;
        const el = e.currentTarget;
        if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
        if (d.armed && e.type === 'pointerup') {
            paint(el, -d.width, true);
            // Put back if the row is still here (the action failed or was refused).
            window.setTimeout(() => void Promise.resolve(onSwipe()).finally(() => paint(el, 0, false)), 160);
        } else {
            paint(el, 0, true);
        }
    };

    return {
        onPointerDown: (e: PointerEvent<HTMLElement>) => {
            swiped.current = false;
            if (e.pointerType !== 'touch') return;
            drag.current = { x: e.clientX, y: e.clientY, dx: 0, locked: false, armed: false, width: e.currentTarget.clientWidth };
        },
        onPointerMove: (e: PointerEvent<HTMLElement>) => {
            const d = drag.current;
            if (!d) return;
            const dx = e.clientX - d.x;
            if (!d.locked) {
                if (Math.abs(e.clientY - d.y) > LOCK) { drag.current = null; return; }
                if (dx > -LOCK) return;
                d.locked = true;
                e.currentTarget.setPointerCapture(e.pointerId);
            }
            d.dx = Math.min(0, dx);
            const armed = -d.dx > Math.min(120, d.width * 0.35);
            if (armed !== d.armed) {
                d.armed = armed;
                if (armed) navigator.vibrate?.(8);
            }
            paint(e.currentTarget, d.dx, false);
        },
        onPointerUp: end,
        onPointerCancel: end,
        onClickCapture: (e: MouseEvent) => {
            if (!swiped.current) return;
            swiped.current = false;
            e.stopPropagation();
            e.preventDefault();
        },
    };
}
