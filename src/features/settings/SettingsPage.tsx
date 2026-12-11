import { useState, useEffect } from 'react';
import {
    RefreshCw, Download, Upload, LogOut, Trash2, Sun, Moon, Monitor, HardDrive,
} from 'lucide-react';
import { useApp } from '@/shared/context/AppContext';
import { useAuth } from '@/shared/context/AuthContext';
import { useTheme, type ThemePreference } from '@/shared/context/ThemeContext';
import type { AppSettings, Budget, Category, Transaction, Goal } from '@/shared/types';
import {
    clearAllUserData, clearAllCategories, initializeUserData,
    saveCategory, saveTransaction, saveBudget, saveGoal, saveSettings,
} from '@/shared/data/db';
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

interface BackupShape {
    transactions: Transaction[];
    categories: Category[];
    budgets: Budget[];
    goals?: Goal[];
    settings: Partial<AppSettings>;
    version?: string;
    exportDate?: string;
}

function validateBackup(data: unknown): { ok: true; value: BackupShape } | { ok: false; reason: string } {
    if (typeof data !== 'object' || data === null) return { ok: false, reason: 'File is not a valid JSON object.' };
    const d = data as Record<string, unknown>;
    if (!Array.isArray(d.transactions)) return { ok: false, reason: 'Missing or invalid "transactions" array.' };
    if (!Array.isArray(d.categories)) return { ok: false, reason: 'Missing or invalid "categories" array.' };
    if (!Array.isArray(d.budgets)) return { ok: false, reason: 'Missing or invalid "budgets" array.' };
    if (d.goals !== undefined && !Array.isArray(d.goals)) return { ok: false, reason: 'Invalid "goals" array.' };
    if (typeof d.settings !== 'object' || d.settings === null) return { ok: false, reason: 'Missing or invalid "settings" object.' };
    return {
        ok: true,
        value: {
            transactions: d.transactions as Transaction[],
            categories: d.categories as Category[],
            budgets: d.budgets as Budget[],
            goals: (Array.isArray(d.goals) ? d.goals : []) as Goal[],
            settings: d.settings as Partial<AppSettings>,
            version: typeof d.version === 'string' ? d.version : undefined,
            exportDate: typeof d.exportDate === 'string' ? d.exportDate : undefined,
        },
    };
}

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
        settings, updateSettings, addToast,
        transactions, categories, budgets, goals,
        refreshData,
    } = useApp();
    const { user, signOut } = useAuth();
    const { preference, setPreference } = useTheme();
    const [form, setForm] = useState<AppSettings>({ ...settings });
    const [working, setWorking] = useState(false);
    const [pinForm, setPinForm] = useState({ currentPin: '', newPin: '', confirmPin: '' });
    const [pinWorking, setPinWorking] = useState(false);
    const [confirmDialog, setConfirmDialog] = useState<null | 'clear' | 'reset'>(null);
    const [importPreview, setImportPreview] = useState<BackupShape | null>(null);
    const [importing, setImporting] = useState(false);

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

    const handleExport = () => {
        const data = {
            transactions,
            categories,
            budgets,
            goals,
            settings,
            exportDate: new Date().toISOString(),
            version: '1.1',
        };
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `pace-backup-${new Date().toISOString().split('T')[0]}.json`;
        a.click();
        URL.revokeObjectURL(url);
        addToast('Data exported successfully!');
    };

    const handleImportPick = () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        input.onchange = (e) => {
            const file = (e.target as HTMLInputElement).files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (ev) => {
                let parsed: unknown;
                try {
                    parsed = JSON.parse(ev.target?.result as string);
                } catch {
                    addToast('Invalid backup file: not valid JSON.', 'error');
                    return;
                }
                const result = validateBackup(parsed);
                if (!result.ok) {
                    addToast(`Invalid backup file: ${result.reason}`, 'error');
                    return;
                }
                setImportPreview(result.value);
            };
            reader.readAsText(file);
        };
        input.click();
    };

    const confirmImport = async () => {
        if (!importPreview || !user) return;
        setImporting(true);
        try {
            // Categories: skip any whose name already exists locally; build an
            // old-id -> resolved-id map so transactions/budgets/goals can be remapped.
            const existingByName = new Map(categories.map(c => [c.name.trim().toLowerCase(), c.id]));
            const categoryIdMap = new Map<string, string>();
            for (const cat of importPreview.categories) {
                const key = cat.name.trim().toLowerCase();
                const existingId = existingByName.get(key);
                if (existingId) {
                    categoryIdMap.set(cat.id, existingId);
                } else {
                    const newId = crypto.randomUUID();
                    categoryIdMap.set(cat.id, newId);
                    existingByName.set(key, newId);
                    await saveCategory(user.id, { ...cat, id: newId });
                }
            }

            for (const t of importPreview.transactions) {
                const mappedCategoryId = categoryIdMap.get(t.categoryId) ?? t.categoryId;
                await saveTransaction(user.id, { ...t, id: crypto.randomUUID(), categoryId: mappedCategoryId, budgetId: undefined });
            }

            for (const b of importPreview.budgets) {
                const mappedCategoryIds = b.categoryIds.map(id => categoryIdMap.get(id) ?? id);
                await saveBudget(user.id, { ...b, id: crypto.randomUUID(), categoryIds: mappedCategoryIds });
            }

            for (const g of (importPreview.goals ?? [])) {
                const mappedCategoryId = g.categoryId ? (categoryIdMap.get(g.categoryId) ?? g.categoryId) : undefined;
                await saveGoal(user.id, {
                    ...g,
                    id: crypto.randomUUID(),
                    categoryId: mappedCategoryId,
                });
            }

            if (importPreview.settings.currency && importPreview.settings.currencySymbol) {
                await saveSettings(user.id, {
                    ...settings,
                    currency: importPreview.settings.currency,
                    currencySymbol: importPreview.settings.currencySymbol,
                    monthlyIncomeGoal: importPreview.settings.monthlyIncomeGoal ?? settings.monthlyIncomeGoal,
                    // The backup's monthly budgets are keyed to its own month start.
                    cycleStartDay: importPreview.settings.cycleStartDay ?? settings.cycleStartDay,
                });
            }

            await refreshData();
            const goalCount = importPreview.goals?.length ?? 0;
            const goalSummary = goalCount > 0 ? `, ${goalCount} goals` : '';
            addToast(`Imported ${importPreview.transactions.length} transactions, ${importPreview.categories.length} categories, ${importPreview.budgets.length} budgets${goalSummary}.`);
            setImportPreview(null);
        } catch (err) {
            console.error('Import failed:', err);
            await refreshData();
            addToast(`Import failed partway through, some records may have been added. ${err instanceof Error ? err.message : String(err)}`, 'error');
        } finally {
            setImporting(false);
        }
    };

    const handleClearAll = async () => {
        if (!user) return;
        setWorking(true);
        try {
            await clearAllUserData(user.id);
            await refreshData();
            addToast('All data cleared.', 'info');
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
            await clearAllUserData(user.id);
            await clearAllCategories(user.id);
            await initializeUserData(user.id);
            await refreshData();
            addToast('Reset to defaults!');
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

            <SettingsSection title="Account" description={FEATURES.auth ? 'Your data syncs to your account.' : 'No account: entries live in this browser only. Export a backup before clearing browser data.'}>
                <div className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-full border border-line-strong flex items-center justify-center text-body font-semibold text-ink shrink-0">
                        {FEATURES.auth ? initial : <HardDrive className="w-4 h-4 text-ink-dim" strokeWidth={1.5} />}
                    </span>
                    <span className="flex-1 min-w-0">
                        <span className="block text-body text-ink truncate">{FEATURES.auth ? displayName : 'This device'}</span>
                        <span className="block text-label text-ink-faint truncate">{FEATURES.auth ? user?.email : 'Offline, in this browser'}</span>
                    </span>
                    {FEATURES.auth && (
                        <Button variant="secondary" onClick={signOut}>
                            <LogOut className="w-4 h-4" strokeWidth={1.75} /> Sign out
                        </Button>
                    )}
                </div>
                {FEATURES.auth && <div className="mt-4"><OfflineAppCard /></div>}
            </SettingsSection>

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
                    ? 'Income is behind a PIN. Lock and unlock it from the account menu.'
                    : 'Put income figures behind a 4-digit PIN, for when someone is looking over your shoulder.'}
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

            <SettingsSection title="Your data" description="A backup is one JSON file. Importing merges it into what's here.">
                <p className="text-body text-ink-dim">
                    <span className="num text-ink font-medium">{transactions.length}</span> entries ·{' '}
                    <span className="num text-ink font-medium">{categories.length}</span> categories ·{' '}
                    <span className="num text-ink font-medium">{budgets.length}</span> budgets
                </p>
                <div className="flex flex-wrap gap-2 mt-4">
                    <Button variant="secondary" onClick={handleExport}>
                        <Download className="w-4 h-4" strokeWidth={1.75} /> Export backup
                    </Button>
                    <Button variant="secondary" onClick={handleImportPick}>
                        <Upload className="w-4 h-4" strokeWidth={1.75} /> Import backup
                    </Button>
                </div>
            </SettingsSection>

            <SettingsSection title="Start over" description="Both ask first, and neither can be undone." tone="danger">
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
                Pace v2.0.4 · {FEATURES.auth ? 'Cloud sync' : 'Offline, IndexedDB'}
            </p>

            <Sheet isOpen={confirmDialog === 'clear'} onClose={() => setConfirmDialog(null)} title="Clear all data?">
                <div className="p-5 space-y-4">
                    <p className="text-ink-dim text-body">Every entry, budget and goal is deleted. Categories and settings stay. This can't be undone, so export a backup first if you might want them back.</p>
                    <div className="flex gap-2.5">
                        <Button variant="secondary" className="flex-1" onClick={() => setConfirmDialog(null)}>Keep everything</Button>
                        <Button variant="danger" className="flex-1" onClick={handleClearAll} loading={working}>Clear data</Button>
                    </div>
                </div>
            </Sheet>

            <Sheet isOpen={confirmDialog === 'reset'} onClose={() => setConfirmDialog(null)} title="Reset workspace?">
                <div className="p-5 space-y-4">
                    <p className="text-ink-dim text-body">All entries, budgets, goals and custom categories are deleted and the default categories come back. This can't be undone.</p>
                    <div className="flex gap-2.5">
                        <Button variant="secondary" className="flex-1" onClick={() => setConfirmDialog(null)}>Keep everything</Button>
                        <Button variant="danger" className="flex-1" onClick={handleResetSampleData} loading={working}>Reset</Button>
                    </div>
                </div>
            </Sheet>

            <Sheet isOpen={!!importPreview} onClose={() => setImportPreview(null)} title="Import backup?">
                {importPreview && (
                    <div className="p-5 space-y-4">
                        <div className="border-l-2 border-line-strong pl-3 space-y-1.5 text-label">
                            <p className="text-ink-dim"><span className="text-ink font-medium">{importPreview.transactions.length}</span> transactions — merged in</p>
                            <p className="text-ink-dim"><span className="text-ink font-medium">{importPreview.categories.length}</span> categories — existing names skipped</p>
                            <p className="text-ink-dim"><span className="text-ink font-medium">{importPreview.budgets.length}</span> budgets — merged in</p>
                            {importPreview.goals && importPreview.goals.length > 0 && (
                                <p className="text-ink-dim"><span className="text-ink font-medium">{importPreview.goals.length}</span> goals — merged in</p>
                            )}
                            {importPreview.settings.currency && (
                                <p className="text-ink-dim">Currency, income goal and month start — replace current values</p>
                            )}
                        </div>
                        <p className="text-ink-faint text-label">This can't be undone automatically — export a fresh backup first if you want a way back.</p>
                        <div className="flex gap-2.5">
                            <Button variant="secondary" className="flex-1" onClick={() => setImportPreview(null)}>Cancel</Button>
                            <Button variant="primary" className="flex-1" onClick={confirmImport} loading={importing}>Import</Button>
                        </div>
                    </div>
                )}
            </Sheet>
        </div>
    );
}
