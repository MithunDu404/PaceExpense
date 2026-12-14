import { RouterProvider } from '@tanstack/react-router';
import { AuthProvider, useAuth } from '@/shared/context/AuthContext';
import { AppProvider } from '@/shared/context/AppContext';
import { BackupProvider } from '@/shared/context/BackupContext';
import { router } from '@/app/router';
import { ToastContainer } from '@/app/Toast';
import { AuthPage } from '@/features/auth/AuthPage';
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage';
import { UpdatePrompt } from '@/app/UpdatePrompt';
import { InstallPrompt } from '@/app/InstallPrompt';
import brandIcon from '@/assets/icon.png';

function AppContent() {
  const { user, isLoading, isRecovery } = useAuth();

  // Show full-screen loader while checking auth session
  if (isLoading) {
    return (
      <div className="min-h-[100dvh] bg-canvas flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <img src={brandIcon} width={40} height={40} alt="Pace" className="w-10 h-10 rounded-md animate-pulse" />
          <p className="text-ink-faint text-sm">Loading…</p>
        </div>
      </div>
    );
  }

  if (isRecovery) {
    return <ResetPasswordPage />;
  }

  // Not logged in — show auth page
  if (!user) {
    return <AuthPage />;
  }

  return (
    <AppProvider>
      <BackupProvider>
        <RouterProvider router={router} />
        <ToastContainer />
        <UpdatePrompt />
        <InstallPrompt />
      </BackupProvider>
    </AppProvider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
