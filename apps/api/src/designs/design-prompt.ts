import type { SpecFields } from '@zelo/shared';

/** Spec entries that change how the product looks. Price, dates and destination do not, so they stay out. */
const VISIBLE = [
  ['dimensions', 'Dimensions'], ['materials', 'Materials'], ['colors', 'Colours'], ['sizes', 'Sizes'], ['logo', 'Logo and artwork'], ['packaging', 'Packaging'], ['notes', 'Notes'],
] as const satisfies readonly (readonly [keyof SpecFields, string])[];

export interface DesignPrompt {
  instructions: string;
  productType: string | null;
  spec: SpecFields | null;
  /** The first picture sent is the version being changed. */
  isRevision: boolean;
  /** Reference pictures, not counting the version being changed. */
  references: number;
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ');
const quote = (text: string) => `"""\n${text.replaceAll('"""', '"')}\n"""`;

/** English frame around the person's own words, which are passed on untouched in whatever language they wrote. */
export function designPrompt(p: DesignPrompt): string {
  // One line each: a sheet either side can edit must not be able to add a section to this prompt.
  const details = VISIBLE.flatMap(([key, label]) => (p.spec?.[key] ? [`- ${label}: ${oneLine(p.spec[key])}`] : []));
  return [
    p.isRevision
      ? 'Revise a product concept picture for a manufacturer. The first attached picture is the current version.'
      : 'Create a product concept picture that a manufacturer can discuss with a buyer.',
    p.productType ? `Product: ${oneLine(p.productType)}` : 'Product: a bag, hat, shirt or pair of shoes, as described in the requirement.',
    details.length ? `Agreed specification:\n${details.join('\n')}` : '',
    p.references ? `The ${p.isRevision ? 'other ' : ''}attached picture${p.references > 1 ? 's are references' : ' is a reference'} for style, shape, material or artwork, to be used as the requirement says.` : '',
    `${p.isRevision ? 'Requested change' : 'Requirement'}, in the person's own words:\n${quote(p.instructions)}`,
    p.isRevision ? 'Change only what the requirement asks for. Keep everything it does not mention exactly as it is: shape, proportions, colours, materials, details, camera angle and background.' : '',
    'Where the requirement and the specification disagree, follow the requirement.',
    'Style: clean studio product photograph, one product, fully in frame, realistic materials and stitching, soft even light, plain light background, no people or props unless asked for.',
    'Do not invent brand names, logos or trademarks. Add no text, labels, watermarks or dimension lines unless the requirement asks for them.',
  ].filter(Boolean).join('\n\n');
}
