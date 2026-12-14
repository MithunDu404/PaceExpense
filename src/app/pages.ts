import { lazyRouteComponent } from '@tanstack/react-router';
import { pageFromPath, type Page } from '@/app/paths';
import { whenIdle } from '@/shared/lib/idle';

const load = {
    dashboard: () => import('@/features/dashboard/DashboardPage'),
    transactions: () => import('@/features/transactions/TransactionsPage'),
    plans: () => import('@/features/plans/PlansPage'),
    analytics: () => import('@/features/analytics/AnalyticsPage'),
    categories: () => import('@/features/categories/CategoriesPage'),
    settings: () => import('@/features/settings/SettingsPage'),
};

export const DashboardPage = lazyRouteComponent(load.dashboard, 'DashboardPage');
export const TransactionsPage = lazyRouteComponent(load.transactions, 'TransactionsPage');
export const PlansPage = lazyRouteComponent(load.plans, 'PlansPage');
export const AnalyticsPage = lazyRouteComponent(load.analytics, 'AnalyticsPage');
export const CategoriesPage = lazyRouteComponent(load.categories, 'CategoriesPage');
export const SettingsPage = lazyRouteComponent(load.settings, 'SettingsPage');

const pages: Record<Page, { preload?: () => Promise<void> | undefined }> = {
    dashboard: DashboardPage, transactions: TransactionsPage, budgets: PlansPage, goals: PlansPage,
    analytics: AnalyticsPage, categories: CategoriesPage, settings: SettingsPage,
};

/** The page being opened loads beside the data instead of after it. */
export const preloadFirstPage = () => void pages[pageFromPath(window.location.pathname)].preload?.();

/** Fetches the other pages one by one while nothing else is going on, so a tap never waits for one. */
export function preloadPages() {
    const rest = [
        [load.dashboard, DashboardPage], [load.transactions, TransactionsPage], [load.plans, PlansPage],
        [load.analytics, AnalyticsPage], [load.settings, SettingsPage], [load.categories, CategoriesPage],
    ] as const;
    const next = (i: number) => {
        if (i === rest.length) return;
        const [file, page] = rest[i];
        whenIdle(() => {
            // The file first: a page whose own preload fails would stay broken, this way opening it tries again.
            file().then(() => page.preload?.()).then(() => next(i + 1), err => console.warn('A page will load when it is opened instead.', err));
        });
    };
    next(0);
}
