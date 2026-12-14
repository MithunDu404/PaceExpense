import { createRootRoute, createRoute, createRouter, lazyRouteComponent } from '@tanstack/react-router';
import { PAGE_PATHS } from '@/app/paths';
import { insightsSearch, spendSearch } from '@/shared/lib/searchParams';
import { PageCrash } from '@/app/CrashScreen';
import { BudgetsRoute, DashboardRoute, GoalsRoute, NotFound, RootLayout } from '@/app/routes';

const rootRoute = createRootRoute({ component: RootLayout, notFoundComponent: NotFound });

const routeTree = rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: PAGE_PATHS.dashboard, component: DashboardRoute }),
    createRoute({
        getParentRoute: () => rootRoute,
        path: PAGE_PATHS.transactions,
        validateSearch: spendSearch,
        component: lazyRouteComponent(() => import('@/features/transactions/TransactionsPage'), 'TransactionsPage'),
    }),
    createRoute({
        getParentRoute: () => rootRoute,
        path: PAGE_PATHS.analytics,
        validateSearch: insightsSearch,
        component: lazyRouteComponent(() => import('@/features/analytics/AnalyticsPage'), 'AnalyticsPage'),
    }),
    createRoute({ getParentRoute: () => rootRoute, path: PAGE_PATHS.budgets, component: BudgetsRoute }),
    createRoute({ getParentRoute: () => rootRoute, path: PAGE_PATHS.goals, component: GoalsRoute }),
    createRoute({
        getParentRoute: () => rootRoute,
        path: PAGE_PATHS.categories,
        component: lazyRouteComponent(() => import('@/features/categories/CategoriesPage'), 'CategoriesPage'),
    }),
    createRoute({
        getParentRoute: () => rootRoute,
        path: PAGE_PATHS.settings,
        component: lazyRouteComponent(() => import('@/features/settings/SettingsPage'), 'SettingsPage'),
    }),
]);

export const router = createRouter({ routeTree, defaultErrorComponent: PageCrash });

declare module '@tanstack/react-router' {
    interface Register {
        router: typeof router;
    }
}
