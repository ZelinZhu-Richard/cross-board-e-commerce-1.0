import { expect, it } from 'vitest';
import { exampleTalk } from '../src/components/home/example-talk';

it('shows an example whose figures really pass the chat check', () => {
  const talk = exampleTalk();
  expect(talk.every((t) => t.ok)).toBe(true);
  expect(talk[0]!.twins).toEqual([{ en: '15,000', zh: '1.5万' }, { en: '$2.60', zh: '2.60美元' }]);
  for (const turn of talk) for (const l of ['en', 'zh'] as const) expect(turn.pieces[l].flatMap((p) => p.pair ?? []).sort()).toEqual(turn.twins.map((_, i) => i));
});
