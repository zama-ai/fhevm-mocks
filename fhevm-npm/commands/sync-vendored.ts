import type { CommandReport } from '../base/diagnostics.ts';
import type { NpmManifest } from '../manifest.ts';
import { syncPinnedVendored, syncVendored } from '../base/sync-vendored.ts';

/**
 * Writes both kinds of vendored content, or compares them with `--check`.
 *
 * Two kinds, one command and one manifest: npm-manifest.json declares both the shared TypeScript copied out of
 * common-vendored/src and the pinned Solidity taken from another repository at a commit. They were separate before —
 * the TypeScript had a writer and the Solidity had only a checker — which is what made a tag bump a manual edit that
 * `check-vendored-origin` graded afterwards.
 */
export function syncVendoredCommand(options: {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
  readonly check: boolean;
  readonly digest?: boolean;
  readonly ci?: boolean;
  readonly verbose: boolean;
}): CommandReport {
  // Progress only in verbose mode: this walks 40 files across five destinations and two of them cost
  // most of the second, so a quiet run should say nothing until its report.
  const onProgress = options.verbose
    ? (message: string): void => {
        console.log(message);
      }
    : undefined;
  const withProgress = {
    ...options,
    onProgress,
  };

  if (options.verbose) {
    console.log(
      options.digest === true
        ? '🔑 sync-vendored: computing each pinned digest from upstream'
        : options.check
          ? '🔎 sync-vendored: comparing every destination'
          : '📄 sync-vendored: writing every destination',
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
  const pinned = syncPinnedVendored(withProgress);
  const written = [...local.written, ...pinned.written];
  const inspected = local.inspected + pinned.inspected;

  return {
    command: options.check ? 'sync-vendored --check' : 'sync-vendored',
    checkedPackageKeys: [...local.destinations, ...pinned.destinations],
    checkedItemLabel: 'destination(s)',
    verboseSuccesses: [
      ...written.map((path: string) => (path.startsWith('removed ') ? path : `wrote ${path}`)),
      `${String(inspected)} vendored file(s) ${options.check ? 'compared' : 'in sync'}`,
    ],
    notes: [...local.notes, ...pinned.notes],
    violations: [...local.violations, ...pinned.violations],
  };
}
