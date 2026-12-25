import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { matches, HELP } from '../src/components/info/help-items';
import { MAX_COMPARE } from '../src/components/catalog/use-compare';
import { LIMITS } from '../src/components/info/limits';
import { LEGAL_DOCS, LEGAL_SECTIONS } from '../src/components/info/legal-docs';
import { MAX_FILES_PER_MESSAGE } from '@zelo/shared';
import { numberExamples } from '../src/components/info/number-example';
import { parseProse, plainText } from '../src/components/info/prose-parse';

const words = (l: string) => JSON.parse(readFileSync(new URL(`../messages/${l}/info.json`, import.meta.url), 'utf8'));

describe('long text from the message files', () => {
  it('splits paragraphs, lists, links and passages to fill in', () => {
    expect(parseProse('Read [the rules](/legal/marketplace#animals) first.\n- one\n- [[name]] two\nEnd')).toEqual([
      { kind: 'p', items: [{ kind: 'text', text: 'Read ' }, { kind: 'link', text: 'the rules', href: '/legal/marketplace#animals' }, { kind: 'text', text: ' first.' }] },
      { kind: 'ul', items: [[{ kind: 'text', text: 'one' }], [{ kind: 'gap', text: 'name' }, { kind: 'text', text: ' two' }]] },
      { kind: 'p', items: [{ kind: 'text', text: 'End' }] },
    ]);
  });
  it('makes no link out of an address on another site', () => {
    expect(parseProse('[x](https://a.test) [y](javascript:1)')[0]).toEqual({ kind: 'p', items: [{ kind: 'text', text: '[x](https://a.test) [y](javascript:1)' }] });
  });
  it('gives the words alone for searching', () => expect(plainText('See [the page](/x).\n- a')).toBe('See  the page . a'));
});

it('shows a right and a wrong translation that the real check tells apart', () => {
  for (const reader of ['en', 'zh'] as const) {
    const { right, wrong } = numberExamples(reader);
    expect(right.ok).toBe(true);
    expect(right.original.figures.length).toBe(right.translation.figures.length);
    expect(wrong.ok).toBe(false);
    expect(wrong.says?.original).toMatch(/28/);
    expect(wrong.says?.translation).toMatch(/38/);
  }
});

it('finds help by all words, in any case', () => {
  expect(matches('Can I get a Sample first?', 'sample  FIRST')).toBe(true);
  expect(matches('Can I get a Sample first?', 'sample price')).toBe(false);
  expect(matches('运费怎么算？', '运费')).toBe(true);
});

it('has words for every help question and every legal section, and no others', () => {
  for (const l of ['en', 'zh']) {
    const m = words(l);
    expect(Object.keys(m.help.items).sort()).toEqual(Object.values(HELP).flatMap((s) => Object.keys(s)).sort());
    for (const d of LEGAL_DOCS) expect(Object.keys(m.legal[d].s)).toEqual(LEGAL_SECTIONS[d]);
  }
});

it('promises the limits that are really set', () => {
  expect(LIMITS.compare).toBe(MAX_COMPARE);
  expect(LIMITS.perMessage).toBe(MAX_FILES_PER_MESSAGE);
  const api = readFileSync(new URL('../../api/src/ai/ai.service.ts', import.meta.url), 'utf8');
  for (const [name, seconds] of [['translate', 60], ['assist', 60], ['listing', 60], ['image', 3600]] as const) expect(api).toContain(`${name}: { max: ${LIMITS[name]}, seconds: ${seconds} }`);
  expect(readFileSync(new URL('../../api/src/files/files.service.ts', import.meta.url), 'utf8')).toContain(`MAX_FILE_BYTES = ${LIMITS.size} * 1024 * 1024`);
});
