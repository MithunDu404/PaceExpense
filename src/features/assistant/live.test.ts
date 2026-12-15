import { describe, expect, it, vi } from 'vitest';
import type { AppSettings, Category, Transaction } from '@/shared/types';
import { LiveSession, liveSetup, readLive, type LiveDeps, type LiveHandlers } from '@/features/assistant/live';
import { LIVE_TOOLS, runLiveTools } from '@/features/assistant/liveTools';
import { Refs, type FinanceData } from '@/features/assistant/context';
import type { SocketLike } from '@/shared/hooks/geminiVoice';

class FakeSocket implements SocketLike {
    readyState = 0;
    binaryType = 'blob';
    sent: string[] = [];
    url: string;
    onopen: (() => void) | null = null;
    onmessage: ((e: { data: string | ArrayBuffer }) => void) | null = null;
    onclose: ((e: { code: number; reason: string }) => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(url: string) { this.url = url; }
    send(data: string) { this.sent.push(data); }
    close() { this.readyState = 3; }
    open() { this.readyState = 1; this.onopen?.(); }
    receive(message: object) { this.onmessage?.({ data: new TextEncoder().encode(JSON.stringify(message)).buffer as ArrayBuffer }); }
    json(i: number) { return JSON.parse(this.sent[i]) as Record<string, unknown>; }
}

function rig(onTools: LiveHandlers['onTools'] = async calls => calls.map(() => '{"ok":true}')) {
    const sockets: FakeSocket[] = [];
    let frame: (pcm: ArrayBuffer) => void = () => {};
    const played: string[] = [];
    const speaker = { play: (d: string) => void played.push(d), stop: vi.fn(), close: vi.fn(), unlock: vi.fn() };
    const deps: LiveDeps = {
        socket: url => { const s = new FakeSocket(url); sockets.push(s); return s; },
        mic: async f => { frame = f; return { close: vi.fn() }; },
        speaker: () => speaker,
    };
    const heard: [string, boolean][] = [];
    const said: string[] = [];
    const errors: string[] = [];
    const on: LiveHandlers = {
        onHeard: (t, f) => heard.push([t, f]),
        onSaid: t => said.push(t),
        onTurnDone: () => {},
        onTools,
        onSpeaking: () => {},
        onError: m => errors.push(m),
    };
    const setups: (string | undefined)[] = [];
    const session = new LiveSession('AIza-test', handle => { setups.push(handle); return { model: 'models/gemini-4-live' }; }, on, deps);
    return { session, sockets, speak: () => frame(new Int16Array(640).buffer), played, speaker, heard, said, errors, setups };
}

describe('Gemini Live', () => {
    it('builds the setup from Settings', () => {
        const setup = liveSetup('be brief', LIVE_TOOLS, { voice: 'Puck', language: 'hi-IN', thinking: 'low' });
        expect(setup.generationConfig).toEqual({
            responseModalities: ['AUDIO'],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } }, languageCode: 'hi-IN' },
            thinkingConfig: { thinkingLevel: 'LOW' },
        });
        expect(setup.tools[0].functionDeclarations.map(f => f.name)).toEqual(['lookup', 'propose_changes']);
        expect(liveSetup('x', [], { voice: 'Kore', language: 'auto', thinking: 'minimal' }).generationConfig.speechConfig).not.toHaveProperty('languageCode');
    });

    it('reads toolCall and turnComplete arriving together', () => {
        expect(readLive(JSON.stringify({ serverContent: { turnComplete: true }, toolCall: { functionCalls: [{ id: 'c1', name: 'lookup', args: { from: 'a' } }] } })))
            .toEqual([{ kind: 'tools', calls: [{ id: 'c1', name: 'lookup', args: { from: 'a' } }] }, { kind: 'done' }]);
    });

    it('holds audio until setupComplete, plays answers and stops on interruption', async () => {
        const r = rig();
        await r.session.start();
        const ws = r.sockets[0];
        r.speak();
        ws.open();
        expect(ws.json(0)).toEqual({ setup: { model: 'models/gemini-4-live' } });
        expect(ws.sent).toHaveLength(1);
        ws.receive({ setupComplete: {} });
        expect(ws.sent).toHaveLength(2);
        ws.receive({ serverContent: { inputTranscription: { text: 'How much on food?' } } });
        ws.receive({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAAA' } }] }, outputTranscription: { text: 'About' } } });
        ws.receive({ serverContent: { interrupted: true } });
        expect(r.heard).toEqual([['How much on food?', true]]);
        expect(r.said).toEqual(['About']);
        expect(r.played).toEqual(['AAAA']);
        expect(r.speaker.stop).toHaveBeenCalled();
    });

    it('answers a tool call with toolResponse', async () => {
        const onTools = vi.fn(async () => ['{"total":650}']);
        const r = rig(onTools);
        await r.session.start();
        const ws = r.sockets[0];
        ws.open();
        ws.receive({ setupComplete: {} });
        ws.receive({ toolCall: { functionCalls: [{ id: 'c1', name: 'lookup', args: {} }] }, serverContent: { turnComplete: true } });
        await vi.waitFor(() => expect(ws.sent.some(s => s.includes('toolResponse'))).toBe(true));
        expect(JSON.parse(ws.sent.find(s => s.includes('toolResponse'))!)).toEqual({
            toolResponse: { functionResponses: [{ id: 'c1', name: 'lookup', response: { result: '{"total":650}', scheduling: 'WHEN_IDLE' } }] },
        });
    });

    it('resumes in a new session on goAway with the latest handle', async () => {
        const r = rig();
        await r.session.start();
        const first = r.sockets[0];
        first.open();
        first.receive({ setupComplete: {} });
        first.receive({ sessionResumptionUpdate: { newHandle: 'h-2', resumable: true } });
        first.receive({ goAway: {} });
        r.sockets[1].open();
        expect(r.setups).toEqual([undefined, 'h-2']);
        expect(r.errors).toEqual([]);
    });

    it("says Google's reason when the session closes", async () => {
        const r = rig();
        await r.session.start();
        const ws = r.sockets[0];
        ws.open();
        ws.onclose?.({ code: 1008, reason: 'Quota exceeded' });
        expect(r.errors).toEqual(['Gemini Live closed the connection (1008: Quota exceeded).']);
    });

    it('typed words go as a user turn', async () => {
        const r = rig();
        await r.session.start();
        const ws = r.sockets[0];
        expect(r.session.say('hi')).toBe(false);
        ws.open();
        ws.receive({ setupComplete: {} });
        expect(r.session.say('add 300 lunch')).toBe(true);
        expect(ws.json(ws.sent.length - 1)).toEqual({ clientContent: { turns: [{ role: 'user', parts: [{ text: 'add 300 lunch' }] }], turnComplete: true } });
    });
});

const settings: AppSettings = { currency: 'INR', currencySymbol: '₹', theme: 'dark', monthlyIncomeGoal: 0, incomePinEnabled: false, incomePinHash: null, cycleStartDay: 1 };
const categories: Category[] = [{ id: 'food', name: 'Food', icon: 'food', color: '#000', type: 'expense' }];
const transactions: Transaction[] = [
    { id: 'a', amount: 250, type: 'expense', categoryId: 'food', description: 'Swiggy', date: '2026-12-09' },
    { id: 'b', amount: 90000, type: 'income', categoryId: 'food', description: 'Salary', date: '2026-12-01' },
];
const data = (incomeHidden = false): FinanceData => ({ transactions, categories, budgets: [], goals: [], settings, incomeHidden });

describe('Live tools', () => {
    it('runs a lookup exactly and turns proposals into actions, writing nothing', () => {
        const out = runLiveTools([
            { id: '1', name: 'lookup', args: { type: 'expense', from: '2026-12-01', to: '2026-12-31' } },
            { id: '2', name: 'propose_changes', args: { actions: [{ kind: 'add_transaction', type: 'expense', amount: 300, description: 'Lunch', categoryId: 'food', date: '2026-12-10' }] } },
            { id: '3', name: 'nope', args: {} },
        ], data(), new Refs());
        expect(JSON.parse(out.results[0])).toMatchObject({ count: 1, total: 250 });
        expect(JSON.parse(out.results[1])).toMatchObject({ shown: 1 });
        expect(out.results[2]).toMatch(/No tool named nope/);
        expect(out.actions).toEqual([{ kind: 'add_transaction', type: 'expense', amount: 300, description: 'Lunch', categoryId: 'food', date: '2026-12-10' }]);
    });

    it('shows the valid actions and tells the model which were not shown', () => {
        const out = runLiveTools([
            { id: '1', name: 'propose_changes', args: { actions: [
                { kind: 'add_transaction', type: 'expense', amount: 50, description: 'Juice', date: '2026-12-15' },
                { kind: 'add_transaction', type: 'expense', amount: 50, description: 'No date' },
            ] } },
            { id: '2', name: 'propose_changes', args: {} },
        ], data(), new Refs());
        expect(out.actions).toHaveLength(1);
        const first = JSON.parse(out.results[0]);
        expect(first.shown).toBe(1);
        expect(first.notShown[0]).toMatch(/action 2: date/);
        expect(JSON.parse(out.results[1])).toMatchObject({ shown: 0 });
    });

    it('keeps income out while it is locked and reports bad arguments', () => {
        const out = runLiveTools([
            { id: '1', name: 'propose_changes', args: { actions: [{ kind: 'add_transaction', type: 'income', amount: 5, description: 'x', date: '2026-12-10' }] } },
            { id: '2', name: 'lookup', args: { type: 'income', from: '2026-12-01', to: '2026-12-31' } },
            { id: '3', name: 'lookup', args: { from: 5 } },
        ], data(true), new Refs());
        expect(out.actions).toEqual([]);
        expect(JSON.parse(out.results[1])).toEqual({ error: 'Income is hidden while it is locked.' });
        expect(out.results[2]).toMatch(/Bad lookup/);
    });
});
