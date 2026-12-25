import type { z } from 'zod';

export interface AiUsageCount { inputTokens: number; cachedTokens: number; outputTokens: number; costMicros: number }
export interface StructuredRequest<T> {
  model: string;
  effort: 'none' | 'low' | 'medium';
  /** Schema name sent to the service. */
  name: string;
  schema: z.ZodType<T>;
  system: string;
  user: string;
  maxOutputTokens: number;
  timeoutMs: number;
  /** Hashed user id, for the provider's abuse checks. */
  safetyId?: string;
}
export interface ImageRequest { model: string; quality: 'low' | 'medium' | 'high'; prompt: string; references: { data: Buffer; mime: string }[]; safetyId?: string }

/** Everything Zelo needs from an AI vendor. Write another class to switch vendor. */
export interface AiProvider {
  structured<T>(req: StructuredRequest<T>): Promise<{ data: T; usage: AiUsageCount }>;
  image(req: ImageRequest): Promise<{ data: Buffer; mime: string; usage: AiUsageCount }>;
}
export const AI_PROVIDER = Symbol('AI_PROVIDER');

export class AiProviderError extends Error {
  /**
   * `message` goes to the logs, so it must never hold model output or anything a person wrote.
   * `cost`: micros when known, 0 when the call was surely not billed, null when we cannot tell.
   */
  constructor(readonly kind: 'REFUSED' | 'CONFIG' | 'BUSY' | 'FAILED', message: string, readonly cost: number | null = null) { super(message); }
}
