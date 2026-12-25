import { CURRENCIES, FEE_KINDS, INCOTERMS, SPEC_FIELDS } from '@zelo/shared';
import { z } from 'zod';

/*
 * What the model fills in. OpenAI structured output wants an object at the root with every property
 * required, so "unknown" is null here and turned into a missing field by the code that maps answers.
 * Money is in major units, as people write it: converting to cents is arithmetic, and code does that.
 */
const words = z.string().nullable();
const currency = z.enum(CURRENCIES);

export const summaryAnswer = z.object({
  summary: z.string(),
  agreed: z.array(z.string()),
  open: z.array(z.string()),
  mismatches: z.array(z.object({ about: z.string(), buyer: z.string(), supplier: z.string() })),
});
export const specAnswer = z.object({
  product: words, quantity: z.number().nullable(), dimensions: words, materials: words, colors: words, sizes: words, logo: words, packaging: words, certifications: words,
  targetPrice: z.object({ amount: z.number(), currency }).nullable(),
  destination: words,
  deliverBy: z.string().nullable().describe('YYYY-MM-DD'),
  notes: words,
  evidence: z.array(z.object({ field: z.enum(SPEC_FIELDS), seq: z.number() })),
  unclear: z.array(z.string()),
});
export const questionsAnswer = z.object({ questions: z.array(z.string()) });
export const replyAnswer = z.object({ text: z.string() });
export const explainAnswer = z.object({ term: z.string(), explanation: z.string(), example: z.string().nullable() });
export const quoteAnswer = z.object({
  currency: currency.nullable(),
  items: z.array(z.object({ description: z.string(), quantity: z.number().nullable(), unitPrice: z.number().nullable() })),
  fees: z.array(z.object({ kind: z.enum(FEE_KINDS), label: z.string(), amount: z.number().nullable() })),
  shippingCost: z.number().nullable(),
  incoterm: z.enum(INCOTERMS).nullable(),
  incotermPlace: words,
  leadTimeDays: z.number().nullable(),
  validUntil: z.string().nullable().describe('YYYY-MM-DD'),
  milestones: z.array(z.object({ label: z.enum(['FULL', 'DEPOSIT', 'BEFORE_SHIPMENT', 'BALANCE']), percent: z.number() })),
});
export type SpecAnswer = z.output<typeof specAnswer>;
export type QuoteAnswer = z.output<typeof quoteAnswer>;
