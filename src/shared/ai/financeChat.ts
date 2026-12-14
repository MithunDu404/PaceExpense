import { z } from 'zod';
import { format } from 'date-fns';
import { AiError, callEdgeFunction, type AiErrorCode } from '@/shared/ai/edgeFunction';

export { AiError as FinanceChatError };
export type FinanceChatErrorCode = AiErrorCode;

const responseSchema = z.object({ response: z.string() });

/** `hideIncome` mirrors the income PIN lock: the function then strips every
 * income figure from what the model sees. */
export async function sendFinanceChatMessage(userMessage: string, hideIncome: boolean): Promise<string> {
    const { response } = await callEdgeFunction('finance-chat', { userMessage, hideIncome, today: format(new Date(), 'yyyy-MM-dd') }, responseSchema, 'the finance assistant');
    return response;
}
