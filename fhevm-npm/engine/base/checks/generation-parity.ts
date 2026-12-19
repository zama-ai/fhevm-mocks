// Verifies that <vN-1> equals its pin (R-04, NR-27).
//
// A generation is authored on its own release branch, and it keeps living in the workspace after the next one
// arrives, as <vN-1>, the stack <vN>'s upgrade suite upgrades FROM. That copy is not a fork. Its origin in
// `npm-manifest.json#generations.<family>.previous.origin` (DISTD-14) pins the commit it was copied from, the branch
// that owns it, and the files allowed to differ: the copy equals the pin, except the files `differs` lists. An edit
// outside a rotation lands in a `differs` file, so a file that differs and is not listed is a finding, and so is a
// listed file that no longer differs: a stale entry would let a later edit pass unseen.
//
// The pin is checked too: `pin.tag`, when given, resolves to `pin.commit`, and `pin.commit` is reachable from
// `branch` (local, else `origin/`). A ref the manifest names is a ref it expects to exist, so a commit, a tag or a
// branch missing from the clone fails rather than skips. An origin of null compares nothing, and says so.

import type { NpmManifest } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { repositoryPath } from '../repository.ts';

export const RULE = 'NR-27';

/** Runs git and returns stdout; throws when git exits non-zero, which is how a missing ref reports. */
export type GitRunner = (args: readonly string[], cwd: string) => string;

export type GenerationParityInspection = {
  /** Generations actually compared with their pin. */
  readonly checkedKeys: readonly string[];
  readonly successes: readonly string[];
  /** Generations with no pin, said out loud so a generation compared with nothing never reads as one that passed. */
  readonly notes: readonly string[];
  readonly violations: readonly Violation[];
};

function runGit(args: readonly string[], cwd: string): string {
  return execFileSync('git', [...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

/** True when git exits 0. */
function succeeds(git: GitRunner, args: readonly string[], cwd: string): boolean {
  try {
    git(args, cwd);
    return true;
  } catch {
    return false;
  }
}

/** The local branch if it exists, else the remote-tracking copy, else undefined. */
function resolveBranch(git: GitRunner, repoRoot: string, branch: string): string | undefined {
  return [branch, `origin/${branch}`].find((ref) =>
    succeeds(git, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], repoRoot),
  );
}

const lines = (output: string): readonly string[] => output.split('\n').filter((line) => line !== '');

export function inspectGenerationParity(
  workspaceRoot: string,
  manifest: NpmManifest,
  git: GitRunner = runGit,
): GenerationParityInspection {
  const checkedKeys: string[] = [];
  const successes: string[] = [];
  const notes: string[] = [];
  const violations: Violation[] = [];
  const manifestFinding = (message: string) =>
    violations.push({ rule: RULE, packageKey: './npm-manifest.json', message });

  const families = Object.entries(manifest.generations ?? {});
  if (!families.some(([, pair]) => pair.previous !== undefined)) return { checkedKeys, successes, notes, violations };
  const repoRoot = git(['rev-parse', '--show-toplevel'], workspaceRoot).trim();

  for (const [family, pair] of families) {
    // A family with a single generation has nothing older to hold still.
    if (pair.previous === undefined) continue;
    const { path: key, origin } = pair.previous;

    if (origin === null) {
      notes.push(`${key}: origin is null, so nothing is compared: the copy has no pin`);
      continue;
    }

    const { commit, tag } = origin.pin;
    if (!succeeds(git, ['cat-file', '-e', `${commit}^{commit}`], repoRoot)) {
      manifestFinding(
        `pin.commit ${commit} is not in this clone; fetch ${origin.branch} from ${origin.repository} ` +
          `(a shallow clone holds no older commit)`,
      );
      continue;
    }

    if (tag !== undefined) {
      let tagged: string | undefined;
      try {
        tagged = git(['rev-parse', '--verify', '--quiet', `refs/tags/${tag}^{commit}`], repoRoot).trim();
      } catch {
        manifestFinding(`pin.tag ${tag} does not resolve in this clone; fetch the tags, or correct pin.tag`);
      }
      if (tagged !== undefined && tagged !== commit) {
        manifestFinding(`pin.tag ${tag} resolves to ${tagged}, not pin.commit ${commit}`);
      }
    }

    const branch = resolveBranch(git, repoRoot, origin.branch);
    if (branch === undefined) {
      manifestFinding(
        `branch ${origin.branch} resolves neither as ${origin.branch} nor as origin/${origin.branch}; ` +
          `fetch it, or correct origin.branch`,
      );
    } else if (!succeeds(git, ['merge-base', '--is-ancestor', commit, branch], repoRoot)) {
      manifestFinding(`pin.commit ${commit} is not reachable from ${origin.branch}`);
    }

    checkedKeys.push(key);
    const pathspec = repositoryPath({ repositoryRoot: repoRoot, path: resolve(workspaceRoot, key) });
    const tracked = lines(git(['ls-tree', '-r', '--name-only', 'HEAD', '--', pathspec], repoRoot));
    const listed = new Set(origin.differs);
    const differing = new Set<string>();
    const against = `the pin ${commit.slice(0, 12)} of ${origin.branch}`;

    // `--no-renames`, so a move is a deletion plus an addition, each a path of its own for `differs`.
    for (const line of lines(
      git(['diff', '--name-status', '--no-renames', commit, 'HEAD', '--', pathspec], repoRoot),
    )) {
      const tab = line.indexOf('\t');
      const status = line.slice(0, tab);
      const path = line.slice(tab + 1);
      const relative = path.slice(pathspec.length + 1);
      differing.add(relative);
      if (listed.has(relative)) continue;

      const what = status.startsWith('A')
        ? `is not in ${against}`
        : status.startsWith('D')
          ? `is in ${against}, and deleted here`
          : `differs from ${against}`;
      violations.push({
        rule: RULE,
        packageKey: `./${path}`,
        message:
          `${what}, and is not listed in differs: change it on ${origin.branch} and bring the generation across, ` +
          `or list it in generations.${family}.previous.origin.differs`,
      });
    }

    for (const entry of origin.differs) {
      if (!differing.has(entry)) {
        manifestFinding(
          `generations.${family}.previous.origin.differs lists '${entry}', which equals the pin: remove it`,
        );
      }
    }

    successes.push(
      `${key}: ${String(tracked.length)} tracked file(s) compared with pin ${commit.slice(0, 12)} of ` +
        `${branch ?? origin.branch}, ${String(listed.size)} listed in differs`,
    );
  }

  return { checkedKeys, successes, notes, violations };
}
