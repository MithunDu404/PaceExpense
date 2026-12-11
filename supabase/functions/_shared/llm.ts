// The only place a model or provider is named. Built on the AI SDK so every
// function gets the same provider-agnostic call, schema-validated structured
// output (Zod), token usage and retries; Gemini is primary, OpenRouter is the
// optional fallback when OPENROUTER_API_KEY is set.

import { generateText, Output, type LanguageModel } from 'npm:ai@7.1.1';
import { createGoogle } from 'npm:@ai-sdk/google@4.0.133';
import { createOpenRouter } from 'npm:@openrouter/ai-sdk-provider@3.1.0';
import type { z } from 'npm:zod@4.6.7';

// Both defaults cost nothing: Gemini 3.5 Flash-Lite is on the Gemini API free
// tier and openrouter/free routes to OpenRouter's zero-price models. Override
// with the GEMINI_MODEL / OPENROUTER_MODEL function secrets.
const GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const OPENROUTER_DEFAULT_MODEL = 'openrouter/free';

// Gemini 3 is tuned for its default temperature, so none is sent. Thinking
// tokens count against maxOutputTokens; a low level keeps replies from being
// cut off and keeps latency down for these short tasks.
const providerOptions = { google: { thinkingConfig: { thinkingLevel: 'low' as const } } };

export type LLMProvider = 'gemini' | 'openrouter';

export interface LLMUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface LLMCall {
  instructions: string;
  prompt: string;
  maxOutputTokens: number;
}

export class LLMError extends Error {
  provider: LLMProvider;

  constructor(provider: LLMProvider, message: string) {
    super(message);
    this.name = 'LLMError';
    this.provider = provider;
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function geminiModel(): LanguageModel {
  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) throw new LLMError('gemini', 'GEMINI_API_KEY is not configured');
  return createGoogle({ apiKey })(Deno.env.get('GEMINI_MODEL') ?? GEMINI_DEFAULT_MODEL);
}

function openRouterModel(): LanguageModel | null {
  const apiKey = Deno.env.get('OPENROUTER_API_KEY');
  if (!apiKey) return null;
  return createOpenRouter({ apiKey })(Deno.env.get('OPENROUTER_MODEL') ?? OPENROUTER_DEFAULT_MODEL);
}

async function withFallback<T>(run: (model: LanguageModel) => Promise<T>): Promise<T & { provider: LLMProvider }> {
  let primaryError: unknown;
  try {
    return { ...(await run(geminiModel())), provider: 'gemini' };
  } catch (error) {
    primaryError = error;
  }

  const fallback = openRouterModel();
  if (!fallback) throw new LLMError('gemini', describe(primaryError));
  try {
    return { ...(await run(fallback)), provider: 'openrouter' };
  } catch (fallbackError) {
    throw new LLMError(
      'openrouter',
      `Gemini failed (${describe(primaryError)}); OpenRouter fallback failed (${describe(fallbackError)})`,
    );
  }
}

function usageOf(usage: { inputTokens?: number; outputTokens?: number }): LLMUsage {
  return { inputTokens: usage.inputTokens ?? 0, outputTokens: usage.outputTokens ?? 0 };
}

export function generateReply(call: LLMCall) {
  return withFallback(async (model) => {
    const result = await generateText({
      model,
      instructions: call.instructions,
      prompt: call.prompt,
      maxOutputTokens: call.maxOutputTokens,
      providerOptions,
    });
    const text = result.text.trim();
    if (!text) throw new Error(`model returned no text (finish reason: ${result.finishReason})`);
    return { text, usage: usageOf(result.usage) };
  });
}

export function generateStructured<Schema extends z.ZodType>(call: LLMCall & { schema: Schema }) {
  return withFallback(async (model) => {
    const result = await generateText({
      model,
      instructions: call.instructions,
      prompt: call.prompt,
      maxOutputTokens: call.maxOutputTokens,
      providerOptions,
      output: Output.object({ schema: call.schema }),
    });
    return { output: result.output as z.infer<Schema>, usage: usageOf(result.usage) };
  });
}
