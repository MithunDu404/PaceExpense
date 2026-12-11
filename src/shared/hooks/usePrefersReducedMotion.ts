import { useEffect, useState } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

/**
 * The global reduced-motion rule in index.css only collapses CSS animations and
 * transitions. Recharts animates through requestAnimationFrame, so it keeps
 * moving regardless — this hook lets those charts opt out explicitly.
 */
export function usePrefersReducedMotion() {
    const [prefersReduced, setPrefersReduced] = useState(
        () => typeof window !== 'undefined' && window.matchMedia(QUERY).matches,
    );

    useEffect(() => {
        const mql = window.matchMedia(QUERY);
        const onChange = (e: MediaQueryListEvent) => setPrefersReduced(e.matches);
        mql.addEventListener('change', onChange);
        return () => mql.removeEventListener('change', onChange);
    }, []);

    return prefersReduced;
}

/** Chart animation props: snappy by default, off entirely when motion is reduced. */
export function useChartMotion(duration = 600) {
    const prefersReduced = usePrefersReducedMotion();
    return {
        isAnimationActive: !prefersReduced,
        animationDuration: prefersReduced ? 0 : duration,
    };
}
