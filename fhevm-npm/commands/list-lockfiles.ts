import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { NpmManifest } from '../manifest.ts';
import { downloadedNodes, lockfilePackages, lockfileRows } from '../base/checks/lockfile-files.ts';

/** What `list-lockfiles` is asked for. */
export type ListLockfilesInput = {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
  /** A lockfile, relative to the root: list its LOCKD-03 downloaded nodes instead of the lockfiles. */
  readonly downloaded?: string | undefined;
};

/**
 * Prints each LOCKD-01 committed lockfile, one line each: path, holder, the holder's kind (`no entry` when no manifest
 * entry has that key), and `consumer` for a LOCKD-02 consumer lockfile. With `downloaded`, prints instead each LOCKD-03
 * downloaded node of that lockfile: node key, package@version, resolved. Exit 2 when it cannot answer.
 */
export function listLockfiles(input: ListLockfilesInput): number {
  if (input.downloaded !== undefined) {
    let text: string;
    try {
      text = readFileSync(join(input.workspaceRoot, input.downloaded), 'utf8');
    } catch (error) {
      console.error(
        `not decided: ${input.downloaded} cannot be read: ${error instanceof Error ? error.message : String(error)}`,
      );
      return 2;
    }
    const packages = lockfilePackages(text);
    if (packages === undefined) {
      console.error(`not decided: ${input.downloaded} is no JSON with a "packages" object (LOCKR-02.3)`);
      return 2;
    }
    for (const node of downloadedNodes(packages)) {
      console.log(`${node.key}  ${node.name}@${node.version ?? '(no version)'}  ${node.resolved}`);
    }
    return 0;
  }
  const rows = lockfileRows(input.workspaceRoot, input.manifest);
  if (rows === undefined) {
    console.error('not decided: git cannot list the committed lockfiles');
    return 2;
  }
  const width = Math.max(...rows.map((row) => row.path.length), 0);
  const holderWidth = Math.max(...rows.map((row) => row.holder.length), 0);
  for (const row of rows) {
    const kind = row.kind ?? 'no entry';
    console.log(
      `${row.path.padEnd(width)}  ${row.holder.padEnd(holderWidth)}  ${kind}${row.consumer ? '  consumer' : ''}`,
    );
  }
  return 0;
}
