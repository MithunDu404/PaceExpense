import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { DEFAULT_MODEL, setAiConfig, useAiConfig, type VoiceLanguage } from '@/shared/ai/aiConfig';
import { checkKey, listModels, type ModelInfo } from '@/shared/ai/openrouter';
import { testDeepgram } from '@/shared/hooks/useVoice';
import { Button } from '@/shared/ui/Button';
import { Field } from '@/shared/ui/Field';
import { Input, Select } from '@/shared/ui/Input';
import { Segmented } from '@/shared/ui/Segmented';

type Status = { tone: 'ok' | 'bad' | 'busy'; text: string } | null;

function StatusLine({ status }: { status: Status }) {
    if (!status) return null;
    const tone = status.tone === 'ok' ? 'text-income-ink' : status.tone === 'bad' ? 'text-danger-ink' : 'text-ink-faint';
    return <p className={`text-label ${tone}`} role="status">{status.text}</p>;
}

function SecretInput({ id, value, onChange, placeholder }: { id: string; value: string; onChange: (v: string) => void; placeholder: string }) {
    const [shown, setShown] = useState(false);
    return (
        <div className="flex gap-2">
            <Input
                id={id}
                type={shown ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                value={value}
                onChange={e => onChange(e.target.value)}
                placeholder={placeholder}
                className="font-mono"
            />
            <Button variant="secondary" iconOnly type="button" onClick={() => setShown(s => !s)} aria-label={shown ? 'Hide key' : 'Show key'}>
                {shown ? <EyeOff className="w-4 h-4" strokeWidth={1.75} /> : <Eye className="w-4 h-4" strokeWidth={1.75} />}
            </Button>
        </div>
    );
}

const LANGUAGES: { value: VoiceLanguage; label: string }[] = [
    { value: 'en', label: 'English' },
    { value: 'en-IN', label: 'English (India)' },
    { value: 'multi', label: 'Mixed' },
    { value: 'hi', label: 'Hindi' },
];

/** Keys and models for the AI features, kept on this device only. */
export function AiSection() {
    const config = useAiConfig();
    const [openrouter, setOpenrouter] = useState(config.openrouterKey);
    const [deepgram, setDeepgram] = useState(config.deepgramKey);
    const [orStatus, setOrStatus] = useState<Status>(null);
    const [dgStatus, setDgStatus] = useState<Status>(null);
    const [models, setModels] = useState<ModelInfo[] | null>(null);
    const [modelStatus, setModelStatus] = useState<Status>(null);

    const saveOpenrouter = async () => {
        setAiConfig({ openrouterKey: openrouter.trim() });
        if (!openrouter.trim()) {
            setOrStatus({ tone: 'ok', text: 'Key removed. The AI features are off.' });
            return;
        }
        setOrStatus({ tone: 'busy', text: 'Checking the key…' });
        try {
            const { freeTier } = await checkKey(openrouter.trim());
            setOrStatus({ tone: 'ok', text: `Saved. The key works.${freeTier ? ' OpenRouter allows a limited number of free requests a day until you have bought credits.' : ''}` });
        } catch (err) {
            setOrStatus({ tone: 'bad', text: `Saved, but the check failed: ${err instanceof Error ? err.message : String(err)}` });
        }
    };

    const saveDeepgram = async () => {
        setAiConfig({ deepgramKey: deepgram.trim() });
        if (!deepgram.trim()) {
            setDgStatus({ tone: 'ok', text: 'Key removed. Voice uses the browser’s own recognition.' });
            return;
        }
        setDgStatus({ tone: 'busy', text: 'Checking the key…' });
        try {
            await testDeepgram(deepgram, config.voiceLanguage);
            setDgStatus({ tone: 'ok', text: 'Saved. Deepgram is ready.' });
        } catch (err) {
            setDgStatus({ tone: 'bad', text: `Saved, but the check failed: ${err instanceof Error ? err.message : String(err)}` });
        }
    };

    const loadModels = async () => {
        setModelStatus({ tone: 'busy', text: 'Loading models…' });
        try {
            const list = await listModels();
            setModels(list.sort((a, b) => Number(b.free) - Number(a.free) || a.name.localeCompare(b.name)));
            setModelStatus(null);
        } catch (err) {
            setModelStatus({ tone: 'bad', text: err instanceof Error ? err.message : String(err) });
        }
    };

    const options = (vision: boolean, current: string) => {
        const list = (models ?? []).filter(m => !vision || m.vision);
        const ids = new Set(list.map(m => m.id));
        return (
            <>
                <option value={DEFAULT_MODEL}>Any free model (OpenRouter picks)</option>
                {current !== DEFAULT_MODEL && !ids.has(current) && <option value={current}>{current}</option>}
                <optgroup label="Free">
                    {list.filter(m => m.free && m.id !== DEFAULT_MODEL).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                </optgroup>
                <optgroup label="Paid (uses your credits)">
                    {list.filter(m => !m.free).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                </optgroup>
            </>
        );
    };

    return (
        <div className="space-y-6">
            <div className="space-y-3">
                <Field label="OpenRouter API key" htmlFor="openrouter-key" hint="For reading what you type, say or photograph, Ask Pace, and tidying entries.">
                    <SecretInput id="openrouter-key" value={openrouter} onChange={setOpenrouter} placeholder="sk-or-v1-…" />
                </Field>
                <div className="flex flex-wrap items-center gap-2">
                    <Button variant="primary" onClick={() => void saveOpenrouter()} loading={orStatus?.tone === 'busy'} disabled={openrouter.trim() === config.openrouterKey}>
                        {!openrouter.trim() && config.openrouterKey ? 'Remove key' : 'Save and check'}
                    </Button>
                    <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer" className="text-label text-ink-dim underline underline-offset-4 decoration-line-strong hover:decoration-ink">
                        Get a key
                    </a>
                </div>
                <StatusLine status={orStatus} />
            </div>

            {config.openrouterKey && (
                <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Field label="Model" htmlFor="ai-model">
                            <Select id="ai-model" value={config.model} onFocus={() => { if (!models) void loadModels(); }} onChange={e => setAiConfig({ model: e.target.value })}>
                                {options(false, config.model)}
                            </Select>
                        </Field>
                        <Field label="Model for photos" htmlFor="ai-vision-model">
                            <Select id="ai-vision-model" value={config.visionModel} onFocus={() => { if (!models) void loadModels(); }} onChange={e => setAiConfig({ visionModel: e.target.value })}>
                                {options(true, config.visionModel)}
                            </Select>
                        </Field>
                    </div>
                    {!models && (
                        <button type="button" onClick={() => void loadModels()} className="text-label text-ink-dim underline underline-offset-4 decoration-line-strong hover:decoration-ink">
                            Load the full model list
                        </button>
                    )}
                    <StatusLine status={modelStatus} />
                    <p className="text-label text-ink-faint">Free models have daily limits and can be slow. A paid model answers faster and better, billed to your OpenRouter credits.</p>
                </div>
            )}

            <div className="space-y-3 pt-4 border-t border-line">
                <Field label="Deepgram API key (optional)" htmlFor="deepgram-key" hint="Sharper voice input with words appearing as you speak. Without it, the browser’s free recognition is used where available.">
                    <SecretInput id="deepgram-key" value={deepgram} onChange={setDeepgram} placeholder="Deepgram key" />
                </Field>
                <div className="flex flex-wrap items-center gap-2">
                    <Button variant="secondary" onClick={() => void saveDeepgram()} loading={dgStatus?.tone === 'busy'} disabled={deepgram.trim() === config.deepgramKey}>
                        {!deepgram.trim() && config.deepgramKey ? 'Remove key' : 'Save and check'}
                    </Button>
                </div>
                <StatusLine status={dgStatus} />
                <div>
                    <p className="text-label text-ink-dim mb-2">Voice language</p>
                    <Segmented aria-label="Voice language" value={config.voiceLanguage} onChange={v => setAiConfig({ voiceLanguage: v })} options={LANGUAGES} />
                </div>
            </div>

            <p className="text-label text-ink-faint">
                Keys stay in this browser and are never put in a backup. Each feature sends only what it needs: your words or photo, your category names, and for Ask Pace, totals and recent entries. Nothing is sent until you use a feature.
            </p>
        </div>
    );
}
