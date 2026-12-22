import { lazy, Suspense } from 'react';
import { RouterProvider } from '@tanstack/react-router';
import { WifiOff } from 'lucide-react';
import { AuthProvider, useAuth } from '@/shared/context/AuthContext';
import { AppProvider } from '@/shared/context/AppContext';
import { BackupProvider } from '@/shared/context/BackupContext';
import { router } from '@/app/router';
import { ToastContainer } from '@/app/Toast';
import { AuthPage } from '@/features/auth/AuthPage';
import { UpdatePrompt } from '@/app/UpdatePrompt';
import { InstallPrompt } from '@/app/InstallPrompt';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { agentAccess } from '@/shared/data/db';
import { AUTHORIZE_PATH } from '@/shared/lib/agentSignIn';
import brandIcon from '@/assets/icon.png';

const AgentSignInPage = lazy(() => import('@/features/agent-sign-in/AgentSignInPage').then(m => ({ default: m.AgentSignInPage })));

function AppContent() {
  const { user, isLoading, isOffline, retry } = useAuth();

  // Show full-screen loader while checking auth session
  if (isLoading) {
    return (
      <div className="min-h-[100dvh] bg-canvas flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <img src={brandIcon} width={40} height={40} alt="Pace" className="w-10 h-10 rounded-md animate-pulse" />
          <p className="text-ink-faint text-label" role="status">Loading…</p>
        </div>
      </div>
    );
  }

  if (isOffline && !user) {
    return (
      <main className="min-h-dvh bg-canvas flex items-center justify-center">
        <EmptyState
          icon={<WifiOff className="w-5 h-5" />}
          title="No connection"
          description="Pace can't reach its server right now. It carries on by itself once the connection is back."
          action={<Button onClick={() => void retry()}>Try again</Button>}
        />
      </main>
    );
  }

  // Not logged in — show auth page
  if (!user) {
    return <AuthPage />;
  }

  if (agentAccess && window.location.pathname === AUTHORIZE_PATH) {
    return <Suspense><AgentSignInPage agent={agentAccess} /></Suspense>;
  }

  return (
    <AppProvider key={user.id}>
      <BackupProvider>
        <RouterProvider router={router} />
        <ToastContainer />
      </BackupProvider>
    </AppProvider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
      <UpdatePrompt />
      <InstallPrompt />
    </AuthProvider>
  );
}
