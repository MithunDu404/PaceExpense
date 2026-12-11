import { useEffect, useRef, useState } from 'react';
import { usePrefersReducedMotion } from '@/shared/hooks/usePrefersReducedMotion';

/** Rolls a displayed figure toward `value` when it changes (not on first paint),
 * in whole cents, easing out. With reduced motion it jumps straight there. */
export function useTween(value: number, duration = 420) {
    const reduced = usePrefersReducedMotion();
    const [shown, setShown] = useState(value);
    const from = useRef(value);

    useEffect(() => {
        const start = from.current;
        if (reduced || start === value) {
            from.current = value;
            const raf = requestAnimationFrame(() => setShown(value));
            return () => cancelAnimationFrame(raf);
        }
        const began = performance.now();
        let raf = 0;
        const tick = (now: number) => {
            const p = Math.min(1, (now - began) / duration);
            const eased = 1 - (1 - p) ** 3;
            const next = p === 1 ? value : Math.round((start + (value - start) * eased) * 100) / 100;
            from.current = next;
            setShown(next);
            if (p < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [value, reduced, duration]);

    return shown;
}
