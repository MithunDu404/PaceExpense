import { useState } from 'react';
import { LockKeyhole } from 'lucide-react';
import { useApp } from '@/shared/context/AppContext';
import { useAuth } from '@/shared/context/AuthContext';
import { FEATURES } from '@/shared/lib/mode';
import { Sheet } from '@/shared/ui/Sheet';
import { Field } from '@/shared/ui/Field';
import { Input, PasswordInput } from '@/shared/ui/Input';
import { Button } from '@/shared/ui/Button';

interface IncomePinModalProps {
    isOpen: boolean;
    onClose: () => void;
}

const FORM_ID = 'income-pin-form';

export function IncomePinModal({ isOpen, onClose }: IncomePinModalProps) {
    const { verifyIncomePin, settings, updateSettings } = useApp();
    const { user, signIn } = useAuth();
    const [forgot, setForgot] = useState(false);
    const [pin, setPin] = useState('');
    const [error, setError] = useState('');
    const [working, setWorking] = useState(false);
    const [wasOpen, setWasOpen] = useState(isOpen);

    // Reset fields whenever the sheet transitions from closed to open —
    // adjusting state during render instead of an effect (React's
    // recommended pattern for "derive from a prop change").
    if (isOpen !== wasOpen) {
        setWasOpen(isOpen);
        if (isOpen) {
            setPin('');
            setError('');
            setForgot(false);
        }
    }

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        setError('');

        if (forgot) {
            if (!user?.email || !pin) return;
            setWorking(true);
            const check = await signIn(user.email, pin);
            const ok = check.status === 'ok' && await updateSettings({ ...settings, incomePinEnabled: false, incomePinHash: null }, 'Income PIN is off. Set a new one in Settings.');
            setWorking(false);
            if (check.status === 'error') setError(check.message);
            else if (ok) onClose();
            return;
        }

        if (!/^[0-9]{4}$/.test(pin)) {
            setError('Enter a 4-digit PIN.');
            return;
        }

        setWorking(true);
        const ok = await verifyIncomePin(pin);
        setWorking(false);

        if (!ok) {
            setPin('');
            setError('That is not the PIN. Try again.');
            return;
        }

        onClose();
    };

    return (
        <Sheet
            isOpen={isOpen}
            onClose={onClose}
            title="Unlock income"
            footer={
                <Button type="submit" form={FORM_ID} variant="primary" loading={working} className="w-full">
                    {forgot ? 'Turn off the PIN' : 'Unlock'}
                </Button>
            }
        >
            <form id={FORM_ID} onSubmit={handleSubmit} className="px-5 py-4 space-y-3">
                <div className="flex items-center gap-2 text-ink-dim text-label">
                    <LockKeyhole className="w-3.5 h-3.5" />
                    {forgot ? 'Your account password turns the PIN off.' : 'Income values are hidden until unlocked.'}
                </div>

                {forgot ? (
                    <Field key="password" label="Account password" htmlFor="account-password" error={error || undefined}>
                        <PasswordInput id="account-password" value={pin} onChange={event => setPin(event.target.value)} autoFocus autoComplete="current-password" />
                    </Field>
                ) : (
                    <Field key="pin" label="4-digit PIN" htmlFor="income-pin" error={error || undefined}>
                        <Input
                            id="income-pin"
                            type="password"
                            inputMode="numeric"
                            maxLength={4}
                            value={pin}
                            onChange={(event) => setPin(event.target.value.replace(/[^0-9]/g, ''))}
                            placeholder="Enter PIN"
                            autoFocus
                            autoComplete="off"
                        />
                    </Field>
                )}
                {FEATURES.auth && !forgot && (
                    <button type="button" onClick={() => { setForgot(true); setPin(''); setError(''); }} className="text-label text-ink-dim underline underline-offset-4 decoration-line-strong hover:text-ink hover:decoration-ink">
                        Forgot the PIN?
                    </button>
                )}
            </form>
        </Sheet>
    );
}
