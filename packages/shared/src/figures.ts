/**
 * Number-safe translation checking. Pull every quantity, price, percentage, measure, date and
 * code out of a message and its translation, and compare them. Pure, no dependencies.
 */
export type { Figure, FigureCheck, FigureKind } from './figures/types.js';
export { extractFigures } from './figures/scan.js';
export { checkFigures } from './figures/check.js';
