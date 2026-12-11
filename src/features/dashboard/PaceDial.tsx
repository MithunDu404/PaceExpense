import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { addDays, format } from 'date-fns';
import type { PaceModel } from '@/features/dashboard/usePaceModel';
import { Money } from '@/shared/ui/Money';
import { useFormatCurrency } from '@/shared/hooks/useData';


/** Home's signature: one tick per day, spend inside budgets as a stepped trace,
 * the even-pace guide, and the Today needle. Drag (or arrow keys) to read a day. */
export function PaceDial({ model }: { model: PaceModel }) {
    const { daysInMonth: n, day, cumulative, target } = model;
    const fmt = useFormatCurrency();
    const [scrub, setScrub] = useState<number | null>(null);

    const last = cumulative[cumulative.length - 1] ?? 0;
    const max = Math.max(target ?? 0, last) * 1.08 || 1;
    const y = (v: number) => 100 - (v / max) * 92;

    let trace = `M0 ${y(0)}`;
    let prev = 0;
    cumulative.forEach((value, i) => {
        trace += ` L${i} ${y(prev)} L${i} ${y(value)}`;
        prev = value;
    });
    trace += ` L${day} ${y(prev)}`;
    const area = `${trace} L${day} 100 L0 100 Z`;

    const shown = scrub ?? day;
    const shownSpent = cumulative[shown - 1] ?? 0;
    const shownPace = target === null ? null : Math.round((target * shown) / n);
    const dateOf = (d: number) => addDays(model.start, d - 1);
    const label = format(dateOf(shown), 'dd MMM').toUpperCase();

    const onPointer = (e: PointerEvent<HTMLDivElement>) => {
        const rect = e.currentTarget.getBoundingClientRect();
        setScrub(Math.min(day, Math.max(1, Math.ceil(((e.clientX - rect.left) / rect.width) * n))));
    };

    const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
        const step = { ArrowLeft: -1, ArrowRight: 1, Home: -n, End: n }[e.key];
        if (step === undefined) return;
        e.preventDefault();
        setScrub(Math.min(day, Math.max(1, shown + step)));
    };

    return (
        <div className="mt-8">
            <div className="unit-label flex h-[18px] items-baseline justify-between text-ink-faint mb-2.5" aria-hidden="true">
                <span>{scrub ? label : `Today · ${label}`}</span>
                <span>
                    <Money amount={shownSpent} trimZero className="text-ink" />
                    {shownPace !== null && (
                        <>
                            {' / pace '}
                            <Money amount={shownPace} trimZero className="text-ink" />
                        </>
                    )}
                </span>
            </div>
            <div
                className="relative h-[132px] cursor-crosshair select-none touch-pan-y"
                role="slider"
                tabIndex={0}
                aria-label="Spending pace by day"
                aria-valuemin={1}
                aria-valuemax={day}
                aria-valuenow={shown}
                aria-valuetext={`${label}: spent ${fmt(shownSpent)}${shownPace !== null ? `, even pace ${fmt(shownPace)}` : ''}`}
                onPointerDown={onPointer}
                onPointerMove={onPointer}
                onPointerLeave={() => setScrub(null)}
                onPointerCancel={() => setScrub(null)}
                onPointerUp={e => e.pointerType !== 'mouse' && setScrub(null)}
                onKeyDown={onKey}
                onBlur={() => setScrub(null)}
            >
                <svg viewBox={`0 0 ${n} 100`} preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 h-full w-full overflow-visible">
                    {target !== null && (
                        <>
                            <line x1={0} y1={y(target)} x2={n} y2={y(target)} stroke="var(--color-line)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                            <line x1={0} y1={y(0)} x2={n} y2={y(target)} stroke="var(--color-line-strong)" strokeDasharray="3 4" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                        </>
                    )}
                    <path d={area} fill="var(--color-well)" />
                    {Array.from({ length: n }, (_, i) => {
                        const d = i + 1;
                        return (
                            <line
                                key={d}
                                x1={i + 0.5}
                                x2={i + 0.5}
                                y1={100}
                                y2={d === 1 || d % 7 === 1 ? 86 : 93}
                                stroke={d <= day ? 'var(--color-ink-dim)' : 'var(--color-line-strong)'}
                                strokeWidth={1}
                                vectorEffect="non-scaling-stroke"
                            />
                        );
                    })}
                    <path d={trace} fill="none" stroke="var(--color-ink)" strokeWidth={1.75} vectorEffect="non-scaling-stroke" />
                    {scrub !== null && (
                        <line x1={scrub - 0.5} x2={scrub - 0.5} y1={0} y2={100} stroke="var(--color-ink-dim)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                    )}
                    <line x1={day} x2={day} y1={-4} y2={100} stroke="var(--color-accent)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
                </svg>
                <span className="absolute -top-[5px] -ml-[5px] h-2.5 w-2.5 rounded-[2px] bg-accent" style={{ left: `${(day / n) * 100}%` }} aria-hidden="true" />
            </div>
            <div className="unit-label relative mt-2 h-[18px] text-ink-faint" aria-hidden="true">
                {[1, 8, 15, 22, 29].filter(d => d <= n).map(d => (
                    <span key={d} className="absolute -translate-x-1/2" style={{ left: `${((d - 0.5) / n) * 100}%` }}>{format(dateOf(d), 'dd')}</span>
                ))}
            </div>
        </div>
    );
}
