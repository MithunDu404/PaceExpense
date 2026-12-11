import { useMemo } from 'react';
import {
    BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
    PieChart, Pie, Cell, Legend,
} from 'recharts';
import type { CleanedMessage, ParsedChart } from '@/shared/types/chat';
import { useChartMotion } from '@/shared/hooks/usePrefersReducedMotion';

const CHART_COLORS = [
    'var(--color-income)',
    'var(--color-accent)',
    'var(--color-warn)',
    'var(--color-expense)',
];

function parseMessageContent(rawText: string): CleanedMessage {
    const chartRegex = /\[CHART_DATA:(.*?)\]/s;
    const match = rawText.match(chartRegex);

    if (match?.[1]) {
        try {
            const chart = JSON.parse(match[1]) as ParsedChart;
            const textMessage = rawText.replace(chartRegex, '').trim();
            return { textMessage, chart };
        } catch (error) {
            console.error('Failed parsing chart payload', error);
        }
    }

    return { textMessage: rawText, chart: null };
}

function ChartTooltip({ active, payload }: { active?: boolean; payload?: Array<{ value?: number; name?: string }> }) {
    if (!active || !payload?.length) return null;
    return (
        <div className="rounded-md border border-line bg-raised px-3 py-2 text-micro shadow-raised">
            <p className="text-ink font-semibold">{payload[0].name}</p>
            <p className="text-ink-dim">{Number(payload[0].value ?? 0).toLocaleString()}</p>
        </div>
    );
}

export default function ChatBubbleContent({ rawText }: { rawText: string }) {
    const chartMotion = useChartMotion();
    const parsed = useMemo(() => parseMessageContent(rawText), [rawText]);

    return (
        <div className="space-y-3">
            <p className="whitespace-pre-wrap text-sm leading-6">{parsed.textMessage}</p>

            {parsed.chart && parsed.chart.data.length > 0 && (
                <div className="rounded-md border border-line bg-canvas/40 p-3">
                    <div className="h-44 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            {parsed.chart.type === 'pie' ? (
                                <PieChart>
                                    <Pie
                                        data={parsed.chart.data}
                                        dataKey="value"
                                        nameKey="name"
                                        innerRadius="58%"
                                        outerRadius="86%"
                                        paddingAngle={3}
                                    >
                                        {parsed.chart.data.map((entry, index) => (
                                            <Cell key={`${entry.name}-${index}`} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                                        ))}
                                    </Pie>
                                    <Tooltip content={<ChartTooltip />} />
                                    <Legend wrapperStyle={{ fontSize: 12, color: 'var(--color-ink-dim)' }} />
                                </PieChart>
                            ) : (
                                <BarChart data={parsed.chart.data}>
                                    <XAxis dataKey="name" tick={{ fill: 'var(--color-ink-dim)', fontSize: 12 }} axisLine={false} tickLine={false} />
                                    <YAxis tick={{ fill: 'var(--color-ink-faint)', fontSize: 12 }} axisLine={false} tickLine={false} />
                                    <Tooltip content={<ChartTooltip />} />
                                    <Bar {...chartMotion} dataKey="value" radius={[10, 10, 0, 0]} fill="var(--color-ink)" />
                                </BarChart>
                            )}
                        </ResponsiveContainer>
                    </div>
                </div>
            )}
        </div>
    );
}
