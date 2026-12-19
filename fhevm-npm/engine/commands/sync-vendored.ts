import type { CommandReport } from '../base/diagnostics.ts';
import { type SyncVendoredResult, syncPinnedVendored, syncVendored } from '../base/sync-vendored.ts';
import type { NpmManifest } from '../manifest.ts';

/**
 * Writes both kinds of vendored content, or compares them with `--check`.
 *
 * Two kinds, one command and one manifest: npm-manifest.json declares both the shared TypeScript
 * copied out of common-vendored/src and the pinned Solidity taken from another repository at a commit. They were separate before — the
 * TypeScript had a writer and the Solidity had only a checker — which is what made a tag bump a manual
 * edit that `check-vendored-origin` graded afterwards.
 */
export function syncVendoredCommand(options: {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
  readonly check: boolean;
  readonly digest?: boolean;
  readonly ci?: boolean;
  /** Only the VENDD-02 local copies: no pinned tree is read, so it needs no network. */
  readonly local?: boolean;
  readonly verbose: boolean;
}): CommandReport {
  // Progress only in verbose mode: this walks 40 files across five destinations and two of them cost
  // most of the second, so a quiet run should say nothing until its report.
  const onProgress = options.verbose
    ? (message: string): void => {
        console.log(message);
      }
    : undefined;
  const withProgress = { ...options, onProgress };

  if (options.verbose) {
    console.log(
      options.digest === true
        ? '🔑 sync-vendored: computing each pinned digest from upstream'
        : options.check
          ? `🔎 sync-vendored: comparing ${options.local === true ? 'the local copies' : 'every destination'}`
          : `📄 sync-vendored: writing ${options.local === true ? 'the local copies' : 'every destination'}`,
    );
  }

  // `--digest` is about the pinned trees only: the shared TypeScript has no upstream commit to download.
  if (options.digest === true) {
    const only = syncPinnedVendored(withProgress);
    return {
      command: 'sync-vendored --digest',
      checkedPackageKeys: [...only.destinations],
      checkedItemLabel: 'pinned tree(s)',
      violations: only.violations,
    };
  }

  const local = syncVendored(withProgress);
  const results = options.local === true ? [local] : [local, syncPinnedVendored(withProgress)];
  const command = `sync-vendored${options.local === true ? ' --local' : ''}${options.check ? ' --check' : ''}`;

  return syncReport(command, options.check, results);
}

/** One report for the copies that a writing or comparing sync went through. */
function syncReport(command: string, check: boolean, results: readonly SyncVendoredResult[]): CommandReport {
  const written = results.flatMap((result) => result.written);
  const inspected = results.reduce((total, result) => total + result.inspected, 0);

  return {
    command,
    checkedPackageKeys: results.flatMap((result) => [...result.destinations]),
    checkedItemLabel: 'destination(s)',
    verboseSuccesses: [
      ...written.map((path) => (path.startsWith('removed ') ? path : `wrote ${path}`)),
      `${String(inspected)} vendored file(s) ${check ? 'compared' : 'in sync'}`,
    ],
    notes: results.flatMap((result) => [...result.notes]),
    violations: results.flatMap((result) => [...result.violations]),
  };
}
