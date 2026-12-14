import { describe, expect, it } from 'vitest';
import { backupDue, backupFileName, buildBackup, fingerprint, mergeBackup, onlyInFile, validateBackup, type BackupData } from '@/shared/lib/backup';

const data: BackupData = {
    transactions: [{ id: 't1', amount: 120, type: 'expense', categoryId: 'c1', description: 'Lunch', date: '2026-12-10' }],
    categories: [{ id: 'c1', name: 'Food', icon: 'food', color: '#c00', type: 'expense' }],
    budgets: [{ id: 'b1', name: 'Food', categoryIds: ['c1'], amount: 5000, month: '2026-12', timelineType: 'monthly' }],
    goals: [],
    settings: { currency: 'INR', currencySymbol: '₹' },
};

describe('validateBackup', () => {
    it('round-trips what buildBackup writes', () => {
        const backup = buildBackup(data, new Date('2026-12-11T10:00:00Z'));
        const result = validateBackup(JSON.parse(JSON.stringify(backup)));
        expect(result).toEqual({ ok: true, value: backup });
    });

    it('reads v1 files, which had no app field and sometimes no goals', () => {
        const v1: Record<string, unknown> = { ...data, version: '1.1', exportDate: '2026-01-01T00:00:00Z' };
        delete v1.goals;
        const result = validateBackup(v1);
        expect(result.ok && result.value.goals).toEqual([]);
        expect(result.ok && result.value.version).toBe('1.1');
    });

    it('names what is wrong instead of restoring damaged data', () => {
        expect(validateBackup([])).toEqual({ ok: false, reason: 'not a Pace backup.' });
        expect(validateBackup({ ...data, transactions: undefined })).toEqual({ ok: false, reason: 'it has no transactions list.' });
        const bad = { ...data, transactions: [...data.transactions, { id: 't2', amount: 'ten', type: 'expense', categoryId: 'c1', date: '2026-12-10' }] };
        expect(validateBackup(bad)).toEqual({ ok: false, reason: 'transaction 2 is damaged.' });
        expect(validateBackup({ ...data, budgets: [{ id: 'b', amount: 1 }] })).toEqual({ ok: false, reason: 'a budget is damaged.' });
    });
});

describe('fingerprint', () => {
    it('changes with the data and only with the data', () => {
        const same = fingerprint(JSON.parse(JSON.stringify(data)));
        expect(fingerprint(data)).toBe(same);
        const edited = { ...data, transactions: [{ ...data.transactions[0], amount: 121 }] };
        expect(fingerprint(edited)).not.toBe(same);
    });
});

describe('backupDue', () => {
    const today = new Date(2026, 11, 11);

    it('asks once there is something worth keeping and it changed', () => {
        expect(backupDue(null, 'a', 4, today)).toBe(false);
        expect(backupDue(null, 'a', 5, today)).toBe(true);
        expect(backupDue({ at: new Date(2026, 11, 1).toISOString(), fingerprint: 'a' }, 'a', 50, today)).toBe(false);
    });

    it('asks a week after the last backup', () => {
        expect(backupDue({ at: new Date(2026, 11, 5).toISOString(), fingerprint: 'a' }, 'b', 50, today)).toBe(false);
        expect(backupDue({ at: new Date(2026, 11, 4).toISOString(), fingerprint: 'a' }, 'b', 50, today)).toBe(true);
    });

    it('names files by local date', () => {
        expect(backupFileName(new Date(2026, 0, 5, 23, 30))).toBe('pace-backup-2026-01-05.json');
    });

    it('counts what writing over a chosen file would lose', () => {
        const file = JSON.stringify(buildBackup(data));
        expect(onlyInFile(file, data)).toBe(0);
        expect(onlyInFile(file, { ...data, transactions: [] })).toBe(1);
        expect(onlyInFile('', data)).toBe(0);
        expect(onlyInFile('{"a":1}', data)).toBe(0);
    });

    it('refuses dates and goals the app could not show', () => {
        expect(validateBackup({ ...data, goals: [{}] })).toEqual({ ok: false, reason: 'a goal is damaged.' });
        expect(validateBackup({ ...data, transactions: [{ ...data.transactions[0], date: '2026-02-30' }] })).toEqual({ ok: false, reason: 'transaction 1 is damaged.' });
        expect(validateBackup({ ...data, budgets: [{ ...data.budgets[0], month: 'soon' }] })).toEqual({ ok: false, reason: 'a budget is damaged.' });
        const undated = validateBackup({ ...data, exportDate: 'junk' });
        expect(undated.ok && undated.value.exportDate).toBe('');
    });
});

describe('reading settings from a file', () => {
    const settingsOf = (settings: unknown) => {
        const result = validateBackup({ ...data, settings });
        return result.ok ? result.value.settings : null;
    };
    it('keeps what the app can show and drops the rest', () => {
        expect(settingsOf({ currency: 'XXX', currencySymbol: '?', monthlyIncomeGoal: 'lots', cycleStartDay: 99 })).toEqual({ cycleStartDay: 28 });
        expect(settingsOf({ currency: 'USD', currencySymbol: 'wrong' })).toEqual({ currency: 'USD', currencySymbol: '$' });
    });
    it('never turns on a PIN that has no code behind it', () => {
        expect(settingsOf({ incomePinEnabled: true })).toEqual({ incomePinEnabled: false, incomePinHash: null });
    });
});

describe('mergeBackup', () => {
    const settings = { currency: 'INR', currencySymbol: '₹', monthlyIncomeGoal: 0, incomePinEnabled: false, incomePinHash: null, cycleStartDay: 1, theme: 'dark' as const };
    const here = {
        ...data, settings, budgets: [],
        transactions: [{ ...data.transactions[0], id: 'mine', categoryId: 'food', date: '2026-12-12' }],
        categories: [{ ...data.categories[0], id: 'food', name: 'food ' }],
    };
    const today = new Date(2026, 11, 14);

    it('matches categories by name and keeps ids, links and the order of days', () => {
        const file = buildBackup({ ...data, transactions: [{ ...data.transactions[0], budgetId: 'b1' }] });
        const { data: merged, added } = mergeBackup(file, here, today);
        expect(merged.categories).toHaveLength(1);
        expect(merged.transactions.map(t => [t.id, t.categoryId, t.budgetId])).toEqual([['mine', 'food', undefined], ['t1', 'food', 'b1']]);
        expect(merged.budgets[0].categoryIds).toEqual(['food']);
        expect(merged.settings).toBe(settings);
        expect(added.transactions).toHaveLength(1);
    });
    it('adds nothing the second time', () => {
        const file = buildBackup(data);
        const once = mergeBackup(file, here, today).data;
        const twice = mergeBackup(file, once, today);
        expect(twice.data).toEqual(once);
        expect(twice.added).toEqual({ transactions: [], budgets: [], goals: [] });
    });
});
