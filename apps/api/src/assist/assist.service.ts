import { Injectable } from '@nestjs/common';
import { detectLocale, findGlossaryTerms, type AssistResult, type AssistTask, type assistSchema, type GlossaryTerm, type Locale } from '@zelo/shared';
import type { z } from 'zod';
import { AiService } from '../ai/ai.service.js';
import type { OrgActor } from '../auth/session.js';
import { AccessService } from '../chat/access.js';
import { AppError } from '../core/errors.js';
import { checkQuote, checkSpec } from './assist-checks.js';
import { asData, AssistContextService } from './assist-context.js';
import { assistSystem } from './assist-prompts.js';
import { keepSentences, overcommits } from './assist-words.js';
import { explainAnswer, questionsAnswer, quoteAnswer, replyAnswer, specAnswer, summaryAnswer } from './assist-schemas.js';

type Input = z.output<typeof assistSchema>;
const tidy = (list: string[], max = 12) => list.map((s) => s.trim()).filter(Boolean).slice(0, max);

/** Suggestions for one person. The answer goes back to the asker and nowhere else: nothing here saves, posts or changes a deal. */
@Injectable()
export class AssistService {
  constructor(private readonly access: AccessService, private readonly ai: AiService, private readonly contexts: AssistContextService) {}

  async run(actor: OrgActor, conversationId: string, input: Input): Promise<AssistResult> {
    const access = await this.access.require(actor, conversationId);
    if (input.task === 'DRAFT_QUOTE' && access.side !== 'SUPPLIER') throw new AppError('FORBIDDEN', 'Only the supplier can draft a quotation');
    const terms = input.task === 'EXPLAIN' ? this.termsFor(input) : [];
    const known = input.task === 'EXPLAIN' ? fromGlossary(input.input!, terms, input.locale) : null;
    if (known) return known;

    const ctx = await this.contexts.build(access);
    const { locale } = input;
    const ask = <T>(schema: z.ZodType<T>, note = '') => this.ai.structured({
      feature: 'assist', name: `assist_${input.task.toLowerCase()}`, schema, strong: true, actor: { userId: actor.userId, orgId: actor.org.id },
      system: [assistSystem(input.task, access.side, locale), terms.length ? `Reference terms:\n${terms.map((t) => `- ${t.en} = ${t.zh}: ${locale === 'zh' ? t.note_zh : t.note_en}`).join('\n')}` : '', note].filter(Boolean).join('\n'),
      user: [ctx.prompt, input.input && USES_INPUT.has(input.task) ? `<request>\n${asData(input.input)}\n</request>` : ''].filter(Boolean).join('\n\n'),
    });

    switch (input.task) {
      case 'SUMMARIZE': {
        return this.checked((note) => ask(summaryAnswer, note), (a, last) => {
          const known = (...texts: string[]) => !texts.some((x) => ctx.shown.hasUnknown(x, locale));
          const summary = a.summary.trim();
          const [agreed, open] = [a.agreed, a.open].map((list) => list.filter((x) => known(x))) as [string[], string[]];
          const mismatches = a.mismatches.filter((m) => known(m.about, m.buyer, m.supplier));
          const complete = agreed.length === a.agreed.length && open.length === a.open.length && mismatches.length === a.mismatches.length;
          return known(summary) && (complete || last) ? { task: 'SUMMARIZE', summary, agreed: tidy(agreed), open: tidy(open), mismatches: mismatches.slice(0, 12) } : null;
        });
      }
      case 'EXTRACT_SPEC': return checkSpec(await ask(specAnswer), ctx, locale);
      case 'QUESTIONS': return this.checked((note) => ask(questionsAnswer, note), (a) => {
        const questions = tidy(a.questions.filter((q) => !ctx.shown.hasUnknown(q, locale)), 8);
        return questions.length || !a.questions.length ? { task: 'QUESTIONS', questions } : null;
      });
      case 'DRAFT_REPLY': {
        // A figure nobody mentioned is a promise nobody made ("we ship within 5 days"), and so is "samples are free".
        const request = input.input ?? '';
        if (input.input) ctx.agreed.add(input.input, detectLocale(input.input), { seq: null, at: new Date() });
        return this.checked((note) => ask(replyAnswer, note), (a, last) => {
          const extra = overcommits(a.text, request);
          // Second try: leave out what the person did not ask to say, if a message is left without it.
          const text = last && extra.length ? keepSentences(a.text, locale, (s) => !extra.includes(s)) : a.text.trim();
          return text && (last || !extra.length) && !ctx.agreed.hasUnknown(text, locale) ? { task: 'DRAFT_REPLY', text } : null;
        });
      }
      case 'EXPLAIN': {
        const asked = input.input!;
        const [record, note] = [{ seq: null, at: new Date() }, (t: GlossaryTerm) => (locale === 'zh' ? t.note_zh : t.note_en)];
        ctx.shown.add(asked, detectLocale(asked), record);
        for (const t of terms) ctx.shown.add(note(t), locale, record);
        const known = (s: string) => !ctx.shown.hasUnknown(s, locale);
        return this.checked((n) => ask(explainAnswer, n), (a, last) => {
          // "Your supplier agreed to $2.10" must not come from an explanation. A general sentence without the figure can stay.
          const explanation = last ? keepSentences(a.explanation, locale, known) : a.explanation.trim();
          const example = a.example?.trim() || null;
          if (!explanation || !known(explanation) || (!last && example && !known(example))) return null;
          return { task: 'EXPLAIN', term: known(a.term) && a.term.trim() ? a.term.trim() : asked, explanation, example: example && known(example) ? example : null };
        });
      }
      case 'DRAFT_QUOTE': return checkQuote(await ask(quoteAnswer), ctx, locale);
    }
  }

  /** Ask, and ask once more when the answer contains a figure nobody wrote or a promise nobody asked for. What still does is left out or refused, not shown. */
  private async checked<T>(write: (note?: string) => Promise<T>, accept: (answer: T, last: boolean) => AssistResult | null): Promise<AssistResult> {
    for (const note of ['', 'An earlier draft contained a figure, or accepted or promised something, that is not in the request or the conversation. Leave that out.']) {
      const result = accept(await write(note), note !== '');
      if (result) return result;
    }
    throw new AppError('AI_FAILED', 'The answer contained figures or promises nobody mentioned');
  }

  private termsFor(input: Input): GlossaryTerm[] {
    if (!input.input) throw new AppError('VALIDATION', 'Say what to explain', { input: 'Enter a term or sentence' });
    return findGlossaryTerms(input.input, 8);
  }
}

const USES_INPUT = new Set<AssistTask>(['DRAFT_REPLY', 'EXPLAIN']);

/** A term our own glossary covers is answered from it: at once, free, and also without AI. */
function fromGlossary(asked: string, terms: GlossaryTerm[], locale: Locale): AssistResult | null {
  const plain = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[?!.。]+$/, '').replace(/\s+/g, ' ').trim();
  const term = terms.find((t) => [t.en, t.zh, ...(t.enAliases ?? []), ...(t.zhAliases ?? [])].some((name) => plain(name) === plain(asked)));
  if (!term) return null;
  return { task: 'EXPLAIN', term: term.en === term.zh ? term.en : locale === 'zh' ? `${term.zh} (${term.en})` : `${term.en} (${term.zh})`, explanation: locale === 'zh' ? term.note_zh : term.note_en, example: null };
}
