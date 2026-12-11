import { Suspense } from 'react';
import { Navigate, Outlet, lazyRouteComponent, useRouterState } from '@tanstack/react-router';
import { Layout } from '@/app/Layout';
import { pageFromPath, useGoToPage } from '@/app/paths';
import { PageSkeleton } from '@/shared/ui/Skeleton';

// Lazy so Recharts/TanStack Table (pulled in by these pages) never load
// before the login screen paints.
const DashboardPage = lazyRouteComponent(() => import('@/features/dashboard/DashboardPage'), 'DashboardPage');
const PlansPage = lazyRouteComponent(() => import('@/features/plans/PlansPage'), 'PlansPage');

export function RootLayout() {
    const pathname = useRouterState({ select: state => state.location.pathname });
    const goTo = useGoToPage();
    return (
        <Layout currentPage={pageFromPath(pathname)} setCurrentPage={goTo}>
            <Suspense fallback={<PageSkeleton />}>
                <Outlet />
            </Suspense>
        </Layout>
    );
}

export function NotFound() {
    return <Navigate to="/" replace />;
}

export function DashboardRoute() {
    const goTo = useGoToPage();
    return <DashboardPage onNavigate={goTo} />;
}

export function BudgetsRoute() {
    const goTo = useGoToPage();
    return <PlansPage activeTab="budgets" onTabChange={goTo} />;
}

export function GoalsRoute() {
    const goTo = useGoToPage();
    return <PlansPage activeTab="goals" onTabChange={goTo} />;
}
