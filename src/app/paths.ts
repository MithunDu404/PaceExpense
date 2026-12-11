import { useNavigate } from '@tanstack/react-router';

export const PAGE_PATHS = {
    dashboard: '/',
    transactions: '/transactions',
    analytics: '/analytics',
    budgets: '/budgets',
    goals: '/goals',
    categories: '/categories',
    settings: '/settings',
} as const;

export type Page = keyof typeof PAGE_PATHS;

function isPage(value: string): value is Page {
    return value in PAGE_PATHS;
}

export function pageFromPath(pathname: string): Page {
    const match = (Object.entries(PAGE_PATHS) as [Page, string][]).find(([, path]) => path === pathname);
    return match ? match[0] : 'dashboard';
}

export function useGoToPage() {
    const navigate = useNavigate();
    return (page: string) => {
        void navigate({ to: isPage(page) ? PAGE_PATHS[page] : PAGE_PATHS.dashboard });
    };
}

/** Links from before the router used `/#transactions`; move them to the path form. */
export function migrateLegacyHashUrl(): void {
    const page = window.location.hash.replace(/^#/, '');
    if (window.location.pathname === '/' && isPage(page)) {
        window.history.replaceState(null, '', PAGE_PATHS[page]);
    }
}
