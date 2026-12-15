import { AiError } from '@/shared/ai/errors';
import { getAiConfig } from '@/shared/ai/aiConfig';
import { GEMINI_API, googleFailure, googleFetch, googleMessage, readBody } from '@/shared/ai/gemini';

/** Gemini Decision: quick yes/no, choice and score questions, about 0.7 s
 * for text. Free tier: 200 a minute, 10,000 a day. */
export const DECISION_MODEL = 'gemini-decision-1';

export type DecisionPart = { type: 'text'; text: string } | { type: 'image'; mime_type: string; data: string };
export type DecisionInput = string | DecisionPart[];

type Question =
    | { type: 'noul'; instructions: string }
    | { type: 'choice'; instructions: string; criteria: Record<string, string> };

export interface NoulAnswer { noul: number; confidence?: number }
export interface ChoiceAnswer { choice: string; confidence: number }

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

async function ask(input: DecisionInput, questions: Record<string, Question>, signal?: AbortSignal): Promise<Record<string, Record<string, unknown>>> {
    const key = getAiConfig().geminiKey.trim();
    if (!key) throw new AiError('Gemini Decision needs your Google AI Studio key in Settings.', 'unauthenticated');
    const response = await googleFetch(`${GEMINI_API}/decisions`, {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: DECISION_MODEL, input, questions }),
        signal,
    }, 20_000);
    const body = await readBody(response);
    if (!response.ok) throw googleFailure(response.status, googleMessage(body), 'Gemini Decision');
    const answers = (body as { answers?: unknown } | null)?.answers;
    if (!answers || typeof answers !== 'object') throw new AiError("Gemini Decision gave an answer that can't be read.", 'provider_error');
    const out = answers as Record<string, Record<string, unknown>>;
    for (const id of Object.keys(questions)) {
        if (!out[id] || typeof out[id] !== 'object') throw new AiError('Gemini Decision left out an answer.', 'provider_error');
    }
    return out;
}

/** How likely (0..1) the answer to a yes/no question is yes. */
export async function decideNoul(input: DecisionInput, instructions: string, signal?: AbortSignal): Promise<NoulAnswer> {
    const { q } = await ask(input, { q: { type: 'noul', instructions } }, signal);
    if (!isNumber(q.noul)) throw new AiError("Gemini Decision gave an answer that can't be read.", 'provider_error');
    return { noul: q.noul, confidence: isNumber(q.confidence) ? q.confidence : undefined };
}

/** One of `criteria`'s keys, with how sure it is (0..1). */
export async function decideChoice(input: DecisionInput, instructions: string, criteria: Record<string, string>, signal?: AbortSignal): Promise<ChoiceAnswer> {
    const { q } = await ask(input, { q: { type: 'choice', instructions, criteria } }, signal);
    if (typeof q.choice !== 'string' || !isNumber(q.confidence)) throw new AiError("Gemini Decision gave an answer that can't be read.", 'provider_error');
    return { choice: q.choice, confidence: q.confidence };
}

/** A data URL as a Decision image part. Google refuses inlineData/mimeType. */
export function imagePart(dataUrl: string): DecisionPart {
    const match = /^data:([^;]+);base64,(.*)$/.exec(dataUrl);
    if (!match) throw new Error('The image is not in a form Gemini Decision can read.');
    return { type: 'image', mime_type: match[1], data: match[2] };
}
