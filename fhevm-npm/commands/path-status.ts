import { closeSync, existsSync, openSync, readSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

import type { NpmManifest } from '../manifest.ts';
import { type PathStatusFiles, pathStatus } from '../base/path-status.ts';
import { toolRoot } from '../base/paths.ts';
import { gitVisibleFiles } from '../base/repository.ts';

/** Enough bytes for the first lines of any file, read without loading the whole file. */
const HEAD_BYTES = 4096;

/** What `path-status` is asked for. */
export type PathStatusCommandInput = {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
  readonly path: string;
};

/**
 * Prints where a path sits in the topology, one `field: value` per line, and returns the exit code: 0 when the
 * path is editable or outside the manifest, 1 when it is frozen, vendored or do-not-edit. `exists: no` marks a path
 * that does not exist yet. A `contains` line names a frozen or
 * vendored path below it, which does not change the exit code. A path outside the workspace root
 * throws, which the CLI turns into exit 2.
 */
export function pathStatusCommand(input: PathStatusCommandInput): number {
  const result = pathStatus({ ...input, toolRoot, files: diskFiles(input.workspaceRoot) });
  const lines: [string, string | undefined][] = [
    ['path', result.path],
    ['exists', result.exists ? undefined : 'no'],
    ['package', result.package],
    ['kind', result.kind],
    ['installation root', result.installationRoot],
    ['dev owner', result.devOwner],
    ['status', result.status],
    ...result.reasons.map((reason): [string, string] => ['reason', reason]),
    ...result.contains.map((zone): [string, string] => ['contains', zone]),
  ];
  for (const [field, value] of lines) if (value !== undefined) console.log(`${field}: ${value}`);
  return result.status === 'editable' || result.status === 'outside-manifest' ? 0 : 1;
}

/** The files of the workspace, by key. A folder lists what git sees below it, read once. */
function diskFiles(workspaceRoot: string): PathStatusFiles {
  const absolute = (key: string): string => resolve(workspaceRoot, key);
  let visible: readonly string[] | undefined;
  return {
    exists: (key) => existsSync(absolute(key)),
    head: (key) => {
      const path = absolute(key);
      if (!existsSync(path) || !statSync(path).isFile()) return undefined;
      const descriptor = openSync(path, 'r');
      try {
        const buffer = Buffer.alloc(HEAD_BYTES);
        return buffer.toString('utf8', 0, readSync(descriptor, buffer, 0, HEAD_BYTES, 0));
      } finally {
        closeSync(descriptor);
      }
    },
    filesBelow: (key) => {
      visible ??= gitVisibleFiles(workspaceRoot).map((file) => `./${file}`);
      return visible.filter((file) => key === '.' || file.startsWith(`${key}/`));
    },
  };
}
