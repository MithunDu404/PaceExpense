import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/shared/context/AuthContext';
import { Button } from '@/shared/ui/Button';
import { Field } from '@/shared/ui/Field';
import { Input } from '@/shared/ui/Input';
import { Segmented } from '@/shared/ui/Segmented';

type Mode = 'login' | 'signup' | 'reset';

const COPY: Record<Mode, { title: string; hint: string; action: string; busy: string }> = {
    login: { title: 'Welcome back', hint: 'Sign in to see your money.', action: 'Sign in', busy: 'Signing in…' },
    signup: { title: 'Create your account', hint: 'One account keeps your phone and laptop in step.', action: 'Create account', busy: 'Creating account…' },
    reset: { title: 'Reset your password', hint: 'We will email you a link to set a new one.', action: 'Send the link', busy: 'Sending…' },
};

const MIN_PASSWORD = 8;

export function AuthPage() {
    const { signIn, signUp, sendPasswordReset, linkError } = useAuth();
    const [mode, setMode] = useState<Mode>('login');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(linkError ?? '');
    const [success, setSuccess] = useState('');
    const copy = COPY[mode];

    const switchTo = (next: Mode) => {
        setMode(next);
        setError('');
        setSuccess('');
    };

    const submit = async () => {
        const address = email.trim();
        if (mode === 'login') return setError((await signIn(address, password)) ?? '');
        if (mode === 'reset') {
            const problem = await sendPasswordReset(address);
            if (problem) setError(problem);
            else setSuccess('If there is an account with that email, a link is on its way. Check spam too.');
            return;
        }
        const result = await signUp(address, password);
        if (result.status === 'error') setError(result.message);
        if (result.status === 'confirm-email') {
            switchTo('login');
            setSuccess('Account created. Open the link we emailed you, then sign in here.');
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError('');
        setSuccess('');
        await submit();
        setLoading(false);
    };

    return (
        <main className="min-h-dvh bg-canvas flex flex-col px-5 py-8">
            <div className="m-auto w-full max-w-sm">
                <p className="mb-10 flex items-center gap-2 text-title font-semibold text-ink">
                    <span className="h-2.5 w-2.5 rounded-[1px] bg-accent" aria-hidden="true" />
                    Pace
                </p>
                <h1 className="text-title-lg font-semibold text-ink">{copy.title}</h1>
                <p className="mt-1 mb-6 text-body text-ink-dim">{copy.hint}</p>

                {mode !== 'reset' && (
                    <Segmented
                        aria-label="Sign in or create an account"
                        variant="tabs"
                        value={mode}
                        onChange={switchTo}
                        fill
                        className="mb-6"
                        options={[{ value: 'login', label: 'Sign in' }, { value: 'signup', label: 'New account' }]}
                    />
                )}

                {error && <p className="mb-4 border-l-2 border-danger pl-3 text-body text-danger-ink" role="alert">{error}</p>}
                {success && <p className="mb-4 border-l-2 border-income pl-3 text-body text-income-ink" role="status">{success}</p>}

                <form onSubmit={handleSubmit} className="space-y-4">
                    <Field label="Email" htmlFor="auth-email">
                        <Input
                            id="auth-email"
                            type="email"
                            value={email}
                            onChange={e => setEmail(e.target.value)}
                            required
                            autoComplete="username"
                            autoCapitalize="none"
                            spellCheck={false}
                        />
                    </Field>
                    {mode !== 'reset' && (
                        <Field label="Password" htmlFor="auth-password" hint={mode === 'signup' ? `At least ${MIN_PASSWORD} characters.` : undefined}>
                            <div className="relative">
                                <Input
                                    id="auth-password"
                                    type={showPassword ? 'text' : 'password'}
                                    value={password}
                                    onChange={e => setPassword(e.target.value)}
                                    required
                                    minLength={mode === 'signup' ? MIN_PASSWORD : undefined}
                                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                                    className="pr-11"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(p => !p)}
                                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                                    className="absolute right-0 top-0 h-10 w-10 inline-flex items-center justify-center rounded-md text-ink-faint hover:text-ink transition-colors"
                                >
                                    {showPassword ? <EyeOff className="w-4 h-4" strokeWidth={1.5} /> : <Eye className="w-4 h-4" strokeWidth={1.5} />}
                                </button>
                            </div>
                        </Field>
                    )}
                    <Button type="submit" variant="primary" loading={loading} className="w-full">
                        {loading ? copy.busy : copy.action}
                    </Button>
                </form>

                {mode !== 'signup' && (
                    <button
                        type="button"
                        onClick={() => switchTo(mode === 'login' ? 'reset' : 'login')}
                        className="mt-2 -mx-2 px-2 h-11 text-label font-medium text-ink-dim hover:text-ink transition-colors"
                    >
                        {mode === 'login' ? 'Forgot your password?' : 'Back to sign in'}
                    </button>
                )}
            </div>
        </main>
    );
}
