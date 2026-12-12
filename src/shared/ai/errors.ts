export type AiErrorCode = 'unauthenticated' | 'rate_limited' | 'invalid_input' | 'refused' | 'provider_error' | 'network';

export class AiError extends Error {
    code: AiErrorCode;
    constructor(message: string, code: AiErrorCode, options?: ErrorOptions) {
        super(message, options);
        this.name = 'AiError';
        this.code = code;
    }
}
