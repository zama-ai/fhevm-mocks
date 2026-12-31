/**
 * A value read from a JSON file, as text for a message: a string as it is, anything else as JSON.
 */
export function textOf(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value);
}
