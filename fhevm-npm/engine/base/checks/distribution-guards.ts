// `check distribution guards` (DISTR-06): every job of .github/workflows/ that writes to npmjs.com or pushes to
// soldeer.xyz is preceded by the publish guard (DISTD-15), `distribution can-publish <payload> --to npm|soldeer
// --ref …`, in a job of its own that it needs and that holds no credential; for npm, on the payload its job chain
// packs, in a job every packing job needs; and no workflow that publishes writes the release branch as a literal. A job that calls a reusable workflow is covered by the guard of the
// called workflow, which this check judges on its own.

import type { NpmManifest } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { releaseBranch } from '../distribution-guard.ts';
import { normalizeManifestKey } from '../manifest-key.ts';
import { type YamlValue, parseWorkflowYaml } from '../workflow-yaml.ts';

export const WORKFLOWS_DIR = join('.github', 'workflows');

export type GuardsInspection = {
  readonly violations: readonly Violation[];
  /** Why a part of DISTR-06 is not decided: a workflow the reader cannot read, a chain with nothing to compare. */
  readonly undecided: readonly string[];
  /** One line per publish job that holds, for the output. */
  readonly guarded: readonly string[];
};

type Step = {
  readonly job: string;
  readonly index: number;
  readonly name: string;
  readonly run: string;
  readonly uses: string;
  readonly env: Readonly<Record<string, string>>;
  readonly ifCondition: string | undefined;
  readonly continueOnError: string | undefined;
};

type Job = {
  readonly name: string;
  readonly needs: readonly string[];
  readonly steps: readonly Step[];
  /** The job's `outputs`, by name, as written. */
  readonly outputs: Readonly<Record<string, string>>;
  /** Why the job holds a credential: an `id-token: write` permission, a `secrets.` it reads. Empty when none. */
  readonly credentials: readonly string[];
};

const RULE = 'DISTR-06';

/** A step that writes to npmjs.com: `npm publish` in its script, or an npm-publish action. */
function publishes(step: Step): boolean {
  return /(^|[\s;&|(])npm\s+publish\b/m.test(step.run) || /npm-publish/i.test(step.uses);
}

/** A step that pushes to soldeer.xyz: `forge soldeer push` on a line without `--dry-run`. */
function pushesToSoldeer(step: Step): boolean {
  return step.run
    .split('\n')
    .some((line) => /(^|[\s;&|(])forge\s+soldeer\s+push\b/.test(line) && !/--dry-run\b/.test(line));
}

/** A registry DISTR-06 guards: what writes to it, what the guard names, and whether a pack precedes the write. */
type GuardedDestination = {
  readonly to: 'npm' | 'soldeer';
  readonly verb: string;
  readonly writes: (step: Step) => boolean;
  /** npm only: the guard checks the payload `publish pack` packs, in a job every packing job needs. */
  readonly packed: boolean;
};

const GUARDED: readonly GuardedDestination[] = [
  { to: 'npm', verb: 'writes to npmjs.com', writes: publishes, packed: true },
  { to: 'soldeer', verb: 'pushes to soldeer.xyz', writes: pushesToSoldeer, packed: false },
];

/** The guard on a destination: `distribution can-publish … --to <to>`. */
function isGuard(step: Step, to: GuardedDestination['to']): boolean {
  return /\bdistribution\s+can-publish\b/.test(step.run) && new RegExp(`--to(?:\\s+|=)${to}\\b`).test(step.run);
}

/** A step that packs a payload: `publish pack`. */
function packs(step: Step): boolean {
  return /\bpublish\s+pack\b/.test(step.run);
}

/** The script of a step without its comment lines, so that a comment never counts as a command. */
function script(run: string): string {
  return run
    .split('\n')
    .filter((line) => !/^\s*#/.test(line))
    .join('\n');
}

/**
 * The expression a step passes as the first argument of `command`: a `${{ … }}` written there, or the env value of
 * the variable written there. Undefined when it is neither.
 */
function payloadExpression(step: Step, command: RegExp, jobs: ReadonlyMap<string, Job>): string | undefined {
  const match = new RegExp(`${command.source}\\s+("?)([^\\s"]+)\\1`).exec(step.run);
  const argument = match?.[2];
  if (argument === undefined) return undefined;
  const variable = /^\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?$/.exec(argument)?.[1];
  const expression = variable === undefined ? argument : step.env[variable];
  return expression === undefined ? undefined : resolveExpression(expression, step.job, jobs, 0);
}

/**
 * An expression in a form comparable across the jobs of a workflow: `${{ needs.J.outputs.O }}` is replaced by job J's
 * output O, and an expression that reads `steps.` is qualified by the job it is read in.
 */
function resolveExpression(expression: string, job: string, jobs: ReadonlyMap<string, Job>, depth: number): string {
  const normalized = expression.replace(/\s+/g, ' ').trim();
  const needed = /^\$\{\{ ?needs\.([\w-]+)\.outputs\.([\w-]+) ?\}\}$/.exec(normalized);
  const output = needed === null ? undefined : jobs.get(needed[1] ?? '')?.outputs[needed[2] ?? ''];
  if (needed !== null && output !== undefined && depth < jobs.size) {
    return resolveExpression(output, needed[1] ?? '', jobs, depth + 1);
  }
  return /\bsteps\./.test(normalized) ? `job ${job}: ${normalized}` : normalized;
}

/** The jobs a job needs, directly or not. */
function chain(job: Job, jobs: ReadonlyMap<string, Job>): readonly Job[] {
  const seen = new Map<string, Job>();
  const visit = (name: string): void => {
    const found = jobs.get(name);
    if (found === undefined || seen.has(name)) return;
    seen.set(name, found);
    for (const need of found.needs) visit(need);
  };
  for (const need of job.needs) visit(need);
  return [...seen.values()];
}

function asRecord(value: YamlValue | undefined): Readonly<Record<string, YamlValue>> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, YamlValue>)
    : {};
}

function asString(value: YamlValue | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/** Why a job holds a credential: its permissions (or the workflow's, when it declares none) and what it reads. */
function credentialsOf(job: Readonly<Record<string, YamlValue>>, workflowPermissions: YamlValue | undefined): string[] {
  const reasons: string[] = [];
  const permissions = 'permissions' in job ? job['permissions'] : workflowPermissions;
  if (permissions === 'write-all' || asRecord(permissions)['id-token'] === 'write') reasons.push('id-token: write');
  if (/\bsecrets\./.test(JSON.stringify(job))) reasons.push('reads secrets.');
  return reasons;
}

function readJobs(workflow: YamlValue): ReadonlyMap<string, Job> {
  const jobs = new Map<string, Job>();
  const workflowPermissions = asRecord(workflow)['permissions'];
  for (const [name, value] of Object.entries(asRecord(asRecord(workflow)['jobs']))) {
    const job = asRecord(value);
    const needs = job['needs'];
    const steps = Array.isArray(job['steps']) ? (job['steps'] as readonly YamlValue[]) : [];
    jobs.set(name, {
      name,
      outputs: Object.fromEntries(Object.entries(asRecord(job['outputs'])).map(([key, v]) => [key, asString(v) ?? ''])),
      credentials: credentialsOf(job, workflowPermissions),
      needs:
        typeof needs === 'string' ? [needs] : Array.isArray(needs) ? needs.filter((n) => typeof n === 'string') : [],
      steps: steps.map((value, index): Step => {
        const step = asRecord(value);
        const env = Object.fromEntries(
          Object.entries(asRecord(step['env'])).map(([key, v]) => [key, asString(v) ?? '']),
        );
        return {
          job: name,
          index,
          name: asString(step['name']) ?? asString(step['id']) ?? `step ${String(index + 1)}`,
          run: script(asString(step['run']) ?? ''),
          uses: asString(step['uses']) ?? '',
          env,
          ifCondition: asString(step['if']),
          continueOnError: asString(step['continue-on-error']),
        };
      }),
    });
  }
  return jobs;
}

/** Normalizes literal manifest-key payload arguments while leaving workflow expressions (`${{ ... }}`, `$VAR`) as-is. */
function normalizePayloadExpression(expression: string | undefined): string | undefined {
  if (expression === undefined) return undefined;
  if (expression.includes('$')) return expression;
  return normalizeManifestKey(expression);
}

/** Judges every workflow under the workspace root against DISTR-06. */
export function inspectDistributionGuards(workspaceRoot: string, manifest: NpmManifest): GuardsInspection {
  const directory = join(workspaceRoot, WORKFLOWS_DIR);
  const violations: Violation[] = [];
  const undecided: string[] = [];
  const guarded: string[] = [];
  const add = (subRule: 'DISTR-06.1' | 'DISTR-06.2', file: string, message: string): void => {
    violations.push({ rule: RULE, subRule, packageKey: file, message: `${subRule}: ${message}` });
  };

  if (!existsSync(directory)) return { violations, undecided: [`${WORKFLOWS_DIR} does not exist`], guarded };
  const release = releaseBranch(manifest);

  for (const name of readdirSync(directory)
    .filter((file) => /\.ya?ml$/.test(file))
    .sort()) {
    const file = `${WORKFLOWS_DIR}/${name}`;
    const source = readFileSync(join(directory, name), 'utf8');
    let jobs: ReadonlyMap<string, Job>;
    try {
      jobs = readJobs(parseWorkflowYaml(source));
    } catch (error) {
      undecided.push(`${file} cannot be read: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }

    let publishesHere = false;
    for (const job of jobs.values()) {
      for (const destination of GUARDED) {
        const write = job.steps.find(destination.writes);
        if (write === undefined) continue;
        publishesHere = true;
        const where = `job ${job.name} ${destination.verb} (step "${write.name}")`;
        const needed = chain(job, jobs);
        const before = [...needed.flatMap((other) => other.steps), ...job.steps.slice(0, write.index)];
        const guard = before.find((step) => isGuard(step, destination.to));
        if (guard === undefined) {
          add(
            'DISTR-06.1',
            file,
            `${where} with no distribution can-publish --to ${destination.to} before it, in that job or a job it needs`,
          );
          continue;
        }
        const pack = destination.packed
          ? [...needed.flatMap((other) => other.steps), ...job.steps].find(packs)
          : undefined;
        const packed = pack === undefined ? undefined : payloadExpression(pack, /publish\s+pack/, jobs);
        const checked = payloadExpression(guard, /distribution\s+can-publish/, jobs);
        const findingsBefore = violations.length;
        if (!destination.packed) {
          // Soldeer: no publish pack; the guard's payload is not compared.
        } else if (packed === undefined) {
          undecided.push(
            `${file}: ${where}, but no publish pack in its job chain names the payload to compare the guard with`,
          );
        } else if (normalizePayloadExpression(checked) !== normalizePayloadExpression(packed)) {
          add(
            'DISTR-06.1',
            file,
            `${where}; its guard (step "${guard.name}") checks ${checked ?? 'no payload it can read'}, not ${packed}, the payload of publish pack`,
          );
        }
        if (
          guard.ifCondition !== undefined ||
          guard.continueOnError !== undefined ||
          /can-publish[^\n]*\|\|/.test(guard.run)
        ) {
          add(
            'DISTR-06.1',
            file,
            `${where}; a non-zero exit of its guard (step "${guard.name}") does not stop the job`,
          );
        }
        if (!/--ref(?:\s+|=)\S/.test(guard.run)) {
          add('DISTR-06.2', file, `${where}; its guard (step "${guard.name}") has no --ref, so it refuses no ref`);
        }
        // The guard's own job: third-party code installed for the build never runs next to it, nor it next to a credential.
        const guardJob = jobs.get(guard.job);
        if (guardJob !== undefined) {
          if (guardJob.steps.some((step) => packs(step) || publishes(step) || pushesToSoldeer(step))) {
            add(
              'DISTR-06.1',
              file,
              `${where}; its guard (step "${guard.name}") runs in job ${guardJob.name}, which also packs or writes to npmjs.com: the guard needs a job of its own`,
            );
          }
          if (guardJob.credentials.length > 0) {
            add(
              'DISTR-06.1',
              file,
              `${where}; its guard (step "${guard.name}") runs in job ${guardJob.name}, which holds a credential (${guardJob.credentials.join(', ')})`,
            );
          }
          for (const packer of [...needed, job].filter((other) => other.steps.some(packs))) {
            if (packer !== guardJob && !chain(packer, jobs).includes(guardJob)) {
              add(
                'DISTR-06.1',
                file,
                `${where}; job ${packer.name} packs without needing job ${guardJob.name}, the job of its guard (step "${guard.name}")`,
              );
            }
          }
        }
        if (violations.length === findingsBefore && (packed !== undefined || !destination.packed))
          guarded.push(`${file}: ${where}, guarded by "${guard.name}"`);
      }
    }

    // DISTR-06.2: the guard computes the release branch; a workflow that publishes never writes it by hand.
    if (publishesHere && 'branch' in release) {
      const literal = new RegExp(`(^|[^\\w./-])(refs/heads/)?${release.branch.replaceAll('.', '\\.')}($|[^\\w.-])`);
      source.split('\n').forEach((line, index) => {
        if (/^\s*#/.test(line) || !literal.test(line)) return;
        add(
          'DISTR-06.2',
          `${file}:${String(index + 1)}`,
          `writes the release branch ${release.branch} as a literal; the guard computes it`,
        );
      });
    }
  }
  return { violations, undecided, guarded };
}

/** The release workflow's verification on npm: `check distribution npm <payload> --release … --render …`. */
function verifiesOnNpm(step: Step): boolean {
  return (
    /\bcheck\s+distribution\s+npm\b/.test(step.run) &&
    /--release(?:\s+|=)\S/.test(step.run) &&
    /--render(?:\s+|=)\S/.test(step.run)
  );
}

/**
 * DISTR-09.3: every job of `.github/workflows/` that writes to npmjs.com is needed by a job with no credential that
 * runs `check distribution npm <payload> --release <version> --render <tarball>` on the payload its chain packs.
 */
export function inspectPublishVerification(workspaceRoot: string): {
  readonly violations: readonly Violation[];
  readonly undecided: readonly string[];
} {
  const directory = join(workspaceRoot, WORKFLOWS_DIR);
  const violations: Violation[] = [];
  const undecided: string[] = [];
  if (!existsSync(directory)) return { violations, undecided: [`${WORKFLOWS_DIR} does not exist`] };
  const add = (file: string, message: string): void => {
    violations.push({ rule: 'DISTR-09', subRule: 'DISTR-09.3', packageKey: file, message: `DISTR-09.3: ${message}` });
  };
  for (const name of readdirSync(directory)
    .filter((file) => /\.ya?ml$/.test(file))
    .sort()) {
    const file = `${WORKFLOWS_DIR}/${name}`;
    let jobs: ReadonlyMap<string, Job>;
    try {
      jobs = readJobs(parseWorkflowYaml(readFileSync(join(directory, name), 'utf8')));
    } catch (error) {
      undecided.push(`${file} cannot be read: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
    for (const job of jobs.values()) {
      const write = job.steps.find(publishes);
      if (write === undefined) continue;
      const where = `job ${job.name} writes to npmjs.com (step "${write.name}")`;
      const pack = [...chain(job, jobs).flatMap((needed) => needed.steps), ...job.steps].find(packs);
      const packed = pack === undefined ? undefined : payloadExpression(pack, /publish\s+pack/, jobs);
      const verifiers = [...jobs.values()].filter(
        (other) => other !== job && chain(other, jobs).includes(job) && other.steps.some(verifiesOnNpm),
      );
      if (verifiers.length === 0) {
        add(
          file,
          `${where}, and no job that needs it runs check distribution npm --release --render on what it published`,
        );
        continue;
      }
      const sound = verifiers.filter((verifier) => {
        const step = verifier.steps.find(verifiesOnNpm);
        const checked = step === undefined ? undefined : payloadExpression(step, /check\s+distribution\s+npm/, jobs);
        return verifier.credentials.length === 0 && (packed === undefined || checked === packed);
      });
      if (sound.length === 0) {
        const verifier = verifiers[0];
        add(
          file,
          `${where}; its verification (job ${verifier?.name ?? '?'}) holds a credential (${verifier?.credentials.join(', ') || 'none'}) or checks another payload than publish pack (${packed ?? '?'})`,
        );
      }
    }
  }
  return { violations, undecided };
}
