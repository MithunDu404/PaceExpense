import { NewPasswordForm } from '@/features/auth/NewPasswordForm';
import { useAuth } from '@/shared/context/AuthContext';

export function ResetPasswordPage() {
    const { endRecovery } = useAuth();
    return (
        <main className="min-h-dvh bg-canvas flex flex-col px-5 py-8">
            <div className="m-auto w-full max-w-sm">
                <h1 className="text-title-lg font-semibold text-ink">Set a new password</h1>
                <p className="mt-1 mb-6 text-body text-ink-dim">Then you go straight to your account.</p>
                <NewPasswordForm
                    onDone={() => {
                        window.history.replaceState({}, '', '/');
                        endRecovery();
                    }}
                />
            </div>
        </main>
    );
}
