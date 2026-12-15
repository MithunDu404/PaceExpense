import { describe, expect, it, vi } from 'vitest';
import { LIVE_WS, startGemini, transcribeSetup, type GeminiDeps, type SocketLike } from '@/shared/hooks/geminiVoice';

class FakeSocket implements SocketLike {
    readyState = 0;
    binaryType = 'blob';
    sent: string[] = [];
    closedWith: number | undefined;
    onopen: (() => void) | null = null;
    onmessage: ((e: { data: string | ArrayBuffer }) => void) | null = null;
    onclose: ((e: { code: number; reason: string }) => void) | null = null;
    onerror: (() => void) | null = null;
    url: string;
    constructor(url: string) { this.url = url; }
    send(data: string) { this.sent.push(data); }
    close(code?: number) {
        this.closedWith = code;
        if (this.readyState === 3) return;
        this.readyState = 3;
        this.onclose?.({ code: code ?? 1005, reason: '' });
    }
    open() {
        this.readyState = 1;
        this.onopen?.();
    }
    /** Google sends binary frames. */
    receive(message: object) {
        this.onmessage?.({ data: new TextEncoder().encode(JSON.stringify(message)).buffer as ArrayBuffer });
    }
    drop(code: number, reason: string) {
        this.readyState = 3;
        this.onclose?.({ code, reason });
    }
    get audio() { return this.sent.filter(s => s.includes('"audio"')).length; }
}

function rig() {
    const sockets: FakeSocket[] = [];
    let frame: (pcm: ArrayBuffer) => void = () => {};
    const micClosed = vi.fn();
    const deps: GeminiDeps = {
        socket: url => {
            const s = new FakeSocket(url);
            sockets.push(s);
            return s;
        },
        mic: async onFrame => {
            frame = onFrame;
            return { close: micClosed };
        },
    };
    const texts: string[] = [];
    const errors: string[] = [];
    const cb = { onText: (t: string) => texts.push(t), onError: (m: string) => errors.push(m) };
    const speak = () => frame(new Int16Array(640).buffer);
    return { deps, sockets, speak, texts, errors, cb, micClosed };
}

describe('Gemini Transcribe Live', () => {
    it('sends the setup first and audio only after setupComplete', async () => {
        const r = rig();
        await startGemini('AIza-test', ['Swiggy', 'Groceries'], r.cb, r.deps);
        const ws = r.sockets[0];
        expect(ws.url).toBe(`${LIVE_WS}?key=AIza-test`);
        expect(ws.binaryType).toBe('arraybuffer');
        r.speak();
        ws.open();
        expect(JSON.parse(ws.sent[0])).toEqual({ setup: transcribeSetup(['Swiggy', 'Groceries']) });
        expect(ws.audio).toBe(0);
        r.speak();
        ws.receive({ setupComplete: {} });
        // What was said while connecting goes out once Google is ready.
        expect(ws.audio).toBe(2);
        const audio = JSON.parse(ws.sent[1]);
        expect(audio.realtimeInput.audio.mimeType).toBe('audio/pcm;rate=16000');
        expect(typeof audio.realtimeInput.audio.data).toBe('string');
    });

    it('replaces the unfinished words and adds the final ones', async () => {
        const r = rig();
        await startGemini('k', [], r.cb, r.deps);
        const ws = r.sockets[0];
        ws.open();
        ws.receive({ setupComplete: {} });
        ws.receive({ serverContent: { interimInputTranscription: { text: 'lunch' } } });
        ws.receive({ serverContent: { interimInputTranscription: { text: 'lunch two fifty' } } });
        ws.receive({ serverContent: { inputTranscription: { text: 'Lunch 250.' } } });
        ws.receive({ serverContent: { interimInputTranscription: { text: 'auto' } } });
        expect(r.texts).toEqual(['lunch', 'lunch two fifty', 'Lunch 250.', 'Lunch 250. auto']);
    });

    it('ends the audio on stop and waits for the last words', async () => {
        const r = rig();
        const session = await startGemini('k', [], r.cb, r.deps);
        const ws = r.sockets[0];
        ws.open();
        ws.receive({ setupComplete: {} });
        ws.receive({ serverContent: { interimInputTranscription: { text: 'petrol five hundred' } } });
        const said = session.stop();
        await vi.waitFor(() => expect(ws.sent.at(-1)).toBe(JSON.stringify({ realtimeInput: { audioStreamEnd: true } })));
        ws.receive({ serverContent: { inputTranscription: { text: 'Petrol 500' } } });
        expect(await said).toBe('Petrol 500');
        expect(r.micClosed).toHaveBeenCalled();
        expect(ws.closedWith).toBe(1000);
        expect(r.errors).toEqual([]);
    });

    it("says Google's reason when it closes the connection", async () => {
        const r = rig();
        await startGemini('k', [], r.cb, r.deps);
        const ws = r.sockets[0];
        ws.open();
        ws.drop(1007, 'API key not valid. Please pass a valid API key.');
        expect(r.errors).toEqual(['Google closed the connection (1007: API key not valid. Please pass a valid API key.).']);
        expect(r.micClosed).toHaveBeenCalled();
    });

    it('reports a connection that never opened', async () => {
        const r = rig();
        await startGemini('k', [], r.cb, r.deps);
        r.sockets[0].drop(1006, '');
        expect(r.errors[0]).toMatch(/Couldn't connect to Gemini/);
    });

    it('carries on in a new session when Google says goAway', async () => {
        const r = rig();
        await startGemini('k', [], r.cb, r.deps);
        const first = r.sockets[0];
        first.open();
        first.receive({ setupComplete: {} });
        first.receive({ serverContent: { inputTranscription: { text: 'Chai 40' } } });
        first.receive({ goAway: { timeLeft: '10s' } });
        const second = r.sockets[1];
        expect(first.closedWith).toBe(1000);
        r.speak();
        second.open();
        second.receive({ setupComplete: {} });
        expect(second.audio).toBe(1);
        second.receive({ serverContent: { inputTranscription: { text: 'Auto 80' } } });
        expect(r.texts.at(-1)).toBe('Chai 40 Auto 80');
        expect(r.errors).toEqual([]);
    });

    it('leaves the language to Google, which hears English and Hindi mixed', () => {
        expect(transcribeSetup([]).inputAudioTranscription.languageCodes).toEqual([]);
    });
});
