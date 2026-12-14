import { QueryClient } from '@tanstack/react-query';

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
