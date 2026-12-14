import { notifyManager, QueryClient } from '@tanstack/react-query';

// The default waits for a timer, so a save would draw the page twice: once for
// its toast, then again for its data.
notifyManager.setScheduler(queueMicrotask);

export const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            // Without a connection a paused query would load forever; this way it fails and says why.
            networkMode: 'always',
            refetchOnWindowFocus: false,
            refetchOnReconnect: false,
            retry: 1,
        },
        mutations: {
            networkMode: 'always',
            retry: 0,
        },
    },
});
