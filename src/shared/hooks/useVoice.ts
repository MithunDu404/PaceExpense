import { useCallback, useEffect, useRef, useState } from 'react';
import { getAiConfig, voiceEngine, type VoiceLanguage } from '@/shared/ai/aiConfig';
import { startGemini, type VoiceCallbacks as Callbacks, type VoiceSession as Session } from '@/shared/hooks/geminiVoice';

export type VoiceState = 'idle' | 'starting' | 'listening' | 'stopping';

// The Web Speech API isn't in TypeScript's DOM types.
interface SpeechResultList {
    length: number;
    [i: number]: { isFinal: boolean; 0: { transcript: string } };
}
interface SpeechRecognitionLike {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    onresult: ((e: { resultIndex: number; results: SpeechResultList }) => void) | null;
    onerror: ((e: { error: string }) => void) | null;
    onend: (() => void) | null;
    start: () => void;
    stop: () => void;
    abort: () => void;
}
type SpeechCtor = new () => SpeechRecognitionLike;
const speechCtor = (): SpeechCtor | undefined => {
    const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
    return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

const BROWSER_LANG: Record<VoiceLanguage, string> = { en: 'en-IN', 'en-IN': 'en-IN', multi: 'en-IN', hi: 'hi-IN' };

export function micError(err: unknown): string {
    if (err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) {
        return "Pace can't use the microphone. Allow it in the browser's site settings.";
    }
    if (err instanceof DOMException && err.name === 'NotFoundError') return 'No microphone found.';
    return `The microphone didn't start: ${err instanceof Error ? err.message : String(err)}`;
}

/** Deepgram live transcription over a WebSocket, which (unlike its REST API)
 * accepts the key from a browser through the `token` subprotocol. Words
 * arrive while the user speaks; stop() waits for the last ones. */
async function startDeepgram(key: string, language: VoiceLanguage, keyterms: string[], cb: Callbacks): Promise<Session> {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const releaseMic = () => stream.getTracks().forEach(t => t.stop());
    const params = new URLSearchParams({
        model: language === 'hi' ? 'nova-2' : 'nova-3',
        language,
        smart_format: 'true',
        punctuate: 'true',
        interim_results: 'true',
        numerals: 'true',
    });
    if (language === 'en' || language === 'en-IN') keyterms.slice(0, 30).forEach(k => params.append('keyterm', k));

    let socket: WebSocket;
    let recorder: MediaRecorder;
    try {
        const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(m => MediaRecorder.isTypeSupported(m));
        recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
        socket = new WebSocket(`wss://api.deepgram.com/v1/listen?${params}`, ['token', key]);
    } catch (err) {
        releaseMic();
        throw err;
    }
    const finals: string[] = [];
    let interim = '';
    let opened = false;
    let failed = false;
    let stopping = false;
    const text = () => [...finals, interim].filter(Boolean).join(' ').trim();

    // Record from the first moment: what is said while the socket connects waits here.
    const early: Blob[] = [];
    recorder.ondataavailable = e => {
        if (e.data.size === 0) return;
        if (socket.readyState === WebSocket.OPEN) socket.send(e.data);
        else if (socket.readyState === WebSocket.CONNECTING) early.push(e.data);
    };
    recorder.start(250);

    const connected = new Promise<void>(resolve => {
        socket.onopen = () => {
            opened = true;
            early.splice(0).forEach(chunk => socket.send(chunk));
            resolve();
        };
    });
    socket.onmessage = e => {
        const msg = JSON.parse(String(e.data)) as { type?: string; is_final?: boolean; channel?: { alternatives?: { transcript?: string }[] } };
        if (msg.type !== 'Results') return;
        const said = msg.channel?.alternatives?.[0]?.transcript ?? '';
        if (msg.is_final) {
            if (said) finals.push(said);
            interim = '';
        } else {
            interim = said;
        }
        cb.onText(text());
    };
    const closed = new Promise<void>(resolve => {
        socket.onclose = e => {
            if (!failed && (!opened || (!stopping && e.code !== 1000 && e.code !== 1005))) {
                failed = true;
                cb.onError(opened
                    ? `Deepgram closed the connection (${e.code}${e.reason ? `: ${e.reason}` : ''}).`
                    : "Couldn't connect to Deepgram. Check your connection and the key in Settings.");
            }
            resolve();
        };
    });
    const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

    return {
        stop: async () => {
            stopping = true;
            if (recorder.state !== 'inactive') {
                // The last chunk arrives just before the stop event.
                const flushed = new Promise(r => recorder.addEventListener('stop', r, { once: true }));
                recorder.stop();
                await flushed;
            }
            releaseMic();
            await Promise.race([connected, closed, wait(4000)]);
            if (socket.readyState === WebSocket.OPEN) {
                socket.send(JSON.stringify({ type: 'CloseStream' }));
                await Promise.race([closed, wait(4000)]);
            }
            if (socket.readyState !== WebSocket.CLOSED) socket.close();
            return text();
        },
        cancel: () => {
            failed = true;
            if (recorder.state !== 'inactive') recorder.stop();
            releaseMic();
            socket.close();
        },
    };
}

/** Adds a phrase, replacing the last one when it only grew: Android Chrome
 * repeats everything said so far in each final result. */
function addPhrase(list: string[], phrase: string): void {
    const last = list[list.length - 1];
    if (last && phrase.toLowerCase().startsWith(last.toLowerCase())) list[list.length - 1] = phrase;
    else list.push(phrase);
}

/** The browser's own recognition (Chrome sends audio to Google; free). It
 * stops by itself after a pause, so it is restarted until the user is done. */
function startBrowser(language: VoiceLanguage, cb: Callbacks): Session {
    const Ctor = speechCtor();
    if (!Ctor) throw new Error('This browser has no speech recognition. Add a Deepgram key in Settings.');
    const rec = new Ctor();
    rec.lang = BROWSER_LANG[language];
    rec.continuous = true;
    rec.interimResults = true;
    const before: string[] = [];
    let now: string[] = [];
    let over = false;
    let startedAt = Date.now();
    let quickEnds = 0;
    const text = () => [...before, ...now].join(' ').trim();
    let ended: () => void = () => {};
    const done = new Promise<void>(resolve => { ended = resolve; });

    rec.onresult = e => {
        now = [];
        for (let i = 0; i < e.results.length; i++) {
            const phrase = e.results[i][0].transcript.trim();
            if (phrase) addPhrase(now, phrase);
        }
        cb.onText(text());
    };
    rec.onerror = e => {
        if (over || e.error === 'aborted' || e.error === 'no-speech') return;
        over = true;
        cb.onError(e.error === 'not-allowed' || e.error === 'service-not-allowed'
            ? "Pace can't use the microphone. Allow it in the browser's site settings."
            : e.error === 'network'
                ? "The browser's speech recognition needs an internet connection."
                : `Speech recognition stopped (${e.error}).`);
    };
    rec.onend = () => {
        before.push(...now);
        now = [];
        if (over) return ended();
        quickEnds = Date.now() - startedAt < 1000 ? quickEnds + 1 : 0;
        if (quickEnds >= 3) {
            over = true;
            cb.onError("The browser's speech recognition keeps stopping. Try again, or add a Deepgram key in Settings.");
            return ended();
        }
        startedAt = Date.now();
        rec.start();
    };
    rec.start();

    return {
        stop: async () => {
            over = true;
            rec.stop();
            await Promise.race([done, new Promise(r => setTimeout(r, 2500))]);
            return text();
        },
        cancel: () => {
            over = true;
            rec.abort();
        },
    };
}

/** Speech to text for capture: `start()` begins listening, `text` updates
 * live, `stop()` resolves with everything said (or '' if it was cancelled
 * meanwhile). If listening breaks off, `onInterrupted` gets what was heard. */
export function useVoice({ keyterms = [], onInterrupted }: { keyterms?: string[]; onInterrupted: (heard: string) => void }) {
    const [state, setState] = useState<VoiceState>('idle');
    const [text, setText] = useState('');
    const [error, setError] = useState<string | null>(null);
    const session = useRef<Session | null>(null);
    // Identifies the current run; null when idle. A run that was cancelled
    // while the microphone was still opening finds itself replaced here.
    const run = useRef<object | null>(null);
    const options = useRef({ keyterms, onInterrupted });
    useEffect(() => { options.current = { keyterms, onInterrupted }; });

    const end = useCallback(() => {
        run.current = null;
        session.current = null;
        setState('idle');
        setText('');
    }, []);

    const start = useCallback(async () => {
        if (run.current) return;
        const me = {};
        run.current = me;
        const config = getAiConfig();
        const { voiceLanguage } = config;
        const engine = voiceEngine(config);
        let heard = '';
        setError(null);
        setText('');
        setState('starting');
        const cb: Callbacks = {
            onText: said => {
                if (run.current !== me) return;
                heard = said;
                setText(said);
            },
            onError: message => {
                if (run.current !== me) return;
                session.current?.cancel();
                end();
                setError(message);
                if (heard) options.current.onInterrupted(heard);
            },
        };
        try {
            const opened = engine === 'gemini'
                ? await startGemini(config.geminiKey.trim(), options.current.keyterms, cb)
                : engine === 'deepgram'
                    ? await startDeepgram(config.deepgramKey.trim(), voiceLanguage, options.current.keyterms, cb)
                    : startBrowser(voiceLanguage, cb);
            if (run.current !== me) {
                opened.cancel();
                return;
            }
            session.current = opened;
            setState('listening');
        } catch (err) {
            if (run.current !== me) return;
            end();
            setError(err instanceof DOMException ? micError(err) : err instanceof Error ? err.message : String(err));
        }
    }, [end]);

    const cancel = useCallback(() => {
        session.current?.cancel();
        end();
        setError(null);
    }, [end]);

    const stop = useCallback(async () => {
        const me = run.current;
        if (!session.current) {
            cancel();
            return '';
        }
        setState('stopping');
        const said = await session.current.stop();
        if (run.current !== me) return '';
        end();
        return said;
    }, [cancel, end]);

    useEffect(() => () => {
        session.current?.cancel();
        run.current = null;
    }, []);

    return { state, text, error, start, stop, cancel };
}

/** Opens and closes a Deepgram connection to prove the key and language work. */
export function testDeepgram(key: string, language: VoiceLanguage): Promise<void> {
    return new Promise((resolve, reject) => {
        const params = new URLSearchParams({ model: language === 'hi' ? 'nova-2' : 'nova-3', language });
        const socket = new WebSocket(`wss://api.deepgram.com/v1/listen?${params}`, ['token', key.trim()]);
        const timer = setTimeout(() => {
            socket.close();
            reject(new Error('Deepgram did not answer in time.'));
        }, 10_000);
        socket.onopen = () => {
            clearTimeout(timer);
            socket.send(JSON.stringify({ type: 'CloseStream' }));
            socket.close();
            resolve();
        };
        socket.onclose = () => {
            clearTimeout(timer);
            reject(new Error("Deepgram didn't accept the key for this language."));
        };
    });
}
