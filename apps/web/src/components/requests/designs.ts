import type { DesignRow, DesignVersionView, OrgType } from '@zelo/shared';

/**
 * The version that stands for a design: the agreed one, else the newest finished picture, else whatever
 * is being made. `newer` is set when work went on after that version.
 */
export function face(d: Pick<DesignRow, 'versions' | 'agreedVersionId'>): { version: DesignVersionView; newer: DesignVersionView | null } {
  const versions = [...d.versions].sort((a, b) => b.version - a.version);
  const version = versions.find((v) => v.id === d.agreedVersionId) ?? versions.find((v) => v.status === 'READY') ?? versions[0]!;
  return { version, newer: versions[0]!.version > version.version && versions[0]!.status !== 'FAILED' ? versions[0]! : null };
}

export const DESIGN_FILTERS = ['all', 'mine', 'agreed'] as const;
export type DesignFilter = (typeof DESIGN_FILTERS)[number];
/** "mine": there is a finished picture this company has not approved yet, whether or not the other one has. */
export function matches(d: DesignRow, side: OrgType, filter: DesignFilter): boolean {
  const { version: v } = face(d);
  if (filter === 'agreed') return d.agreedVersionId !== null;
  if (filter === 'mine') return d.agreedVersionId === null && v.status === 'READY' && !v.approvedBy.includes(side);
  return true;
}
