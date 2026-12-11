import { useEffect, useMemo, useState } from 'react';
import { format, parseISO, startOfTomorrow } from 'date-fns';

const dayKey = () => format(new Date(), 'yyyy-MM-dd');

/** Today at local midnight. Rolls over at midnight and whenever the app comes
 * back to the foreground, so a PWA left open overnight doesn't show yesterday. */
export function useToday(): Date {
    const [key, setKey] = useState(dayKey);

    useEffect(() => {
        const refresh = () => setKey(dayKey());
        const timer = window.setTimeout(refresh, startOfTomorrow().getTime() - Date.now() + 1000);
        document.addEventListener('visibilitychange', refresh);
        window.addEventListener('focus', refresh);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener('visibilitychange', refresh);
            window.removeEventListener('focus', refresh);
        };
    }, [key]);

    return useMemo(() => parseISO(key), [key]);
}
