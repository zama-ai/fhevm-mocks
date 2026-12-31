/**
 * `value`, or an error that names what is missing: for a value that the code before it proves present.
 */
export function defined<T>(value: T | undefined, what = 'value'): T {
  if (value === undefined) throw new Error(`missing ${what}`);
  return value;
}
