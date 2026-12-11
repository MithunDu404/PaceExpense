import { useEffect, useState } from 'react';

interface KeyboardInset {
    /** Pixels the on-screen keyboard covers at the bottom of the layout viewport. */
    inset: number;
    /** Height still visible above it. */
    visible: number;
}

const NONE: KeyboardInset = { inset: 0, visible: 0 };

/** Mobile browsers open the keyboard over the page and shrink only the visual
 * viewport, so anything fixed to the bottom (a sheet) ends up behind it. This
 * reads the visual viewport while `active` so the sheet can sit above it. */
export function useKeyboardInset(active: boolean): KeyboardInset {
    const [state, setState] = useState(NONE);

    useEffect(() => {
        const vv = window.visualViewport;
        if (!active || !vv) return;
        const update = () => {
            const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
            // Below ~80px it is browser chrome settling, not a keyboard.
            setState(inset > 80 ? { inset, visible: Math.round(vv.height) } : NONE);
        };
        vv.addEventListener('resize', update);
        vv.addEventListener('scroll', update);
        return () => {
            vv.removeEventListener('resize', update);
            vv.removeEventListener('scroll', update);
            setState(NONE);
        };
    }, [active]);

    return active ? state : NONE;
}
