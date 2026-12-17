import { type ListVendoredOptions, listVendored } from '../base/list-vendored.ts';

/**
 * Prints the VENDD-01 vendored copies of the manifest, one line each: what an agent needs before it touches one.
 * Reads the disk only for `--pins`, which compares each pinned copy with its recorded digest.
 */
export function listVendoredCommand(options: ListVendoredOptions): void {
  const lines = listVendored(options);
  if (lines.length > 0) console.log(lines.join('\n'));
}
