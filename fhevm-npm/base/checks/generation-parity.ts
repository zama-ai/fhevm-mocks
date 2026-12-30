// Verifies that <vN-1> has not drifted from the release branch that owns it.
//
// A generation is authored on its own release branch, and it keeps living in the workspace after the
// next one arrives — as <vN-1>, the stack <vN>'s upgrade suite upgrades FROM. That copy is not a fork:
// it must stay the same bytes the branch it came from holds, or the upgrade is rehearsed against a
// stack no one ships.
//
// The rule is DELIBERATELY one-directional. Files may exist on the release branch and not here — a
// rotation deletes the older generation's own upgrade lane (see its ROTATION.md), and those deletions
// are the point, not drift. What may never happen is the other direction: a file here that differs
// from the branch, or that the branch does not have at all. Both mean the retired generation was
// edited in place instead of on the branch that owns it.
//
// Nothing here names a version. The generation directories come from `npm-manifest.json#generations`,
// and the branch is derived from the generation's own number, so a rotation needs no edit.
//
// A generation whose release branch does not resolve is SKIPPED rather than failed, and the skip is
// reported. Not every generation has one: the practice began partway through, so `v12` never got a
// `release/0.12.x`. Failing there would make this file impossible to keep identical
// across branches — the one thing fhevm-npm must be — for a branch that is not coming back.
//
// THE ESCAPE HATCH: `FHEVM_PARITY_REF_<GENERATION>` names a different ref to compare against.
//
//   `FHEVM_PARITY_REF_V13=devex/alexb/v13/forge-fhevm-std-v2 ./fhevm-npm-cli check generation-parity`
//
// It exists for one situation, and it is a common one: <vN-1> is brought across while the work it
// comes from is still on a topic branch, unmerged into the release branch that owns it. Until that
// merge lands the derived ref is genuinely the wrong baseline, and the check has nothing useful to
// say — the alternative is to disable it, which is worse, because then nothing is compared at all.
//
// Two rules keep it from becoming a way to silence the check. It is REPORTED on every run that uses
// it, as a note rather than a verbose success, because a green run that did not compare against the
// release branch has not proved what this check exists to prove. And an override that does not
// resolve FAILS rather than skips: the skip above is for a branch that was never created, whereas a
// ref someone typed is a ref they expect to exist.

import type { NpmManifest } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';
import { execFileSync } from 'node:child_process';
import { relative, resolve, sep } from 'node:path';
import {
  generationNameFromEnvSuffix,
  generationVersionLabel,
  isNeverReleased,
  parseGenerationName,
  releaseBranchOf,
} from '../generation-names.ts';
import { generationFamilies } from './generations.ts';

export const RULE = 'NR-27';

/** Runs git and returns stdout; throws when git exits non-zero, which is how a missing ref reports. */
export type GitRunner = (args: readonly string[], cwd: string) => string;

export type GenerationParityInspection = {
  /** Generations actually compared. A skipped one is not among them: nothing about it was verified. */
  readonly checkedKeys: readonly string[];
  readonly successes: readonly string[];
  /** Generations whose release branch does not resolve, said out loud so a skip is never silent. */
  readonly skipped: readonly string[];
  /** Generations compared against an overridden ref, said out loud for the same reason. */
  readonly overridden: readonly string[];
  readonly violations: readonly Violation[];
};

/**
 * `FHEVM_PARITY_REF_V13=<ref>` overrides the ref generation `v13` is compared against; `FHEVM_PARITY_REF_V1_0`
 * the one `v1.0` is (a variable name cannot hold a dot).
 */
export const PARITY_REF_VARIABLE_PREFIX = 'FHEVM_PARITY_REF_';

/**
 * The overrides an environment declares, keyed by generation name (`v13`, `v1.0`), spelled back from the variable
 * suffix to match the directory names `npm-manifest.json#generations` holds. An empty value is treated as unset, so
 * `FHEVM_PARITY_REF_V13= ...` in a shell prefix does not silently mean "compare with nothing".
 */
export function parityRefOverrides(env: Readonly<Record<string, string | undefined>>): Record<string, string> {
  const overrides: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (!key.startsWith(PARITY_REF_VARIABLE_PREFIX) || value === undefined || value.trim() === '') continue;
    overrides[generationNameFromEnvSuffix(key.slice(PARITY_REF_VARIABLE_PREFIX.length))] = value.trim();
  }
  return overrides;
}

function _runGit(args: readonly string[], cwd: string): string {
  return execFileSync('git', [...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

/**
 * `v13` -> `release/0.13.x`, `v1.0` -> `release/1.0.x` (generation-names.ts). The generation name IS the release
 * line, which is what lets this check follow a rotation without an edit: whichever generation becomes <vN-1>
 * answers its own branch.
 */
export { releaseBranchOf };

/**
 * The local branch if it exists, else the remote-tracking copy, else undefined.
 */
function _resolveRef(git: GitRunner, repoRoot: string, branch: string): string | undefined {
  for (const ref of [branch, `origin/${branch}`]) {
    try {
      git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], repoRoot);
      return ref;
    } catch {
      // Not this one; try the remote-tracking copy, then give up.
    }
  }
  return undefined;
}

const _lines = (output: string): readonly string[] => output.split('\n').filter((line: string) => line !== '');

export type InspectGenerationParityParameters = {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
  readonly git?: GitRunner;
  readonly refOverrides?: Readonly<Record<string, string>>;
};

export function inspectGenerationParity(params: InspectGenerationParityParameters): GenerationParityInspection {
  const { workspaceRoot, manifest, git = _runGit, refOverrides = {} } = params;

  const repoRoot = git(['rev-parse', '--show-toplevel'], workspaceRoot).trim();

  const checkedKeys: string[] = [];
  const successes: string[] = [];
  const skipped: string[] = [];
  const overridden: string[] = [];
  const violations: Violation[] = [];

  for (const family of generationFamilies(manifest)) {
    // A family with a single generation has nothing older to hold still.
    if (family.previous === undefined) continue;

    const key = family.previous;
    const name = key.slice(key.lastIndexOf('/') + 1);

    const override = refOverrides[name];
    const releaseBranch = releaseBranchOf(name);
    // An explicit override answers the "which ref" question outright, so the naming rule below — which
    // exists only to DERIVE that ref — has nothing left to enforce.
    const branch = override ?? releaseBranch;
    if (branch === undefined) {
      const version = parseGenerationName(name);
      violations.push({
        rule: RULE,
        packageKey: './npm-manifest.json',
        message:
          version !== undefined && isNeverReleased(version)
            ? `generation directory '${name}' is ${generationVersionLabel(version)}, a line that is never ` +
              `released, so it owns no release branch to compare with; rename it to the version it ships as`
            : `generation directory '${name}' is not named 'v<minor>' (below 1.0) or 'v<major>.<minor>', so the ` +
              `release branch that owns it cannot be derived; rename it or drop it from npm-manifest.json#generations`,
      });
      continue;
    }

    const ref = _resolveRef(git, repoRoot, branch);
    if (ref === undefined) {
      // A ref someone typed is a ref they expect to exist; only the DERIVED one may quietly not.
      if (override !== undefined) {
        violations.push({
          rule: RULE,
          packageKey: './npm-manifest.json',
          message:
            `${PARITY_REF_VARIABLE_PREFIX}${name.toUpperCase()} names '${override}', but neither it nor ` +
            `'origin/${override}' resolves; fetch it, or unset the variable to compare with ` +
            `'${releaseBranch ?? 'the release branch'}'`,
        });
        continue;
      }
      skipped.push(
        `${key}: skipped — neither '${branch}' nor 'origin/${branch}' resolves, so nothing about this ` +
          `generation was verified; 'git fetch origin ${branch}' if the branch exists`,
      );
      continue;
    }
    if (override !== undefined) {
      overridden.push(
        `${key}: compared with '${ref}' because ${PARITY_REF_VARIABLE_PREFIX}${name.toUpperCase()} is set — this run ` +
          `does NOT prove parity with '${releaseBranch ?? 'the release branch'}', which is what this check ` +
          `is for; unset it once that branch carries the work`,
      );
    }
    checkedKeys.push(key);

    const pathspec = relative(repoRoot, resolve(workspaceRoot, key)).split(sep).join('/');
    const tracked = _lines(git(['ls-tree', '-r', '--name-only', 'HEAD', '--', pathspec], repoRoot));
    // The generation's own package.json is the one file a rotation is REQUIRED to edit in place, so
    // byte-identity cannot apply to it: NR-26 says <vN-1> must not declare `test:upgrade`, and
    // NR-22 says it must not depend on the generation it upgraded from. Both lines are still present
    // on the release branch, where that generation was <vN>. Exempting it leaves nothing unguarded —
    // those two checks own its content, and every nested package.json below it stays in scope.
    const exempt = `${pathspec}/package.json`;

    // One diff rather than a blob read per file. `--no-renames` so a move reports as a deletion plus an
    // addition: the deletion is the exempt direction, the addition is a path the branch never had.
    for (const line of _lines(git(['diff', '--name-status', '--no-renames', ref, 'HEAD', '--', pathspec], repoRoot))) {
      const tab = line.indexOf('\t');
      const status = line.slice(0, tab);
      const path = line.slice(tab + 1);

      // Present on the release branch, absent here: the exempt direction. A rotation deletes <vN-1>'s
      // own upgrade lane, and that is what this looks like.
      if (status.startsWith('D')) continue;
      if (path === exempt) continue;

      violations.push({
        rule: RULE,
        packageKey: `./${path}`,
        message: status.startsWith('A')
          ? `present in ${name} here but absent from ${ref}; V(N-1) may only LOSE files relative to the ` +
            `branch that owns it, never gain them — add it on ${branch} instead`
          : `differs from ${ref}; V(N-1) is a copy of the branch that owns it, not a fork — ` +
            `make the change on ${branch} and bring the whole generation across`,
      });
    }

    successes.push(`${key}: ${String(tracked.length)} tracked file(s) compared with ${ref}`);
  }

  return {
    checkedKeys,
    successes,
    skipped,
    overridden,
    violations,
  };
}
