import { useState } from 'react';
import { useApp } from '@/shared/context/AppContext';
import { Segmented } from '@/shared/ui/Segmented';
import { Select } from '@/shared/ui/Input';
import { MAX_START_DAY, ordinal, periodLabel, periodOf } from '@/shared/lib/cycle';

type Mode = 'first' | 'payday';

/** Calendar months, or months that start on payday. Saves as soon as it changes. */
export function CycleStartPicker({ id = 'cycle-start-day' }: { id?: string }) {
    const { settings, setCycleStartDay } = useApp();
    const startDay = settings.cycleStartDay;
    const [wantsPayday, setWantsPayday] = useState(false);
    const [saving, setSaving] = useState(false);
    const mode: Mode = startDay !== 1 || wantsPayday ? 'payday' : 'first';

    const save = async (day: number) => {
        setSaving(true);
        await setCycleStartDay(day);
        setSaving(false);
    };

    const onMode = (next: Mode) => {
        setWantsPayday(next === 'payday');
        if (next === 'first' && startDay !== 1) void save(1);
    };

    return (
        <div className="space-y-3">
            <Segmented<Mode>
                aria-label="Month starts on"
                value={mode}
                onChange={onMode}
                options={[{ value: 'first', label: 'The 1st' }, { value: 'payday', label: 'Payday' }]}
            />
            {mode === 'payday' && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <label htmlFor={id} className="text-body text-ink-dim">Paid on the</label>
                    <Select
                        id={id}
                        className="w-36"
                        value={startDay === 1 ? '' : String(startDay)}
                        disabled={saving}
                        onChange={e => void save(Number(e.target.value))}
                    >
                        {startDay === 1 && <option value="" disabled>Pick a day</option>}
                        {Array.from({ length: MAX_START_DAY - 1 }, (_, i) => i + 2).map(day => (
                            <option key={day} value={day}>{ordinal(day)}</option>
                        ))}
                    </Select>
                </div>
            )}
            <p className="text-label text-ink-faint">
                {startDay === 1
                    ? mode === 'payday' ? 'Pick the day your salary usually lands.' : 'Budgets and pace run from the 1st to the last day of each month.'
                    : `This month runs ${periodLabel(periodOf(new Date(), startDay), startDay)}. Paid on the 29th–31st? Pick the 28th.`}
            </p>
        </div>
    );
}
