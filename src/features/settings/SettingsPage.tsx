import { useState, useEffect } from 'react';
import { RefreshCw, LogOut, Trash2, Sun, Moon, Monitor } from 'lucide-react';
import { useApp } from '@/shared/context/AppContext';
import { useAuth } from '@/shared/context/AuthContext';
import { useTheme, type ThemePreference } from '@/shared/context/ThemeContext';
import { useBackup } from '@/shared/context/BackupContext';
import type { AppSettings } from '@/shared/types';
import { agentAccess, clearAllUserData, clearAllCategories, initializeUserData } from '@/shared/data/db';
import { hashPin } from '@/shared/lib/security';
import { CURRENCIES } from '@/shared/lib/currency';
import { FEATURES } from '@/shared/lib/mode';
import { Button } from '@/shared/ui/Button';
import { Field } from '@/shared/ui/Field';
import { Input, Select } from '@/shared/ui/Input';
import { Segmented } from '@/shared/ui/Segmented';
import { Sheet } from '@/shared/ui/Sheet';
import { OfflineAppCard } from '@/features/settings/OfflineAppCard';
import { CycleStartPicker } from '@/features/settings/CycleStartPicker';
import { BackupSection } from '@/features/settings/BackupSection';
import { AiSection } from '@/features/settings/AiSection';
import { AgentSection } from '@/features/settings/AgentSection';

function SettingsSection({ title, description, tone, children }: { title: string; description: string; tone?: 'danger'; children: React.ReactNode }) {
    return (
        <section aria-label={title} className="grid gap-4 py-6 border-t border-line lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-10">
            <div>
                <h2 className={tone === 'danger' ? 'text-body font-semibold text-danger-ink' : 'text-body font-semibold text-ink'}>{title}</h2>
                <p className="text-label text-ink-faint mt-1 max-w-sm">{description}</p>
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
        settings, updateSettings, addToast, refreshData,
    } = useApp();
    const { snapshot, restoreSnapshot } = useBackup();
    const { user, signOut } = useAuth();
    const { preference, setPreference } = useTheme();
    const [form, setForm] = useState<AppSettings>({ ...settings });
    const [working, setWorking] = useState(false);
    const [pinForm, setPinForm] = useState({ currentPin: '', newPin: '', confirmPin: '' });
    const [pinWorking, setPinWorking] = useState(false);
    const [confirmDialog, setConfirmDialog] = useState<null | 'clear' | 'reset'>(null);

    useEffect(() => { setForm({ ...settings }); }, [settings]);
    const moneyChanged = form.currency !== settings.currency || form.monthlyIncomeGoal !== settings.monthlyIncomeGoal;

    const handleCurrencyChange = (code: string) => {
        const cur = CURRENCIES.find(c => c.code === code);
        if (cur) setForm(f => ({ ...f, currency: cur.code, currencySymbol: cur.symbol }));
    };

    const handleSave = async () => {
        await updateSettings(form);
    };

    const handleEnablePin = async () => {
        if (!/^[0-9]{4}$/.test(pinForm.newPin)) { addToast('PIN must be 4 digits.', 'error'); return; }
        if (pinForm.newPin !== pinForm.confirmPin) { addToast('PIN confirmation does not match.', 'error'); return; }
        setPinWorking(true);
        const pinHash = await hashPin(pinForm.newPin);
        const ok = await updateSettings({ ...settings, incomePinEnabled: true, incomePinHash: pinHash });
        setPinWorking(false);
        if (!ok) return;
        setPinForm({ currentPin: '', newPin: '', confirmPin: '' });
        addToast('Income PIN enabled.');
    };

    const handleChangePin = async () => {
        if (!settings.incomePinHash) { addToast('No existing PIN found.', 'error'); return; }
        if (!/^[0-9]{4}$/.test(pinForm.currentPin) || !/^[0-9]{4}$/.test(pinForm.newPin)) {
            addToast('PIN must be 4 digits.', 'error'); return;
        }
        if (pinForm.newPin !== pinForm.confirmPin) { addToast('PIN confirmation does not match.', 'error'); return; }
        setPinWorking(true);
        const currentHash = await hashPin(pinForm.currentPin);
        if (currentHash !== settings.incomePinHash) {
            setPinWorking(false); addToast('Current PIN is incorrect.', 'error'); return;
        }
        const newHash = await hashPin(pinForm.newPin);
        const ok = await updateSettings({ ...settings, incomePinEnabled: true, incomePinHash: newHash });
        setPinWorking(false);
        if (!ok) return;
        setPinForm({ currentPin: '', newPin: '', confirmPin: '' });
        addToast('Income PIN updated.');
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
        const ok = await updateSettings({ ...settings, incomePinEnabled: false, incomePinHash: null });
        setPinWorking(false);
        if (!ok) return;
        setPinForm({ currentPin: '', newPin: '', confirmPin: '' });
        addToast('Income PIN disabled.', 'info');
    };

    const handleClearAll = async () => {
        if (!user) return;
        setWorking(true);
        try {
            const before = await snapshot('before-clear');
            await clearAllUserData(user.id);
            await refreshData();
            addToast('All data cleared.', 'info', before === null ? undefined : { label: 'Undo', run: () => void restoreSnapshot(before) });
        } catch (err) {
            console.error('Clear data failed:', err);
            addToast(`Could not clear data. ${err instanceof Error ? err.message : String(err)}`, 'error');
        } finally {
            setWorking(false);
            setConfirmDialog(null);
        }
    };

    const handleResetSampleData = async () => {
        if (!user) return;
        setWorking(true);
        try {
            const before = await snapshot('before-reset');
            await clearAllUserData(user.id);
            await clearAllCategories(user.id);
            await initializeUserData(user.id);
            await refreshData();
            addToast('Reset to the default categories.', 'info', before === null ? undefined : { label: 'Undo', run: () => void restoreSnapshot(before) });
        } catch (err) {
            console.error('Reset failed:', err);
            await refreshData();
            addToast(`Could not reset data. ${err instanceof Error ? err.message : String(err)}`, 'error');
        } finally {
            setWorking(false);
            setConfirmDialog(null);
        }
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
                <SettingsSection title="Account" description="Your data syncs to your account.">
                    <div className="flex items-center gap-3">
                        <span className="w-10 h-10 rounded-full border border-line-strong flex items-center justify-center text-body font-semibold text-ink shrink-0">
                            {initial}
                        </span>
                        <span className="flex-1 min-w-0">
                            <span className="block text-body text-ink truncate">{displayName}</span>
                            <span className="block text-label text-ink-faint truncate">{user?.email}</span>
                        </span>
                        <Button variant="secondary" onClick={signOut}>
                            <LogOut className="w-4 h-4" strokeWidth={1.75} /> Sign out
                        </Button>
                    </div>
                    <div className="mt-4"><OfflineAppCard /></div>
                </SettingsSection>
            )}

            <SettingsSection title="Appearance" description="Auto follows your device.">
                <Segmented aria-label="Theme" value={preference} onChange={setPreference} options={themeOptions} />
            </SettingsSection>

            <SettingsSection title="Your month" description="Budgets, pace and Insights reset on this day. Pick payday if your salary lands mid-month; it changes as soon as you choose.">
                <CycleStartPicker />
            </SettingsSection>

            <SettingsSection title="Money" description="The currency every amount is shown in, and the monthly income you plan around.">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Currency" htmlFor="currency-select">
                        <Select id="currency-select" value={form.currency} onChange={e => handleCurrencyChange(e.target.value)}>
                            {CURRENCIES.map(c => (
                                <option key={c.code} value={c.code}>{c.symbol} {c.name} ({c.code})</option>
                            ))}
                        </Select>
                    </Field>
                    <Field label="Monthly income goal" htmlFor="income-goal" hint="Used for the savings rate.">
                        <Input
                            id="income-goal"
                            type="number"
                            min="0"
                            step="1000"
                            leading={form.currencySymbol}
                            value={form.monthlyIncomeGoal}
                            onChange={e => setForm(f => ({ ...f, monthlyIncomeGoal: parseFloat(e.target.value) || 0 }))}
                            className="num"
                        />
                    </Field>
                </div>
                <Button variant="primary" className="mt-4" onClick={handleSave} disabled={!moneyChanged}>
                    Save changes
                </Button>
            </SettingsSection>

            <SettingsSection
                title="Income privacy"
                description={settings.incomePinEnabled
                    ? 'Income is behind a PIN. Lock and unlock it from the account menu. It only hides figures on screen; the data itself is not encrypted.'
                    : 'Put income figures behind a 4-digit PIN, for when someone is looking over your shoulder. It only hides figures on screen; the data itself is not encrypted.'}
            >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {settings.incomePinEnabled && pinInput('currentPin', 'Current PIN')}
                    {pinInput('newPin', settings.incomePinEnabled ? 'New PIN' : 'PIN')}
                    {pinInput('confirmPin', 'Confirm PIN')}
                </div>
                <div className="flex flex-wrap gap-2 mt-4">
                    {settings.incomePinEnabled ? (
                        <>
                            <Button variant="primary" onClick={handleChangePin} loading={pinWorking}>Change PIN</Button>
                            <Button variant="secondary" onClick={handleDisablePin} loading={pinWorking}>Turn off</Button>
                        </>
                    ) : (
                        <Button variant="primary" onClick={handleEnablePin} loading={pinWorking}>Turn on PIN</Button>
                    )}
                </div>
            </SettingsSection>

            <SettingsSection title="AI" description="Bring your own keys. Pace calls OpenRouter and Deepgram straight from this device.">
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
                    : 'Everything lives in this browser. Keep a copy somewhere else, so a cleared browser or a lost phone can’t take it with it.'}
            >
                <BackupSection />
            </SettingsSection>

            <SettingsSection title="Start over" description="Both ask first, and both can be undone from the toast or from Backups." tone="danger">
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

            <p className="pt-6 unit-label text-ink-faint">
                Pace v2.1.0 · {FEATURES.auth ? 'Cloud sync' : 'On this device'}
            </p>

            <Sheet isOpen={confirmDialog === 'clear'} onClose={() => setConfirmDialog(null)} title="Clear all data?">
                <div className="p-5 space-y-4">
                    <p className="text-ink-dim text-body">Every entry, budget and goal is deleted. Categories and settings stay. A copy is kept on this device first, so you can undo it.</p>
                    <div className="flex gap-2.5">
                        <Button variant="secondary" className="flex-1" onClick={() => setConfirmDialog(null)}>Keep everything</Button>
                        <Button variant="danger" className="flex-1" onClick={handleClearAll} loading={working}>Clear data</Button>
                    </div>
                </div>
            </Sheet>

            <Sheet isOpen={confirmDialog === 'reset'} onClose={() => setConfirmDialog(null)} title="Reset workspace?">
                <div className="p-5 space-y-4">
                    <p className="text-ink-dim text-body">All entries, budgets, goals and custom categories are deleted and the default categories come back. A copy is kept on this device first, so you can undo it.</p>
                    <div className="flex gap-2.5">
                        <Button variant="secondary" className="flex-1" onClick={() => setConfirmDialog(null)}>Keep everything</Button>
                        <Button variant="danger" className="flex-1" onClick={handleResetSampleData} loading={working}>Reset</Button>
                    </div>
                </div>
            </Sheet>

        </div>
    );
}
