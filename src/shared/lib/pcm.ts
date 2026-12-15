/** Microphone in, speaker out, as the raw 16-bit PCM that Gemini's Live API
 * speaks. No library: an AudioWorklet resamples on the audio thread. */

export const MIC_RATE = 16000;
export const SPEAKER_RATE = 24000;

// 40 ms frames at 16 kHz, whatever the device rate (often 48 kHz).
const WORKLET = `
class PcmTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / ${MIC_RATE};
    this.pos = 0;
    this.out = new Int16Array(${MIC_RATE / 25});
    this.n = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    const len = ch ? ch.length : 128;
    while (this.pos < len) {
      const i = Math.floor(this.pos);
      const f = this.pos - i;
      const a = ch ? ch[i] || 0 : 0;
      const b = ch ? (i + 1 < len ? ch[i + 1] : a) : 0;
      const v = Math.max(-1, Math.min(1, a + (b - a) * f));
      this.out[this.n++] = v < 0 ? v * 0x8000 : v * 0x7fff;
      if (this.n === this.out.length) {
        this.port.postMessage(this.out.buffer.slice(0));
        this.n = 0;
      }
      this.pos += this.ratio;
    }
    this.pos -= len;
    return true;
  }
}
registerProcessor('pcm-tap', PcmTap);
`;

export interface Mic {
    /** Stops the microphone and frees the audio graph. */
    close: () => void;
}

/** Opens the microphone and calls `onFrame` with 40 ms of 16 kHz PCM. */
export async function openMic(onFrame: (pcm: ArrayBuffer) => void): Promise<Mic> {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
    const ctx = new AudioContext();
    try {
        const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
        try {
            await ctx.audioWorklet.addModule(url);
        } finally {
            URL.revokeObjectURL(url);
        }
        const source = ctx.createMediaStreamSource(stream);
        const tap = new AudioWorkletNode(ctx, 'pcm-tap');
        tap.port.onmessage = e => onFrame(e.data as ArrayBuffer);
        source.connect(tap);
        return {
            close: () => {
                tap.port.onmessage = null;
                source.disconnect();
                stream.getTracks().forEach(t => t.stop());
                void ctx.close();
            },
        };
    } catch (err) {
        stream.getTracks().forEach(t => t.stop());
        void ctx.close();
        throw err;
    }
}

export function toBase64(buf: ArrayBuffer): string {
    const bytes = new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
}

export function fromBase64(data: string): ArrayBuffer {
    const s = atob(data);
    const bytes = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    return bytes.buffer;
}

/** Plays 24 kHz PCM chunks back to back; `stop()` cuts it off at once
 * (the user started talking over it). */
export class Speaker {
    private ctx: AudioContext | null = null;
    private next = 0;
    private playing = new Set<AudioBufferSourceNode>();

    /** Call from a tap or click: browsers only start audio after one. */
    unlock(): void {
        this.ctx ??= new AudioContext({ sampleRate: SPEAKER_RATE });
        void this.ctx.resume();
    }

    play(base64: string): void {
        this.unlock();
        const ctx = this.ctx!;
        const pcm = new Int16Array(fromBase64(base64));
        if (pcm.length === 0) return;
        const buffer = ctx.createBuffer(1, pcm.length, SPEAKER_RATE);
        const ch = buffer.getChannelData(0);
        for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 0x8000;
        const node = ctx.createBufferSource();
        node.buffer = buffer;
        node.connect(ctx.destination);
        const at = Math.max(ctx.currentTime + 0.03, this.next);
        node.start(at);
        this.next = at + buffer.duration;
        this.playing.add(node);
        node.onended = () => this.playing.delete(node);
    }

    get busy(): boolean {
        return this.playing.size > 0;
    }

    stop(): void {
        this.playing.forEach(n => n.stop());
        this.playing.clear();
        this.next = 0;
    }

    close(): void {
        this.stop();
        void this.ctx?.close();
        this.ctx = null;
    }
}
