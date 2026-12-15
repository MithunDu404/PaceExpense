import { MIC_RATE, openMic, toBase64, type Mic } from '@/shared/lib/pcm';

/** Gemini Transcribe Live: speech to text over Google's Live API WebSocket.
 * The key goes in the address: it is the user's own and already in this
 * browser, so a one-use token would add a round trip and protect nothing. */
export const TRANSCRIBE_MODEL = 'gemini-transcribe-live-1';
export const LIVE_WS = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';

export interface VoiceSession {
    stop: () => Promise<string>;
    cancel: () => void;
}

export interface VoiceCallbacks {
    onText: (text: string) => void;
    onError: (message: string) => void;
}

/** What the session needs from a WebSocket; tests pass a fake. */
export interface SocketLike {
    readyState: number;
    binaryType: string;
    send: (data: string) => void;
    close: (code?: number, reason?: string) => void;
    onopen: (() => void) | null;
    onmessage: ((e: { data: string | ArrayBuffer }) => void) | null;
    onclose: ((e: { code: number; reason: string }) => void) | null;
    onerror: (() => void) | null;
}

export interface GeminiDeps {
    socket: (url: string) => SocketLike;
    mic: (onFrame: (pcm: ArrayBuffer) => void) => Promise<Mic>;
}

const OPEN = 1;
/** About 8 s of speech kept while the connection opens (frames are 40 ms). */
const BACKLOG = 200;

const realDeps: GeminiDeps = {
    socket: url => new WebSocket(url) as unknown as SocketLike,
    mic: openMic,
};

/** No language: Google tells English and Hindi apart itself, mixed too. */
export function transcribeSetup(keyterms: string[]) {
    return {
        model: `models/${TRANSCRIBE_MODEL}`,
        generationConfig: { responseModalities: ['TEXT'] },
        inputAudioTranscription: {
            mode: 'VERBATIM',
            languageCodes: [],
            customVocabulary: keyterms.slice(0, 1000),
        },
    };
}

type Incoming = {
    setupComplete?: unknown;
    goAway?: unknown;
    serverContent?: {
        interimInputTranscription?: { text?: string };
        inputTranscription?: { text?: string };
        generationComplete?: boolean;
        turnComplete?: boolean;
    };
};

export function readMessage(data: string | ArrayBuffer): Incoming | null {
    try {
        return JSON.parse(typeof data === 'string' ? data : new TextDecoder().decode(data)) as Incoming;
    } catch (err) {
        console.warn('Unreadable message from Google', err);
        return null;
    }
}

export async function startGemini(key: string, keyterms: string[], cb: VoiceCallbacks, deps: GeminiDeps = realDeps): Promise<VoiceSession> {
    const url = `${LIVE_WS}?key=${encodeURIComponent(key)}`;
    const setup = JSON.stringify({ setup: transcribeSetup(keyterms) });
    const finals: string[] = [];
    let interim = '';
    let failed = false;
    let stopping = false;
    let socket: SocketLike | null = null;
    let ready = false;
    const backlog: string[] = [];
    let heardEnd: (() => void) | null = null;
    const text = () => [...finals, interim].filter(Boolean).join(' ').trim();

    const send = (frame: string) => {
        if (ready && socket?.readyState === OPEN) socket.send(frame);
        else if (backlog.length < BACKLOG) backlog.push(frame);
    };
    // Record from the first moment: what is said while the socket connects waits.
    const mic = await deps.mic(pcm => {
        if (!stopping) send(JSON.stringify({ realtimeInput: { audio: { data: toBase64(pcm), mimeType: `audio/pcm;rate=${MIC_RATE}` } } }));
    });

    const fail = (message: string) => {
        if (failed) return;
        failed = true;
        mic.close();
        cb.onError(message);
    };

    const connect = () => {
        const ws = deps.socket(url);
        ws.binaryType = 'arraybuffer';
        let opened = false;
        ws.onopen = () => {
            opened = true;
            ws.send(setup);
        };
        ws.onmessage = e => {
            if (ws !== socket) return;
            const m = readMessage(e.data);
            if (!m) return;
            if (m.setupComplete) {
                ready = true;
                backlog.splice(0).forEach(frame => ws.send(frame));
                return;
            }
            if (m.goAway) {
                // Google ends a session after about 10 minutes: carry on in a new one.
                const old = ws;
                ready = false;
                socket = connect();
                old.close(1000);
                return;
            }
            const c = m.serverContent;
            if (c?.inputTranscription) {
                const said = c.inputTranscription.text?.trim();
                if (said) finals.push(said);
                interim = '';
                cb.onText(text());
                heardEnd?.();
            } else if (c?.interimInputTranscription) {
                // The whole utterance so far: replace, don't append.
                interim = c.interimInputTranscription.text?.trim() ?? '';
                cb.onText(text());
            }
            if (c?.generationComplete || c?.turnComplete) heardEnd?.();
        };
        ws.onclose = e => {
            if (ws !== socket) return;
            heardEnd?.();
            if (stopping && opened) return;
            const why = e.reason ? `: ${e.reason}` : '';
            fail(opened
                ? `Google closed the connection (${e.code}${why}).`
                : `Couldn't connect to Gemini. Check your connection and the Google key in Settings${why ? ` (${e.reason})` : ''}.`);
        };
        return ws;
    };
    socket = connect();
    const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

    return {
        stop: async () => {
            stopping = true;
            mic.close();
            const ws = socket!;
            // Not connected yet: give it a moment so what was said still counts.
            for (let i = 0; i < 40 && !ready && !failed && ws.readyState <= OPEN; i++) await wait(100);
            if (ready && ws.readyState === OPEN && !failed) {
                backlog.splice(0).forEach(frame => ws.send(frame));
                const done = new Promise<void>(resolve => { heardEnd = resolve; });
                ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
                await Promise.race([done, wait(4000)]);
            }
            if (ws.readyState <= OPEN) ws.close(1000);
            return text();
        },
        cancel: () => {
            failed = true;
            stopping = true;
            mic.close();
            socket?.close(1000);
        },
    };
}
