import type { NpmManifest } from '../manifest.ts';
import { pathStatus } from '../base/path-status.ts';
import { toolRoot } from '../base/paths.ts';

/** What `path-status` is asked for. */
export type PathStatusCommandInput = {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
  readonly path: string;
};

/**
 * Prints where a path sits in the topology, one `field: value` per line, and returns the exit code: 0 when the
 * path is editable or outside the manifest, 1 when it is frozen or vendored. A `contains` line names a frozen or
 * vendored path below it, which does not change the exit code. A path outside the workspace root
 * throws, which the CLI turns into exit 2.
 */
export function pathStatusCommand(input: PathStatusCommandInput): number {
  const result = pathStatus({ ...input, toolRoot });
  const lines: [string, string | undefined][] = [
    ['path', result.path],
    ['package', result.package],
    ['kind', result.kind],
    ['installation root', result.installationRoot],
    ['dev owner', result.devOwner],
    ['status', result.status],
    ...result.reasons.map((reason): [string, string] => ['reason', reason]),
    ...result.contains.map((zone): [string, string] => ['contains', zone]),
  ];
  for (const [field, value] of lines) if (value !== undefined) console.log(`${field}: ${value}`);
  return result.status === 'frozen' || result.status === 'vendored' ? 1 : 0;
}
