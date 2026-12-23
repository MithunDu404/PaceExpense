import { useState } from 'react';
import { RefreshCw, LogOut, Trash2, Sun, Moon, Monitor } from 'lucide-react';
import { useApp } from '@/shared/context/AppContext';
import { useAuth } from '@/shared/context/AuthContext';
import { useTheme, type ThemePreference } from '@/shared/context/ThemeContext';
import { useBackup } from '@/shared/context/BackupContext';
import { agentAccess, restoreUserData } from '@/shared/data/db';
import { DEFAULT_CATEGORIES } from '@/shared/data/types';
import { roundMoney } from '@/shared/lib/money';
import { hashPin } from '@/shared/lib/security';
import { CURRENCIES } from '@/shared/lib/currency';
import { FEATURES } from '@/shared/lib/mode';
import { Button } from '@/shared/ui/Button';
import { Field } from '@/shared/ui/Field';
import { Input, Select } from '@/shared/ui/Input';
import { Segmented } from '@/shared/ui/Segmented';
import { AmountField } from '@/shared/ui/AmountField';
import { Sheet } from '@/shared/ui/Sheet';
import { NewPasswordForm } from '@/features/auth/NewPasswordForm';
import { CycleStartPicker } from '@/features/settings/CycleStartPicker';
import { BackupSection } from '@/features/settings/BackupSection';
import { AiSection } from '@/features/settings/AiSection';
import { AgentSection } from '@/features/settings/AgentSection';

function SettingsSection({ title, description, tone, children }: { title: string; description?: string; tone?: 'danger'; children: React.ReactNode }) {
    return (
        <section aria-label={title} className="grid gap-4 py-6 border-t border-line lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-10">
            <div>
                <h2 className={tone === 'danger' ? 'text-body font-semibold text-danger-ink' : 'text-body font-semibold text-ink'}>{title}</h2>
                {description && <p className="text-label text-ink-faint mt-1 max-w-sm">{description}</p>}
            </div>
            <div className="min-w-0">{children}</div>
        </section>
    );
}

const themeOptions: { value: ThemePreference; label: string; icon: React.ReactNode }[] = [
    { value: 'system', label: 'Auto', icon: <Monitor className="w-3.5 h-3.5" /> },
    { value: 'light', label: 'Light', icon: <Sun className="w-3.5 h-3.5" /> },
    { value: 'dark', label: 'Dark', icon: <Moon className="w-3.5 h-3.5" /> },
];

export function SettingsPage() {
    const {
        settings, categories, updateSettings, addToast, refreshData, isIncomeLocked,
    } = useApp();
    const { snapshot, restoreSnapshot } = useBackup();
    const { user, signOut } = useAuth();
    const { preference, setPreference } = useTheme();
    // Only what was changed here, so a reload in the background can't undo typing.
    const [draft, setDraft] = useState<{ currency?: string; goal?: string }>({});
    const [savingMoney, setSavingMoney] = useState(false);
    const [passwordOpen, setPasswordOpen] = useState(false);
    const [working, setWorking] = useState(false);
    const [pinForm, setPinForm] = useState({ currentPin: '', newPin: '', confirmPin: '' });
    const [pinWorking, setPinWorking] = useState(false);
    const [pinOpen, setPinOpen] = useState<null | 'set' | 'change' | 'off'>(null);
    const closePin = () => {
        setPinOpen(null);
        setPinForm({ currentPin: '', newPin: '', confirmPin: '' });
    };
    const [confirmDialog, setConfirmDialog] = useState<null | 'clear' | 'reset'>(null);

    const currency = draft.currency ?? settings.currency;
    const goal = draft.goal ?? (settings.monthlyIncomeGoal ? String(settings.monthlyIncomeGoal) : '');
    const goalAmount = roundMoney(parseFloat(goal) || 0);
    const moneyChanged = currency !== settings.currency || goalAmount !== settings.monthlyIncomeGoal;

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        const chosen = CURRENCIES.find(c => c.code === currency);
        if (!moneyChanged || !chosen) return;
        setSavingMoney(true);
        const ok = await updateSettings({ ...settings, currency: chosen.code, currencySymbol: chosen.symbol, monthlyIncomeGoal: goalAmount });
        setSavingMoney(false);
        if (ok) setDraft({});
    };

    const handleEnablePin = async () => {
        if (!/^[0-9]{4}$/.test(pinForm.newPin)) { addToast('PIN must be 4 digits.', 'error'); return; }
        if (pinForm.newPin !== pinForm.confirmPin) { addToast('The two PINs are not the same.', 'error'); return; }
        setPinWorking(true);
        const pinHash = await hashPin(pinForm.newPin);
        const ok = await updateSettings({ ...settings, incomePinEnabled: true, incomePinHash: pinHash }, 'Income PIN is on');
        setPinWorking(false);
        if (ok) closePin();
    };

    const handleChangePin = async () => {
        if (!settings.incomePinHash) { addToast('No existing PIN found.', 'error'); return; }
        if (!/^[0-9]{4}$/.test(pinForm.currentPin) || !/^[0-9]{4}$/.test(pinForm.newPin)) {
            addToast('PIN must be 4 digits.', 'error'); return;
        }
        if (pinForm.newPin !== pinForm.confirmPin) { addToast('The two PINs are not the same.', 'error'); return; }
        setPinWorking(true);
        const currentHash = await hashPin(pinForm.currentPin);
        if (currentHash !== settings.incomePinHash) {
            setPinWorking(false); addToast('Current PIN is incorrect.', 'error'); return;
        }
        const newHash = await hashPin(pinForm.newPin);
        const ok = await updateSettings({ ...settings, incomePinEnabled: true, incomePinHash: newHash }, 'PIN changed');
        setPinWorking(false);
        if (ok) closePin();
    };

    const handleDisablePin = async () => {
        if (settings.incomePinHash) {
            if (!/^[0-9]{4}$/.test(pinForm.currentPin)) {
                addToast('Enter your current 4-digit PIN to disable.', 'error'); return;
            }
            setPinWorking(true);
            const currentHash = await hashPin(pinForm.currentPin);
            if (currentHash !== settings.incomePinHash) {
                setPinWorking(false); addToast('Current PIN is incorrect.', 'error'); return;
            }
        }
        setPinWorking(true);
        const ok = await updateSettings({ ...settings, incomePinEnabled: false, incomePinHash: null }, 'Income PIN is off');
        setPinWorking(false);
        if (ok) closePin();
    };

    /** Empties the app in one step, all or nothing, after keeping a copy. */
    const startOver = async (what: 'clear' | 'reset') => {
        if (!user) return;
        setWorking(true);
        try {
            const before = await snapshot(what === 'clear' ? 'before-clear' : 'before-reset');
            await restoreUserData(user.id, {
                transactions: [], budgets: [], goals: [], settings,
                categories: what === 'clear' ? categories : DEFAULT_CATEGORIES.map(c => ({ ...c, id: crypto.randomUUID() })),
            });
            addToast(
                what === 'clear' ? 'Entries, budgets and goals cleared.' : 'Back to the default categories.',
                'info',
                before === null ? undefined : { label: 'Undo', run: () => void restoreSnapshot(before) },
            );
        } catch (err) {
            console.error('Starting over failed:', err);
            addToast(`Nothing was cleared. ${err instanceof Error ? err.message : String(err)}`, 'error');
        } finally {
            await refreshData();
            setWorking(false);
            setConfirmDialog(null);
        }
    };

    const handleSignOut = async () => {
        const problem = await signOut();
        if (problem) addToast(problem, 'error');
    };

    const displayName = user?.email?.split('@')[0] ?? 'User';
    const initial = displayName[0]?.toUpperCase() ?? 'U';

    const pinInput = (id: 'currentPin' | 'newPin' | 'confirmPin', label: string) => (
        <Field label={label} htmlFor={`pin-${id}`}>
            <Input
                id={`pin-${id}`}
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={4}
                value={pinForm[id]}
                onChange={e => setPinForm(p => ({ ...p, [id]: e.target.value.replace(/[^0-9]/g, '') }))}
                placeholder="••••"
                className="num tracking-[0.3em]"
            />
        </Field>
    );

    return (
        <div className="mx-auto max-w-[1120px] lg:px-4">
            <h1 className="mb-6 text-title-lg font-semibold text-ink">Settings</h1>

            {FEATURES.auth && (
                <SettingsSection title="Account" description="Your data is kept in your account, so any device you sign in on shows the same.">
                    <div className="flex flex-wrap items-center gap-3">
                        <span className="w-10 h-10 rounded-full border border-line-strong flex items-center justify-center text-body font-semibold text-ink shrink-0">
                            {initial}
                        </span>
                        <span className="flex-1 min-w-48">
                            <span className="block text-body text-ink truncate">{displayName}</span>
                            <span className="block text-label text-ink-faint truncate">{user?.email}</span>
                        </span>
                        <Button variant="secondary" onClick={() => setPasswordOpen(true)}>Change password</Button>
                        <Button variant="secondary" onClick={() => void handleSignOut()}>
                            <LogOut className="w-4 h-4" strokeWidth={1.75} /> Sign out
                        </Button>
                    </div>
                </SettingsSection>
            )}

            <SettingsSection title="Appearance">
                <Segmented aria-label="Theme" value={preference} onChange={setPreference} options={themeOptions} />
            </SettingsSection>

            <SettingsSection title="Your month" description="The day budgets, pace and Insights start again.">
                <CycleStartPicker />
            </SettingsSection>

            <SettingsSection title="Money">
                <form onSubmit={handleSave}>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Field label="Currency" htmlFor="currency-select" hint="Amounts already logged aren't converted.">
                            <Select id="currency-select" value={currency} onChange={e => setDraft(d => ({ ...d, currency: e.target.value }))}>
                                {CURRENCIES.map(c => (
                                    <option key={c.code} value={c.code}>{c.symbol} {c.name} ({c.code})</option>
                                ))}
                            </Select>
                        </Field>
                        {isIncomeLocked ? (
                            <p className="text-label text-ink-faint sm:self-center">Unlock income to change your income goal.</p>
                        ) : (
                            <Field label="Monthly income goal" htmlFor="income-goal" optional>
                                <AmountField id="income-goal" value={goal} onChange={text => setDraft(d => ({ ...d, goal: text }))} />
                            </Field>
                        )}
                    </div>
                    {moneyChanged && (
                        <div className="flex gap-2 mt-4">
                            <Button type="submit" variant="primary" loading={savingMoney}>Save</Button>
                            <Button type="button" variant="ghost" onClick={() => setDraft({})}>Undo</Button>
                        </div>
                    )}
                </form>
            </SettingsSection>

            <SettingsSection title="Income privacy" description="Hides income figures behind a 4-digit PIN. The data itself isn't encrypted.">
                {pinOpen === null ? (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                        <p className="text-body text-ink mr-auto">
                            {settings.incomePinEnabled ? 'On. Lock it from the account menu.' : 'Off'}
                        </p>
                        {settings.incomePinEnabled ? (
                            <div className="flex gap-2">
                                <Button variant="secondary" size="sm" onClick={() => setPinOpen('change')}>Change PIN</Button>
                                <Button variant="ghost" size="sm" onClick={() => setPinOpen('off')}>Turn off</Button>
                            </div>
                        ) : (
                            <Button variant="secondary" size="sm" onClick={() => setPinOpen('set')}>Turn on</Button>
                        )}
                    </div>
                ) : (
                    <form onSubmit={e => { e.preventDefault(); void (pinOpen === 'set' ? handleEnablePin() : pinOpen === 'change' ? handleChangePin() : handleDisablePin()); }}>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            {pinOpen !== 'set' && pinInput('currentPin', 'Current PIN')}
                            {pinOpen !== 'off' && pinInput('newPin', pinOpen === 'change' ? 'New PIN' : 'PIN')}
                            {pinOpen !== 'off' && pinInput('confirmPin', 'PIN again')}
                        </div>
                        <div className="flex gap-2 mt-4">
                            <Button type="submit" variant={pinOpen === 'off' ? 'secondary' : 'primary'} loading={pinWorking}>
                                {pinOpen === 'set' ? 'Turn on PIN' : pinOpen === 'change' ? 'Change PIN' : 'Turn off PIN'}
                            </Button>
                            <Button type="button" variant="ghost" onClick={closePin}>Cancel</Button>
                        </div>
                    </form>
                )}
            </SettingsSection>

            <SettingsSection title="AI" description="Your own keys. Pace calls OpenRouter, Deepgram and Google straight from this device.">
                <AiSection />
            </SettingsSection>

            {agentAccess && (
                <SettingsSection title="Voice agent" description="Let Claude or another voice agent answer from your data and add or change things for you. Every change is listed here and can be undone.">
                    <AgentSection agent={agentAccess} />
                </SettingsSection>
            )}

            <SettingsSection
                title="Backups"
                description={FEATURES.cloudSync
                    ? 'Your account keeps your data. A backup file is an extra copy you control.'
                    : 'Everything lives in this browser. Keep a copy somewhere else.'}
            >
                <BackupSection />
            </SettingsSection>

            <SettingsSection title="Start over" description="Both ask first and can be undone." tone="danger">
                <div className="divide-y divide-line">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3">
                        <div>
                            <p className="text-body text-ink font-medium">Clear entries, budgets and goals</p>
                            <p className="text-label text-ink-faint mt-0.5">Categories and settings stay.</p>
                        </div>
                        <Button variant="secondary" onClick={() => setConfirmDialog('clear')} disabled={working} className="whitespace-nowrap">
                            <Trash2 className="w-4 h-4 text-danger-ink" strokeWidth={1.75} />
                            <span className="text-danger-ink">{working && confirmDialog === 'clear' ? 'Clearing…' : 'Clear data'}</span>
                        </Button>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3">
                        <div>
                            <p className="text-body text-ink font-medium">Reset everything</p>
                            <p className="text-label text-ink-faint mt-0.5">Clears all data and restores the default categories.</p>
                        </div>
                        <Button variant="secondary" onClick={() => setConfirmDialog('reset')} disabled={working} className="whitespace-nowrap">
                            <RefreshCw className="w-4 h-4 text-danger-ink" strokeWidth={1.75} />
                            <span className="text-danger-ink">{working && confirmDialog === 'reset' ? 'Resetting…' : 'Reset'}</span>
                        </Button>
                    </div>
                </div>
            </SettingsSection>

            <div className="pt-4 flex flex-wrap items-center justify-between gap-x-4">
                <p className="py-2 unit-label text-ink-faint">
                    Pace 2.2 · {FEATURES.auth ? 'In your account' : 'On this device'}
                </p>
                {FEATURES.auth && (
                    <a href="/welcome/" className="inline-flex h-11 items-center text-label font-medium text-ink-dim hover:text-ink transition-colors">What is Pace?</a>
                )}
            </div>

            <Sheet isOpen={confirmDialog === 'clear'} onClose={() => setConfirmDialog(null)} title="Clear entries, budgets and goals?">
                <div className="p-5 space-y-4">
                    <p className="text-ink-dim text-body">Every entry, budget and goal is deleted. Categories and settings stay. A copy is kept on this device first, so you can undo it.</p>
                    <div className="flex gap-2.5">
                        <Button variant="secondary" className="flex-1" onClick={() => setConfirmDialog(null)}>Keep everything</Button>
                        <Button variant="danger" className="flex-1" onClick={() => void startOver('clear')} loading={working}>Clear data</Button>
                    </div>
                </div>
            </Sheet>

            <Sheet isOpen={confirmDialog === 'reset'} onClose={() => setConfirmDialog(null)} title="Reset everything?">
                <div className="p-5 space-y-4">
                    <p className="text-ink-dim text-body">All entries, budgets, goals and custom categories are deleted and the default categories come back. A copy is kept on this device first, so you can undo it.</p>
                    <div className="flex gap-2.5">
                        <Button variant="secondary" className="flex-1" onClick={() => setConfirmDialog(null)}>Keep everything</Button>
                        <Button variant="danger" className="flex-1" onClick={() => void startOver('reset')} loading={working}>Reset</Button>
                    </div>
                </div>
            </Sheet>

            <Sheet isOpen={passwordOpen} onClose={() => setPasswordOpen(false)} title="Change your password">
                <div className="p-5">
                    <NewPasswordForm onDone={() => { setPasswordOpen(false); addToast('Password changed'); }} />
                </div>
            </Sheet>
        </div>
    );
}
