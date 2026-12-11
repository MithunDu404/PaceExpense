import type { DraftTransaction } from '@/shared/types/capture';

export type CaptureErrorCode = 'unauthenticated' | 'rate_limited' | 'invalid_input' | 'provider_error' | 'network';

export class CaptureError extends Error {
    code: CaptureErrorCode;
    constructor(message: string, code: CaptureErrorCode) {
        super(message);
        this.name = 'CaptureError';
        this.code = code;
    }
}

export async function parseCaptureTextRemote(rawText?: string): Promise<DraftTransaction[]> {
    void rawText;
    return [];
}

export type FinanceChatErrorCode = 'unauthenticated' | 'rate_limited' | 'invalid_input' | 'refused' | 'provider_error' | 'network';

export class FinanceChatError extends Error {
    code: FinanceChatErrorCode;
    constructor(message: string, code: FinanceChatErrorCode) {
        super(message);
        this.name = 'FinanceChatError';
        this.code = code;
    }
}

export async function sendFinanceChatMessage(userMessage: string, hideIncome: boolean): Promise<string> {
    void userMessage;
    void hideIncome;
    throw new FinanceChatError('Finance assistant is not available in offline mode.', 'provider_error');
}
