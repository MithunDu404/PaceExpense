import { createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { AnalyticsPage, CategoriesPage, SettingsPage, TransactionsPage } from '@/app/pages';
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
        component: TransactionsPage,
    }),
    createRoute({
        getParentRoute: () => rootRoute,
        path: PAGE_PATHS.analytics,
        validateSearch: insightsSearch,
        component: AnalyticsPage,
    }),
    createRoute({ getParentRoute: () => rootRoute, path: PAGE_PATHS.budgets, component: BudgetsRoute }),
    createRoute({ getParentRoute: () => rootRoute, path: PAGE_PATHS.goals, component: GoalsRoute }),
    createRoute({
        getParentRoute: () => rootRoute,
        path: PAGE_PATHS.categories,
        component: CategoriesPage,
    }),
    createRoute({
        getParentRoute: () => rootRoute,
        path: PAGE_PATHS.settings,
        component: SettingsPage,
    }),
]);

export const router = createRouter({ routeTree, defaultErrorComponent: PageCrash });

declare module '@tanstack/react-router' {
    interface Register {
        router: typeof router;
    }
}
