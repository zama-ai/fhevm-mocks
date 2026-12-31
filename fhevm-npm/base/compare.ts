/**
 * The first difference that is not zero, or zero: a sort by several keys, the most important one first.
 */
export function firstDifference(...differences: readonly number[]): number {
  return differences.find((difference: number) => difference !== 0) ?? 0;
}
