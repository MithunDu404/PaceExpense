import { useState } from 'react';
import { Lock, CheckCircle2 } from 'lucide-react';
import { useAuth } from '@/shared/context/AuthContext';
import { Card } from '@/shared/ui/Card';
import { Field } from '@/shared/ui/Field';
import { Input } from '@/shared/ui/Input';
import { Button } from '@/shared/ui/Button';

function clearRecoveryUrl() {
    window.history.replaceState({}, '', window.location.pathname);
    window.location.hash = '';
}

export function ResetPasswordPage() {
    const { updatePassword, signOut } = useAuth();
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [working, setWorking] = useState(false);

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        setError('');
        setSuccess('');

        if (password.length < 6) {
            setError('Password must be at least 6 characters.');
            return;
        }

        if (password !== confirmPassword) {
            setError('Passwords do not match.');
            return;
        }

        setWorking(true);
        const err = await updatePassword(password);
        if (err) {
            setError(err);
        } else {
            setSuccess('Password updated. Please sign in again.');
            await signOut();
            clearRecoveryUrl();
        }
        setWorking(false);
    };

    return (
        <div className="min-h-dvh bg-canvas flex items-center justify-center p-6">
            <Card raised className="w-full max-w-md">
                <div className="flex items-center gap-3 mb-6">
                    <div className="w-9 h-9 rounded-md border border-line text-ink-dim flex items-center justify-center">
                        <Lock className="w-4 h-4" />
                    </div>
                    <div>
                        <h1 className="text-title font-semibold text-ink">Set a new password</h1>
                        <p className="text-micro text-ink-faint">Create a new password to finish the reset.</p>
                    </div>
                </div>

                {error && (
                    <div className="mb-4 rounded-md border border-danger/20 bg-danger/10 px-3 py-2 text-sm text-danger-ink" role="alert">
                        {error}
                    </div>
                )}

                {success && (
                    <div className="mb-4 rounded-md border border-income/20 bg-income/10 px-3 py-2 text-sm text-income-ink flex items-start gap-2" role="status">
                        <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
                        <span>{success}</span>
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                    <Field label="New password" htmlFor="reset-password">
                        <Input
                            id="reset-password"
                            type="password"
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            placeholder="Minimum 6 characters"
                            autoComplete="new-password"
                            required
                        />
                    </Field>
                    <Field label="Confirm password" htmlFor="reset-confirm">
                        <Input
                            id="reset-confirm"
                            type="password"
                            value={confirmPassword}
                            onChange={(event) => setConfirmPassword(event.target.value)}
                            placeholder="Re-enter new password"
                            autoComplete="new-password"
                            required
                        />
                    </Field>
                    <Button type="submit" variant="primary" loading={working} className="w-full">
                        {working ? 'Updating password…' : 'Update password'}
                    </Button>
                </form>
            </Card>
        </div>
    );
}
