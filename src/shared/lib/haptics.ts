const touch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

/** A short buzz under the finger on phones that have one (Android; iOS ignores it). */
export function tap(ms = 6) {
    if (touch) navigator.vibrate?.(ms);
}
