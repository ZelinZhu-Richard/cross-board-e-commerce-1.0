import { expect, it } from 'vitest';
import { actionKey, areaOf } from '../src/components/admin/audit-text';
import { axisTop, formatUsd, sharePercent } from '../src/components/admin/format';

it('picks a round axis just above the highest day', () => {
  for (const [max, top] of [[0.0194, 0.02], [0.021, 0.05], [3, 5], [10, 10]] as const) expect(axisTop(max)).toBeCloseTo(top);
  expect(axisTop(0)).toBeGreaterThan(0);
});
it('keeps small AI costs visible', () => {
  expect(formatUsd(0.0194, 'en')).toBe('$0.0194');
  expect(formatUsd(10, 'en')).toBe('$10.00');
});
it('never divides by nothing', () => { expect(sharePercent(0, 0)).toBe(0); expect(sharePercent(1, 3)).toBe(33); });
it('sorts audit actions into areas and turns them into message keys', () => {
  expect(actionKey('supplier.decision')).toBe('supplier_decision');
  expect(areaOf('team.invite.revoke')).toBe('team');
  expect(areaOf('translation.correct')).toBe('other');
});
