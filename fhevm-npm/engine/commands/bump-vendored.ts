import { type BumpVendoredResult, bumpVendored } from '../base/bump-vendored.ts';
import type { CommandReport } from '../base/diagnostics.ts';

/**
 * `bump vendored <package> [--tag <tag>] [--commit <sha>] [--repository <url>] [--check]`: every pin
 * under that package moves to the tag or the commit, at least one given, and everything derived from the pin follows — digests, copies, and each
 * owning package.json's `fhevm.vendoredFrom`. What it does NOT decide is what the new upstream means for
 * the code that wraps it; the report says whether the copies change, which is when that question arises.
 */
export async function bumpVendoredCommand(options: {
  readonly workspaceRoot: string;
  readonly manifestFile: string;
  readonly selector: string;
  readonly repository?: string;
  readonly tag?: string | undefined;
  readonly commit?: string | undefined;
  readonly check: boolean;
  readonly verbose: boolean;
}): Promise<CommandReport> {
  const onProgress = options.verbose
    ? (message: string): void => {
        console.log(message);
      }
    : undefined;

  return bumpReport(await bumpVendored({ ...options, onProgress }), options.check);
}

/** What a bump moved, wrote and found, as the report the CLI prints. */
export function bumpReport(result: BumpVendoredResult, check: boolean): CommandReport {
  const written = result.sync?.written ?? [];
  const perEntry = result.entries.map((entry) => {
    const touched = written.filter((path) => path.replace(/^removed /, '').startsWith(`${entry.relPath}/`)).length;
    const change = !entry.copiesChange
      ? 'copies unchanged'
      : check
        ? 'copies WOULD change'
        : `${String(touched)} file(s) rewritten`;
    return `${entry.packageKey} ${entry.relPath}: ${entry.from.tag ?? 'no tag'} (${entry.from.commit.slice(0, 12)}) → ${entry.to.tag ?? 'no tag'} (${entry.to.commit.slice(0, 12)}), ${change}`;
  });

  return {
    command: check ? 'bump-vendored --check' : 'bump-vendored',
    checkedPackageKeys: result.entries.map((entry) => entry.packageKey),
    checkedItemLabel: 'pinned tree(s)',
    // Printed at every verbosity: a bump that changed nothing and one that rewrote twenty files must
    // read differently, and the difference is what tells the operator whether the wrappers need a look.
    notes: [...perEntry, manifestNote(result, check)].filter((note) => note.length > 0),
    verboseSuccesses: written.map((path) => (path.startsWith('removed ') ? path : `wrote ${path}`)),
    violations: result.violations,
  };
}

/**
 * Whether npm-manifest.json moved. A bump whose copies did not sync leaves the manifest at the old pins and the copies
 * half-moved, so the note names the command that puts them back.
 */
function manifestNote(result: BumpVendoredResult, check: boolean): string {
  if (result.manifestWritten) return 'npm-manifest.json written';
  if (check) return 'nothing written (--check)';
  if ((result.sync?.violations.length ?? 0) > 0) {
    return "npm-manifest.json not written: the copies did not sync; run 'fhevm-npm sync vendored' to put them back at the recorded pins";
  }
  return result.violations.length > 0 ? 'npm-manifest.json not written' : '';
}
