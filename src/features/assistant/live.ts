import type { LiveLanguage, LiveVoice } from '@/shared/ai/aiConfig';
import { LIVE_WS, type SocketLike } from '@/shared/hooks/geminiVoice';
import { MIC_RATE, openMic, Speaker, toBase64, type Mic } from '@/shared/lib/pcm';

/** Gemini Live: one WebSocket that hears the person, answers with the app's
 * tools and speaks. Audio in is 16 kHz PCM, audio out 24 kHz PCM. */
export const LIVE_MODEL = 'gemini-4-live';

export interface LiveTool {
    name: string;
    description: string;
    parameters: object;
}

export interface LiveChoice {
    voice: LiveVoice;
    language: LiveLanguage;
    thinking: 'minimal' | 'low';
}

export interface LiveCall {
    id: string;
    name: string;
    args: Record<string, unknown>;
}

export type LiveEvent =
    | { kind: 'ready' }
    | { kind: 'heard'; text: string; final: boolean }
    | { kind: 'said'; text: string }
    | { kind: 'audio'; data: string }
    | { kind: 'interrupted' }
    | { kind: 'done' }
    | { kind: 'tools'; calls: LiveCall[] }
    | { kind: 'cancelled'; ids: string[] }
    | { kind: 'handle'; handle: string }
    | { kind: 'leaving' };

export function liveSetup(system: string, tools: LiveTool[], choice: LiveChoice, handle?: string) {
    return {
        model: `models/${LIVE_MODEL}`,
        generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName: choice.voice } },
                ...(choice.language === 'auto' ? {} : { languageCode: choice.language }),
            },
            thinkingConfig: { thinkingLevel: choice.thinking.toUpperCase() },
        },
        systemInstruction: { parts: [{ text: system }] },
        tools: [{ functionDeclarations: tools.map(t => ({ name: t.name, description: t.description, parametersJsonSchema: t.parameters })) }],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        realtimeInputConfig: { automaticActivityDetection: { disabled: false }, activityHandling: 'START_OF_ACTIVITY_INTERRUPTS' },
        contextWindowCompression: { slidingWindow: {} },
        sessionResumption: handle ? { handle } : {},
    };
}

/** Everything in one message, in the order it should be acted on. */
export function readLive(data: string | ArrayBuffer): LiveEvent[] {
    let m: {
        setupComplete?: unknown;
        goAway?: unknown;
        toolCall?: { functionCalls?: { id?: string; name?: string; args?: Record<string, unknown> }[] };
        toolCallCancellation?: { ids?: string[] };
        sessionResumptionUpdate?: { newHandle?: string; resumable?: boolean };
        serverContent?: {
            interimInputTranscription?: { text?: string };
            inputTranscription?: { text?: string };
            outputTranscription?: { text?: string };
            modelTurn?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] };
            interrupted?: boolean;
            turnComplete?: boolean;
        };
    };
    try {
        m = JSON.parse(typeof data === 'string' ? data : new TextDecoder().decode(data));
    } catch (err) {
        console.warn('Unreadable message from Gemini Live', err);
        return [];
    }
    const out: LiveEvent[] = [];
    if (m.setupComplete) out.push({ kind: 'ready' });
    const c = m.serverContent;
    if (c?.interrupted) out.push({ kind: 'interrupted' });
    if (c?.interimInputTranscription?.text) out.push({ kind: 'heard', text: c.interimInputTranscription.text, final: false });
    if (c?.inputTranscription?.text) out.push({ kind: 'heard', text: c.inputTranscription.text, final: true });
    for (const p of c?.modelTurn?.parts ?? []) {
        if (p.inlineData?.data && p.inlineData.mimeType?.startsWith('audio/')) out.push({ kind: 'audio', data: p.inlineData.data });
    }
    if (c?.outputTranscription?.text) out.push({ kind: 'said', text: c.outputTranscription.text });
    const calls = (m.toolCall?.functionCalls ?? []).filter(f => f.id && f.name).map(f => ({ id: f.id!, name: f.name!, args: f.args ?? {} }));
    if (calls.length) out.push({ kind: 'tools', calls });
    if (m.toolCallCancellation?.ids?.length) out.push({ kind: 'cancelled', ids: m.toolCallCancellation.ids });
    if (c?.turnComplete) out.push({ kind: 'done' });
    const u = m.sessionResumptionUpdate;
    if (u?.resumable && u.newHandle) out.push({ kind: 'handle', handle: u.newHandle });
    if (m.goAway) out.push({ kind: 'leaving' });
    return out;
}

export interface LiveHandlers {
    /** What the person said: `final` pieces add up, the others replace the
     * unfinished part. */
    onHeard: (text: string, final: boolean) => void;
    /** A piece of the spoken answer's transcript, to append. */
    onSaid: (text: string) => void;
    onTurnDone: () => void;
    /** Runs the calls and returns one result text per call. */
    onTools: (calls: LiveCall[]) => Promise<string[]>;
    onSpeaking: (speaking: boolean) => void;
    onError: (message: string) => void;
}

export interface LiveDeps {
    socket: (url: string) => SocketLike;
    mic: (onFrame: (pcm: ArrayBuffer) => void) => Promise<Mic>;
    speaker: () => Pick<Speaker, 'play' | 'stop' | 'close' | 'unlock'>;
}

const realDeps: LiveDeps = {
    socket: url => new WebSocket(url) as unknown as SocketLike,
    mic: openMic,
    speaker: () => new Speaker(),
};

const OPEN = 1;
const BACKLOG = 200;

/** A conversation with Gemini Live. Google ends a session after about 10
 * minutes (it says goAway first): a new one carries on with the handle. */
export class LiveSession {
    private socket: SocketLike | null = null;
    private mic: Mic | null = null;
    private speaker: ReturnType<LiveDeps['speaker']>;
    private ready = false;
    private backlog: string[] = [];
    private handle: string | undefined;
    private ended = false;
    private speakingUntil = 0;
    private quietTimer: ReturnType<typeof setTimeout> | null = null;

    private apiKey: string;
    private setup: (handle?: string) => object;
    private on: LiveHandlers;
    private deps: LiveDeps;

    constructor(apiKey: string, setup: (handle?: string) => object, on: LiveHandlers, deps: LiveDeps = realDeps) {
        this.apiKey = apiKey;
        this.setup = setup;
        this.on = on;
        this.deps = deps;
        this.speaker = deps.speaker();
    }

    /** Call from the tap that starts it, so the browser lets it play sound. */
    async start(): Promise<void> {
        this.speaker.unlock();
        this.connect();
        try {
            this.mic = await this.deps.mic(pcm => this.send(JSON.stringify({ realtimeInput: { audio: { data: toBase64(pcm), mimeType: `audio/pcm;rate=${MIC_RATE}` } } })));
        } catch (err) {
            this.end();
            throw err;
        }
        if (this.ended) this.mic.close();
    }

    /** Typed words, or (answer false) a note for the model's next turn. */
    say(text: string, answer = true): boolean {
        if (!this.ready || this.socket?.readyState !== OPEN) return false;
        this.socket.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text }] }], turnComplete: answer } }));
        return true;
    }

    end(): void {
        if (this.ended) return;
        this.ended = true;
        this.mic?.close();
        this.speaker.close();
        if (this.quietTimer) clearTimeout(this.quietTimer);
        this.on.onSpeaking(false);
        this.socket?.close(1000);
    }

    private send(frame: string) {
        if (this.ended) return;
        if (this.ready && this.socket?.readyState === OPEN) this.socket.send(frame);
        else if (this.backlog.length < BACKLOG) this.backlog.push(frame);
    }

    private connect() {
        const ws = this.deps.socket(`${LIVE_WS}?key=${encodeURIComponent(this.apiKey)}`);
        ws.binaryType = 'arraybuffer';
        let opened = false;
        this.ready = false;
        this.socket = ws;
        ws.onopen = () => {
            opened = true;
            ws.send(JSON.stringify({ setup: this.setup(this.handle) }));
        };
        ws.onmessage = e => {
            if (ws !== this.socket || this.ended) return;
            for (const event of readLive(e.data)) void this.handle_(ws, event);
        };
        ws.onclose = e => {
            if (ws !== this.socket || this.ended) return;
            const why = e.reason ? `: ${e.reason}` : '';
            this.end();
            this.on.onError(opened
                ? `Gemini Live closed the connection (${e.code}${why}).`
                : `Couldn't connect to Gemini Live. Check your connection and the Google key in Settings${why ? ` (${e.reason})` : ''}.`);
        };
    }

    private async handle_(ws: SocketLike, event: LiveEvent) {
        switch (event.kind) {
            case 'ready':
                this.ready = true;
                this.backlog.splice(0).forEach(frame => ws.send(frame));
                return;
            case 'heard':
                return this.on.onHeard(event.text, event.final);
            case 'said':
                return this.on.onSaid(event.text);
            case 'audio':
                this.speaker.play(event.data);
                this.markSpeaking(event.data);
                return;
            case 'interrupted':
                this.speaker.stop();
                this.speakingUntil = 0;
                this.on.onSpeaking(false);
                return;
            case 'done':
                return this.on.onTurnDone();
            case 'handle':
                this.handle = event.handle;
                return;
            case 'leaving': {
                const old = ws;
                this.connect();
                old.close(1000);
                return;
            }
            case 'cancelled':
                return;
            case 'tools': {
                let results: string[];
                try {
                    results = await this.on.onTools(event.calls);
                } catch (err) {
                    results = event.calls.map(() => JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
                }
                if (this.ended || this.socket?.readyState !== OPEN) return;
                this.socket.send(JSON.stringify({
                    toolResponse: {
                        functionResponses: event.calls.map((call, i) => ({ id: call.id, name: call.name, response: { result: results[i], scheduling: 'WHEN_IDLE' } })),
                    },
                }));
            }
        }
    }

    /** Speaking until the queued audio has played (24 kHz, 2 bytes a sample). */
    private markSpeaking(base64: string) {
        const ms = (base64.length * 3 / 4 / 2 / 24000) * 1000;
        this.speakingUntil = Math.max(Date.now(), this.speakingUntil) + ms;
        this.on.onSpeaking(true);
        if (this.quietTimer) clearTimeout(this.quietTimer);
        this.quietTimer = setTimeout(() => this.on.onSpeaking(false), this.speakingUntil - Date.now() + 100);
    }
}
