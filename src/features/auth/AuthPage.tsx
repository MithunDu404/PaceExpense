import { useState } from 'react';
import { Mail, Lock, Eye, EyeOff, TrendingUp, ShieldCheck, Globe } from 'lucide-react';
import { useAuth } from '@/shared/context/AuthContext';
import { Button } from '@/shared/ui/Button';
import { Field } from '@/shared/ui/Field';
import { Segmented } from '@/shared/ui/Segmented';
import brandIcon from '@/assets/icon.png';

// The 180px touch-icon asset doubles as the desktop brand panel's larger
// mark — no separate high-res "full logo" file needed.
const brandLogo = '/apple-touch-icon.png';

export function AuthPage() {
    const { signIn, signUp, sendPasswordReset } = useAuth();
    const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!email || (mode !== 'reset' && !password)) return;
        setLoading(true);
        setError('');
        setSuccess('');

        if (mode === 'reset') {
            const err = await sendPasswordReset(email);
            if (err) {
                setError(err);
            } else {
                setSuccess('Reset link sent. Check your email to continue.');
            }
        } else if (mode === 'login') {
            const err = await signIn(email, password);
            if (err) setError(err);
        } else {
            const err = await signUp(email, password);
            if (err) {
                setError(err);
            } else {
                setSuccess('Account created! Check your email to confirm, then log in.');
                setMode('login');
            }
        }
        setLoading(false);
    };

    const features = [
        { icon: <Globe className="w-4 h-4" />, text: 'Access from any device' },
        { icon: <ShieldCheck className="w-4 h-4" />, text: 'Your data is private & secure' },
        { icon: <TrendingUp className="w-4 h-4" />, text: 'Real-time sync across devices' },
    ];

    return (
        <div className="h-[100dvh] overflow-hidden bg-canvas flex">
            <div className="hidden lg:flex flex-col justify-between w-[26rem] shrink-0 bg-raised border-r border-line p-10 overflow-hidden">
                <div className="min-h-0">
                    <img
                        src={brandLogo}
                        width={180}
                        height={180}
                        alt="Pace"
                        className="mb-10 w-full max-w-[35vh] max-h-[35vh] object-contain rounded-lg bg-surface p-3 border border-line"
                    />

                    <h2 className="text-ink text-title-lg font-semibold mb-4 leading-tight">
                        Your money,<br />
                        <span className="text-accent-ink">everywhere you go.</span>
                    </h2>
                    <p className="text-ink-dim text-sm mb-8">
                        Track expenses on your phone, review analytics on your laptop — all perfectly in sync.
                    </p>

                    <div className="space-y-4">
                        {features.map((f, i) => (
                            <div key={i} className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-md border border-line text-ink-dim flex items-center justify-center shrink-0">
                                    {f.icon}
                                </div>
                                <span className="text-ink-dim text-sm">{f.text}</span>
                            </div>
                        ))}
                    </div>
                </div>

                <p className="text-ink-faint text-micro">
                    All data encrypted and stored securely in the cloud.
                </p>
            </div>

            <div className="flex-1 flex items-center justify-center p-6 relative overflow-y-auto">
                <div className="w-full max-w-md bg-surface border border-line rounded-lg p-8 relative z-10">
                    <div className="flex items-center gap-3 mb-8 lg:hidden">
                        <img src={brandIcon} width={40} height={40} alt="Pace" className="h-10 w-10 rounded-md" />
                        <h1 className="font-semibold text-ink">Pace</h1>
                    </div>

                    <div className="mb-8 text-center">
                        <h2 className="text-ink text-title-lg font-semibold tracking-tight mb-2">
                            {mode === 'login' ? 'Welcome back' : mode === 'signup' ? 'Create account' : 'Reset password'}
                        </h2>
                        <p className="text-ink-dim text-sm">
                            {mode === 'login'
                                ? 'Sign in to access your expenses'
                                : mode === 'signup'
                                    ? 'Start tracking your finances for free'
                                    : 'We will email you a secure link to set a new password.'}
                        </p>
                    </div>

                    {mode !== 'reset' && (
                        <Segmented
                            aria-label="Sign in or sign up"
                            variant="tabs"
                            value={mode}
                            onChange={m => { setMode(m); setError(''); setSuccess(''); }}
                            fill
                            className="mb-6"
                            options={[{ value: 'login', label: 'Sign In' }, { value: 'signup', label: 'Sign Up' }]}
                        />
                    )}

                    {error && (
                        <div className="mb-4 p-3 rounded-md bg-danger/10 border border-danger/20 text-danger-ink text-sm" role="alert">
                            {error}
                        </div>
                    )}
                    {success && (
                        <div className="mb-4 p-3 rounded-md bg-income/10 border border-income/20 text-income-ink text-sm" role="status">
                            {success}
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className="space-y-4">
                        <Field label="Email address" htmlFor="auth-email">
                            <div className="relative">
                                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-faint pointer-events-none" aria-hidden="true" />
                                <input
                                    id="auth-email"
                                    type="email"
                                    value={email}
                                    onChange={e => setEmail(e.target.value)}
                                    placeholder="you@example.com"
                                    required
                                    autoComplete="email"
                                    className="w-full pl-10 pr-4 py-3 bg-canvas border border-line rounded-md text-ink placeholder:text-ink-faint text-base lg:text-sm focus:outline-none focus:border-line-strong transition-colors"
                                />
                            </div>
                        </Field>

                        {mode !== 'reset' && (
                            <Field label="Password" htmlFor="auth-password">
                                <div className="relative">
                                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-faint pointer-events-none" aria-hidden="true" />
                                    <input
                                        id="auth-password"
                                        type={showPassword ? 'text' : 'password'}
                                        value={password}
                                        onChange={e => setPassword(e.target.value)}
                                        placeholder={mode === 'signup' ? 'Min. 6 characters' : '••••••••'}
                                        required
                                        minLength={6}
                                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                                        className="w-full pl-10 pr-11 py-3 bg-canvas border border-line rounded-md text-ink placeholder:text-ink-faint text-base lg:text-sm focus:outline-none focus:border-line-strong transition-colors"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(p => !p)}
                                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                                        className="absolute right-1 top-1/2 -translate-y-1/2 h-10 w-10 inline-flex items-center justify-center rounded-md text-ink-faint hover:text-ink hover:bg-raised transition-colors"
                                    >
                                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                    </button>
                                </div>
                            </Field>
                        )}

                        <Button type="submit" variant="primary" loading={loading} className="w-full mt-4">
                            {loading
                                ? (mode === 'login' ? 'Signing in…' : mode === 'signup' ? 'Creating account…' : 'Sending reset link…')
                                : (mode === 'login' ? 'Sign In' : mode === 'signup' ? 'Create Account' : 'Send Reset Link')}
                        </Button>
                    </form>

                    {mode === 'login' ? (
                        <button
                            type="button"
                            onClick={() => { setMode('reset'); setError(''); setSuccess(''); }}
                            className="mt-2 -mx-2 px-2 py-3 text-label font-medium text-ink underline underline-offset-4 decoration-line-strong hover:decoration-ink transition-opacity"
                        >
                            Forgot password?
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={() => { setMode('login'); setError(''); setSuccess(''); }}
                            className="mt-2 -mx-2 px-2 py-3 text-label font-medium text-ink-faint hover:text-ink transition-colors"
                        >
                            Back to sign in
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}
