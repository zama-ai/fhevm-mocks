import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import type { NpmManifest } from '../manifest.ts';
import type { Verbosity } from '../base/verbosity.ts';
import {
  CONTAINED_KINDS,
  type Contained,
  type ContainedKind,
  type PathReason,
  type PathStatusFiles,
  pathStatus,
} from '../base/path-status.ts';
import { readHead } from '../base/checks/generated.ts';
import { toolRoot } from '../base/paths.ts';
import { gitVisibleFiles } from '../base/repository.ts';

/** What `path-status` is asked for. */
export type PathStatusCommandInput = {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
  readonly path: string;
  /**
   * 0: no `path` line, and one `contains` line that counts what lies below, per kind. 1 or more (`-v`): the
   * `path` line from the workspace root, and one `contains` line per item.
   */
  readonly verbosity: Verbosity;
  /** The kinds of `contains` items to list, one line each, in place of the counts. */
  readonly show?: readonly ContainedKind[] | undefined;
  /** Print one `PathStatusReply` as JSON instead of the lines; the verbosity changes nothing then. */
  readonly json?: boolean | undefined;
};

/**
 * What `path-status --json` prints: the facts of the lines, every one of them. `installIn` is `none` for a package
 * that nothing installs on its own, as on its line; `contains` lists every item, or the kinds of `--show` only.
 */
export type PathStatusReply = {
  readonly path: string;
  readonly exists: boolean;
  readonly package?: string | undefined;
  readonly kind?: string | undefined;
  readonly installIn?: string | undefined;
  readonly devOwner?: string | undefined;
  readonly sensitive?: string | undefined;
  readonly status: string;
  /** Each reason with its kind and facts, without the sentence of its line. */
  readonly reasons: readonly Omit<PathReason, 'text'>[];
  readonly source?: string | undefined;
  readonly copiedTo: readonly string[];
  readonly contains: readonly Contained[];
};

/**
 * Prints where a path sits in the topology, one `field: value` per line, or with `json` one `PathStatusReply`,
 * and returns the exit code: 0 when the
 * path is editable or outside the manifest (no known reason not to edit it, which proves nothing), 1 when it is
 * ignored, frozen, vendored, generated or do-not-edit. `exists: no` marks a path that does not exist yet. A
 * `contains` line names what is not editable below a folder, which does not change the exit code. A path outside
 * the workspace root throws, which the CLI turns into exit 2.
 */
export function pathStatusCommand(input: PathStatusCommandInput): number {
  const result = pathStatus({
    workspaceRoot: input.workspaceRoot,
    manifest: input.manifest,
    path: input.path,
    toolRoot,
    files: diskFiles(input.workspaceRoot),
  });
  const exitCode = result.status === 'editable' || result.status === 'outside-manifest' ? 0 : 1;

  if (input.json === true) {
    const reply: PathStatusReply = {
      path: result.path,
      exists: result.exists,
      package: result.package,
      kind: result.kind,
      installIn: result.package === undefined ? undefined : (result.installIn ?? 'none'),
      devOwner: result.devOwner,
      sensitive: result.sensitive,
      status: result.status,
      reasons: result.reasons.map(({ text: _text, ...facts }) => facts),
      source: result.source,
      copiedTo: result.copiedTo,
      contains: result.contains.filter(({ kind }) => input.show?.includes(kind) ?? true),
    };
    console.log(JSON.stringify(reply, undefined, 2));

    return exitCode;
  }

  const contains =
    input.show !== undefined
      ? result.contains.filter(({ kind }) => input.show?.includes(kind)).map(({ text }) => text)
      : input.verbosity > 0
        ? result.contains.map(({ text }) => text)
        : summary(result.contains);
  const lines: [string, string | undefined][] = [
    ['path', input.verbosity > 0 ? result.path : undefined],
    ['exists', result.exists ? undefined : 'no'],
    ['package', result.package],
    ['kind', result.kind],
    ['install in', installInLine(result.package, result.installIn, input.verbosity)],
    ['dev owner', result.devOwner],
    ['sensitive', result.sensitive],
    ['status', result.status],
    ...result.reasons.map((reason): [string, string] => ['reason', reason.text]),
    ['source', result.source],
    ...result.copiedTo.map((copy): [string, string] => ['copied to', copy]),
    ...contains.map((line): [string, string] => ['contains', line]),
  ];
  for (const [field, value] of lines) if (value !== undefined) console.log(`${field}: ${value}`);
  return exitCode;
}

/** The files of the workspace, by key. A folder lists what git sees below it, read once. */
function diskFiles(workspaceRoot: string): PathStatusFiles {
  const absolute = (key: string): string => resolve(workspaceRoot, key);
  let visible: readonly string[] | undefined;
  return {
    exists: (key) => existsSync(absolute(key)),
    head: (key) => readHead(absolute(key)),
    filesBelow: (key) => {
      visible ??= gitVisibleFiles(workspaceRoot).map((file) => `./${file}`);
      return visible.filter((file) => key === '.' || file.startsWith(`${key}/`));
    },
    ignored: (key) =>
      key !== '.' && spawnSync('git', ['-C', workspaceRoot, 'check-ignore', '-q', '--', key.slice(2)]).status === 0,
  };
}

/** One line that counts, per kind, what lies below a folder; none when nothing does. */
function summary(contains: readonly Contained[]): readonly string[] {
  if (contains.length === 0) return [];
  const counts = CONTAINED_KINDS.map((kind) => ({
    kind,
    count: contains.filter((item) => item.kind === kind).reduce((total, item) => total + item.count, 0),
  })).filter(({ count }) => count > 0);
  const label = ({ kind, count }: { kind: Contained['kind']; count: number }): string =>
    kind === 'published'
      ? `${count} published package${count === 1 ? '' : 's'}`
      : kind === 'do-not-edit'
        ? `${count} do-not-edit file${count === 1 ? '' : 's'}`
        : `${count} ${kind} path${count === 1 ? '' : 's'}`;
  return [`${counts.map(label).join(', ')} below; --show <kinds> or -v lists them`];
}

/**
 * The `install in` value: none by default for the workspace root `.`, where most packages install; `none` for a
 * package that nothing installs on its own; nothing for a path that no entry holds. `-v` prints `.` as well.
 */
function installInLine(
  packageKey: string | undefined,
  installIn: string | undefined,
  verbosity: Verbosity,
): string | undefined {
  if (packageKey === undefined) return undefined;
  if (installIn === undefined) return 'none';
  return installIn === '.' && verbosity === 0 ? undefined : installIn;
}
