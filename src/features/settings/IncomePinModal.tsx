import { useState } from 'react';
import { LockKeyhole } from 'lucide-react';
import { useApp } from '@/shared/context/AppContext';
import { Sheet } from '@/shared/ui/Sheet';
import { Field } from '@/shared/ui/Field';
import { Input } from '@/shared/ui/Input';
import { Button } from '@/shared/ui/Button';

interface IncomePinModalProps {
    isOpen: boolean;
    onClose: () => void;
}

const FORM_ID = 'income-pin-form';

export function IncomePinModal({ isOpen, onClose }: IncomePinModalProps) {
    const { verifyIncomePin } = useApp();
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
        }
    }

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        setError('');

        if (!/^[0-9]{4}$/.test(pin)) {
            setError('Enter a 4-digit PIN.');
            return;
        }

        setWorking(true);
        const ok = await verifyIncomePin(pin);
        setWorking(false);

        if (!ok) {
            setError('Incorrect PIN.');
            return;
        }

        onClose();
    };

    return (
        <Sheet
            isOpen={isOpen}
            onClose={onClose}
            title="Unlock income view"
            footer={
                <Button type="submit" form={FORM_ID} variant="primary" loading={working} className="w-full">
                    {working ? 'Unlocking…' : 'Unlock'}
                </Button>
            }
        >
            <form id={FORM_ID} onSubmit={handleSubmit} className="px-5 py-4 space-y-3">
                <div className="flex items-center gap-2 text-ink-dim text-label">
                    <LockKeyhole className="w-3.5 h-3.5" />
                    Income values are hidden until unlocked.
                </div>

                {error && (
                    <div className="rounded-md border border-danger/20 bg-danger/10 px-3 py-2 text-micro text-danger-ink" role="alert">
                        {error}
                    </div>
                )}

                <Field label="4-digit PIN" htmlFor="income-pin">
                    <Input
                        id="income-pin"
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        value={pin}
                        onChange={(event) => setPin(event.target.value.replace(/[^0-9]/g, ''))}
                        placeholder="Enter PIN"
                        autoFocus
                    />
                </Field>
            </form>
        </Sheet>
    );
}
