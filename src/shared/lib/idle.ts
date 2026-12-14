/** Runs work once the browser has nothing better to do. Safari has no idle callback, so there it just waits a moment. */
export function whenIdle(run: () => void) {
    if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 3000 });
    else setTimeout(run, 500);
}
