import { useEffect, useId, useState, type ReactNode } from 'react';
import { Check, Pencil, Trash2 } from 'lucide-react';
import { DEFAULT_MODEL, setAiConfig, useAiConfig, type AiConfig, type LiveLanguage, type LiveVoice, type VoiceEngine, type VoiceLanguage } from '@/shared/ai/aiConfig';
import { checkKey, listModels, type ModelInfo } from '@/shared/ai/openrouter';
import { listGeminiModels, textModels, type GeminiModel } from '@/shared/ai/gemini';
import { DECISION_MODEL } from '@/shared/ai/decision';
import { TRANSCRIBE_MODEL } from '@/shared/hooks/geminiVoice';
import { LIVE_MODEL } from '@/features/assistant/live';
import { testDeepgram } from '@/shared/hooks/useVoice';
import { Button } from '@/shared/ui/Button';
import { Input, Select } from '@/shared/ui/Input';
import { Segmented } from '@/shared/ui/Segmented';
import { cn } from '@/shared/lib/cn';

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const linkClass = 'text-label text-ink-dim underline underline-offset-4 decoration-line-strong hover:decoration-ink';

function Group({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section aria-label={title} className="space-y-4 pt-5 first:pt-0 border-t border-line first:border-t-0">
            <h3 className="text-label font-medium text-ink-dim">{title}</h3>
            {children}
        </section>
    );
}

/** A setting: its name and one line on what it does, the control beside it. */
function Row({ label, does, children, id }: { label: string; does?: string; children: ReactNode; id?: string }) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div className="min-w-0 flex-1 basis-48">
                <p id={id} className="text-body text-ink">{label}</p>
                {does && <p className="text-micro text-ink-faint">{does}</p>}
            </div>
            {children}
        </div>
    );
}

type Told = { bad: boolean; text: string } | null;

/** One key: what it is for, whether it is set, and Add / change / remove.
 * A saved key is never shown again, only its last four characters. */
function KeyRow({ title, does, getUrl, saved, onSave, onRemove }: {
    title: string;
    does: string;
    getUrl: string;
    saved: string;
    /** Saves, checks, and returns what to tell; throws when the check fails. */
    onSave: (key: string) => Promise<string>;
    onRemove: () => string;
}) {
    const id = useId();
    const [open, setOpen] = useState(false);
    const [value, setValue] = useState('');
    const [busy, setBusy] = useState(false);
    const [sure, setSure] = useState(false);
    const [told, setTold] = useState<Told>(null);

    const save = async () => {
        setBusy(true);
        setTold(null);
        try {
            setTold({ bad: false, text: await onSave(value.trim()) });
            setValue('');
            setOpen(false);
        } catch (err) {
            setTold({ bad: true, text: message(err) });
        } finally {
            setBusy(false);
        }
    };

    return (
        <li className="py-3 first:pt-0 space-y-2">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-body text-ink">{title}</p>
                    <p className="text-micro text-ink-faint">{does}</p>
                    {saved && (
                        <p className="mt-1 inline-flex items-center gap-1 text-micro text-income-ink">
                            <Check className="w-3 h-3" strokeWidth={2} aria-hidden="true" /> •••• {saved.slice(-4)}
                        </p>
                    )}
                </div>
                {sure ? (
                    <div className="flex shrink-0 gap-1" role="group" aria-label={`Remove the ${title} key?`}>
                        <Button size="sm" variant="ghost" onClick={() => setSure(false)}>Keep it</Button>
                        <Button size="sm" variant="secondary" aria-label={`Remove the ${title} key`} onClick={() => { setSure(false); setTold({ bad: false, text: onRemove() }); }}>Remove</Button>
                    </div>
                ) : !open && (
                    <div className="flex shrink-0 gap-1">
                        {saved ? (
                            <>
                                <Button size="sm" variant="ghost" iconOnly aria-label={`Change the ${title} key`} onClick={() => { setTold(null); setOpen(true); }}>
                                    <Pencil className="w-4 h-4" strokeWidth={1.5} />
                                </Button>
                                <Button size="sm" variant="ghost" iconOnly aria-label={`Remove the ${title} key`} onClick={() => { setTold(null); setSure(true); }}>
                                    <Trash2 className="w-4 h-4" strokeWidth={1.5} />
                                </Button>
                            </>
                        ) : (
                            <Button size="sm" variant="secondary" aria-label={`Add the ${title} key`} onClick={() => { setTold(null); setOpen(true); }}>Add</Button>
                        )}
                    </div>
                )}
            </div>
            {open && (
                <form className="space-y-2" onSubmit={e => { e.preventDefault(); void save(); }}>
                    <label htmlFor={id} className="block text-label text-ink-dim">
                        Paste your {title} key. <a href={getUrl} target="_blank" rel="noreferrer" className={linkClass}>Get one</a>
                    </label>
                    <div className="flex gap-2">
                        <Input id={id} type="password" autoFocus autoComplete="off" spellCheck={false} value={value} disabled={busy} onChange={e => { setValue(e.target.value); setTold(null); }} className="font-mono" />
                        <Button type="submit" size="sm" variant="primary" loading={busy} disabled={!value.trim()}>{busy ? 'Checking' : 'Save'}</Button>
                        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { setOpen(false); setValue(''); setTold(null); }}>Cancel</Button>
                    </div>
                </form>
            )}
            {told && <p className={cn('text-label', told.bad ? 'text-danger-ink' : 'text-ink-dim')} role={told.bad ? 'alert' : 'status'}>{told.text}</p>}
        </li>
    );
}

const ENGINE_TEXT: Record<VoiceEngine, { label: string; does: string }> = {
    browser: { label: 'Browser', does: 'Free, built into the browser.' },
    deepgram: { label: 'Deepgram', does: 'Paid. Words appear as you speak.' },
    gemini: { label: 'Gemini', does: 'Free with your Google key. Good with Hindi and Hinglish.' },
};
const LANGUAGES: { value: VoiceLanguage; label: string }[] = [
    { value: 'en', label: 'English' },
    { value: 'en-IN', label: 'English (India)' },
    { value: 'multi', label: 'Mixed' },
    { value: 'hi', label: 'Hindi' },
];
const LIVE_VOICES: LiveVoice[] = ['Zephyr', 'Puck', 'Kore', 'Charon', 'Aoede', 'Fenrir', 'Leda', 'Orus'];
const LIVE_LANGUAGES: [LiveLanguage, string][] = [['auto', 'Any'], ['en-IN', 'English'], ['hi-IN', 'Hindi']];
const OFF_ON: { value: 'off' | 'on'; label: string }[] = [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }];
const CHECKS: { key: 'decideCategory' | 'decideReceipt' | 'decideVague'; label: string; does: string }[] = [
    { key: 'decideCategory', label: 'Pick the category', does: 'When Pace read the amount but not the category.' },
    { key: 'decideReceipt', label: 'Check photos first', does: "Doesn't read a photo that isn't a bill or payment." },
    { key: 'decideVague', label: 'Find vague names', does: 'In Tidy up, beside the usual check.' },
];

/** Keys, models and voice for the AI features, kept on this device only. */
export function AiSection() {
    const config = useAiConfig();
    const [orModels, setOrModels] = useState<ModelInfo[] | null>(null);
    const [googleModels, setGoogleModels] = useState<GeminiModel[] | null>(null);
    const [modelProblem, setModelProblem] = useState<string | null>(null);
    const google = !!config.geminiKey;
    const any = !!config.openrouterKey || google;

    // The Google list is the key's own, so it loads with the page.
    useEffect(() => {
        if (!config.geminiKey) return;
        let gone = false;
        listGeminiModels(config.geminiKey).then(
            list => { if (!gone) setGoogleModels(list); },
            err => { if (!gone) setModelProblem(`Google's model list didn't load: ${message(err)}`); },
        );
        return () => { gone = true; };
    }, [config.geminiKey]);

    const loadOpenRouter = () => {
        if (orModels) return;
        listModels().then(
            list => setOrModels(list.sort((a, b) => Number(b.free) - Number(a.free) || a.name.localeCompare(b.name))),
            err => setModelProblem(message(err)),
        );
    };

    const saveOpenRouter = async (key: string) => {
        const { freeTier } = await checkKey(key);
        setAiConfig({ openrouterKey: key });
        return `Saved. It works.${freeTier ? ' Free models have a daily limit until you buy credits.' : ''}`;
    };

    const saveGemini = async (key: string) => {
        const list = await listGeminiModels(key);
        // With no OpenRouter key, Google is the only way to answer.
        setAiConfig({ geminiKey: key, ...(!config.openrouterKey ? { textProvider: 'google' as const, visionProvider: 'google' as const } : {}) });
        setGoogleModels(list);
        const ids = new Set(list.map(m => m.id));
        const missing = [!ids.has(TRANSCRIBE_MODEL) && 'Gemini voice', !ids.has(DECISION_MODEL) && 'quick checks', !ids.has(LIVE_MODEL) && 'Talk to Pace'].filter(Boolean);
        return `Saved. It works.${missing.length ? ` This key doesn't list the models for ${missing.join(', ')}.` : ''}`;
    };

    const removeGemini = () => {
        // Nothing may keep pointing at a key that is gone.
        const patch: Partial<AiConfig> = { geminiKey: '', decideCategory: false, decideReceipt: false, decideVague: false };
        if (config.voiceEngine === 'gemini') patch.voiceEngine = 'browser';
        if (config.textProvider === 'google') patch.textProvider = 'openrouter';
        if (config.visionProvider === 'google') patch.visionProvider = 'openrouter';
        setAiConfig(patch);
        setGoogleModels(null);
        return 'Removed. What used Google is back on OpenRouter and the browser.';
    };

    const saveDeepgram = async (key: string) => {
        await testDeepgram(key, config.voiceLanguage);
        setAiConfig({ deepgramKey: key, ...(config.voiceEngine === 'browser' ? { voiceEngine: 'deepgram' as const } : {}) });
        return 'Saved. It works, and voice now uses Deepgram.';
    };

    const engines = (['browser', 'deepgram', 'gemini'] as const).filter(e => e === 'browser' || (e === 'deepgram' ? config.deepgramKey : google));

    return (
        <div className="space-y-5">
            <Group title="Keys">
                <ul className="divide-y divide-line">
                    <KeyRow
                        title="OpenRouter"
                        does="Reads what you type, say or photograph, and answers Ask Pace."
                        getUrl="https://openrouter.ai/keys"
                        saved={config.openrouterKey}
                        onSave={saveOpenRouter}
                        onRemove={() => {
                            setAiConfig({ openrouterKey: '', ...(google ? { textProvider: 'google' as const, visionProvider: 'google' as const } : {}) });
                            return google ? 'Removed. Answers now come from Google.' : 'Removed. The AI features are off.';
                        }}
                    />
                    <KeyRow
                        title="Google AI Studio"
                        does="Free. Can do the same, plus Gemini voice, quick checks and Talk to Pace. Google may use what you send to improve its products."
                        getUrl="https://aistudio.google.com/apikey"
                        saved={config.geminiKey}
                        onSave={saveGemini}
                        onRemove={removeGemini}
                    />
                    <KeyRow
                        title="Deepgram"
                        does="Optional, paid. Sharper dictation."
                        getUrl="https://console.deepgram.com"
                        saved={config.deepgramKey}
                        onSave={saveDeepgram}
                        onRemove={() => { setAiConfig({ deepgramKey: '', ...(config.voiceEngine === 'deepgram' ? { voiceEngine: 'browser' as const } : {}) }); return 'Removed. Voice uses the browser.'; }}
                    />
                </ul>
                {!any && <p className="text-label text-ink-faint">Start with one: OpenRouter or Google. Either reads your entries and answers Ask Pace.</p>}
            </Group>

            {any && (
                <Group title="Models">
                    <Row label="Answers" does="Reading entries, Ask Pace, tidying.">
                        <ModelSelect use="text" config={config} orModels={orModels} googleModels={googleModels} onOpen={loadOpenRouter} />
                    </Row>
                    <Row label="Photos" does="Must read images.">
                        <ModelSelect use="vision" config={config} orModels={orModels} googleModels={googleModels} onOpen={loadOpenRouter} />
                    </Row>
                    {modelProblem && <p className="text-label text-danger-ink" role="alert">{modelProblem}</p>}
                </Group>
            )}

            <Group title="Voice">
                <Row label="Dictation" does={ENGINE_TEXT[config.voiceEngine].does}>
                    <Segmented size="sm" aria-label="Dictation" value={config.voiceEngine} onChange={v => setAiConfig({ voiceEngine: v })} options={engines.map(e => ({ value: e, label: ENGINE_TEXT[e].label }))} />
                </Row>
                {config.voiceEngine !== 'gemini' && (
                    <Row label="Language">
                        <Segmented size="sm" aria-label="Voice language" value={config.voiceLanguage} onChange={v => setAiConfig({ voiceLanguage: v })} options={LANGUAGES} />
                    </Row>
                )}
                {google && (
                    <Row label="Talk to Pace" does="Speak with Ask Pace and hear it answer. Changes still wait for your Apply.">
                        <div className="flex gap-2">
                            <Select aria-label="Talk voice" value={config.liveVoice} onChange={e => setAiConfig({ liveVoice: e.target.value as LiveVoice })} className="w-auto">
                                {LIVE_VOICES.map(v => <option key={v} value={v}>{v}</option>)}
                            </Select>
                            <Select aria-label="Talk language" value={config.liveLanguage} onChange={e => setAiConfig({ liveLanguage: e.target.value as LiveLanguage })} className="w-auto">
                                {LIVE_LANGUAGES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                            </Select>
                            <Select aria-label="Talk thinking" value={config.liveThinking} onChange={e => setAiConfig({ liveThinking: e.target.value as 'minimal' | 'low' })} className="w-auto">
                                <option value="minimal">Quick</option>
                                <option value="low">Think more</option>
                            </Select>
                        </div>
                    </Row>
                )}
            </Group>

            {google && (
                <Group title="Quick checks">
                    <p className="-mt-2 text-micro text-ink-faint">Gemini Decision answers these in under a second. Free: 10,000 a day.</p>
                    {CHECKS.map(c => (
                        <Row key={c.key} label={c.label} does={c.does}>
                            <Segmented size="sm" aria-label={c.label} value={config[c.key] ? 'on' : 'off'} onChange={v => setAiConfig({ [c.key]: v === 'on' })} options={OFF_ON} />
                        </Row>
                    ))}
                </Group>
            )}

            <p className="text-micro text-ink-faint">Keys stay in this browser, never in a backup. Nothing is sent until you use a feature.</p>
        </div>
    );
}

/** One list for both providers: the choice sets the provider and the model. */
function ModelSelect({ use, config, orModels, googleModels, onOpen }: {
    use: 'text' | 'vision';
    config: AiConfig;
    orModels: ModelInfo[] | null;
    googleModels: GeminiModel[] | null;
    onOpen: () => void;
}) {
    const vision = use === 'vision';
    const provider = vision ? config.visionProvider : config.textProvider;
    const orModel = vision ? config.visionModel : config.model;
    const gModel = vision ? config.geminiVisionModel : config.geminiModel;
    const value = provider === 'google' ? `google:${gModel}` : `openrouter:${orModel}`;
    const or = (orModels ?? []).filter(m => !vision || m.vision);
    const g = textModels(googleModels ?? []);

    const pick = (v: string) => {
        const [p, ...rest] = v.split(':');
        const id = rest.join(':');
        if (p === 'google') setAiConfig(vision ? { visionProvider: 'google', geminiVisionModel: id } : { textProvider: 'google', geminiModel: id });
        else setAiConfig(vision ? { visionProvider: 'openrouter', visionModel: id } : { textProvider: 'openrouter', model: id });
    };

    return (
        <Select aria-label={vision ? 'Model for photos' : 'Model for answers'} value={value} onFocus={onOpen} onChange={e => pick(e.target.value)} className="w-full sm:w-64">
            {provider === 'google' && !gModel && <option value="google:" disabled>Pick a Google model</option>}
            {config.openrouterKey && (
                <optgroup label="OpenRouter">
                    <option value={`openrouter:${DEFAULT_MODEL}`}>Any free model</option>
                    {orModel !== DEFAULT_MODEL && !or.some(m => m.id === orModel) && <option value={`openrouter:${orModel}`}>{orModel}</option>}
                    {or.filter(m => m.id !== DEFAULT_MODEL).map(m => <option key={m.id} value={`openrouter:${m.id}`}>{m.name}{m.free ? '' : ' (paid)'}</option>)}
                </optgroup>
            )}
            {config.geminiKey && (
                <optgroup label="Google">
                    {gModel && !g.some(m => m.id === gModel) && <option value={`google:${gModel}`}>{gModel}</option>}
                    {g.map(m => <option key={m.id} value={`google:${m.id}`}>{m.name}</option>)}
                </optgroup>
            )}
        </Select>
    );
}
