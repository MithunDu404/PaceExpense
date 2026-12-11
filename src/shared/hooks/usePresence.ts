import { useEffect, useState } from 'react';

/** Keeps something mounted for `exitMs` after `open` turns false, so it can
 * play an exit animation before it unmounts. */
export function usePresence(open: boolean, exitMs: number) {
    const [mounted, setMounted] = useState(open);
    const [wasOpen, setWasOpen] = useState(open);
    if (open !== wasOpen) {
        setWasOpen(open);
        if (open) setMounted(true);
    }

    useEffect(() => {
        if (open || !mounted) return;
        const timer = window.setTimeout(() => setMounted(false), exitMs);
        return () => window.clearTimeout(timer);
    }, [open, mounted, exitMs]);

    return { mounted: open || mounted, closing: !open && mounted };
}
