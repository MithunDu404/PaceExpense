import { useState } from 'react';
import { useAuth } from '@/shared/context/AuthContext';
import { Field } from '@/shared/ui/Field';
import { Input } from '@/shared/ui/Input';
import { Button } from '@/shared/ui/Button';

const MIN_PASSWORD = 8;

export function NewPasswordForm({ onDone }: { onDone: () => void }) {
    const { user, changePassword } = useAuth();
    const [current, setCurrent] = useState('');
    const [password, setPassword] = useState('');
    const [again, setAgain] = useState('');
    const [error, setError] = useState('');
    const [working, setWorking] = useState(false);

    const submit = async (event: React.FormEvent) => {
        event.preventDefault();
        if (password !== again) return setError('The two passwords are not the same.');
        setError('');
        setWorking(true);
        const problem = await changePassword(current, password);
        setWorking(false);
        if (problem) setError(problem);
        else onDone();
    };

    return (
        <form onSubmit={submit} className="space-y-4">
            <input type="email" autoComplete="username" value={user?.email ?? ''} readOnly hidden />
            <Field label="Current password" htmlFor="current-password">
                <Input id="current-password" type="password" value={current} onChange={e => setCurrent(e.target.value)} autoComplete="current-password" required />
            </Field>
            <Field label="New password" htmlFor="new-password" hint={`At least ${MIN_PASSWORD} characters.`}>
                <Input id="new-password" type="password" value={password} onChange={e => setPassword(e.target.value)} minLength={MIN_PASSWORD} autoComplete="new-password" required />
            </Field>
            <Field label="Type it again" htmlFor="new-password-again" error={error || undefined}>
                <Input id="new-password-again" type="password" value={again} onChange={e => setAgain(e.target.value)} autoComplete="new-password" required />
            </Field>
            <Button type="submit" variant="primary" loading={working}>Save password</Button>
        </form>
    );
}
