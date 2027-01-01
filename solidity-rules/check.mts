import type { Finding, RuleName, RuleOptions, RuleResult } from './rules.mts';
import type { Project } from './project.mts';
import { inspect } from 'node:util';
import { lineOf } from './project.mts';
import { RULES } from './rules.mts';

/** Elements that break a check and are accepted, for one reason. */
export type Exception = {
  readonly reason: string;
  /** As the report names them. */
  readonly elements: readonly string[];
};

type CheckOf<Name extends RuleName> = {
  readonly name: string;
  readonly rule: Name;
  readonly options: RuleOptions<Name>;
  /** What breaks without the check. The report prints it to the person or the agent that breaks it. */
  readonly why: string;
  /**
   * The Foundry profile whose sources are checked. A check sees only the `src` folder of one profile: the sources of
   * another profile need their own check.
   */
  readonly profile?: string;
  readonly exceptions?: readonly Exception[];
};

export type Check = { [Name in RuleName]: CheckOf<Name> }[RuleName];

/** The default export of `solidity-rules.config.mts`, at the root of a Foundry project. */
export type SolidityRulesConfig = {
  /** The version of solc, when `foundry.toml` gives none. */
  readonly solc?: string;
  readonly checks: readonly Check[];
};

export type CheckReport = {
  readonly name: string;
  readonly why: string;
  readonly examined: number;
  /** The `src` folder that the check saw. */
  readonly src: string;
  readonly accepted: number;
  readonly problems: readonly string[];
};

export function runCheck(project: Project, check: Check): CheckReport {
  const rule = RULES[check.rule] as (project: Project, options: unknown) => RuleResult;
  const { examined, findings } = rule(project, check.options);
  const exceptions = new Set((check.exceptions ?? []).flatMap(({ elements }: Exception) => elements));
  const found = new Set(findings.map(({ element }: Finding) => element));

  const problems = findings
    .filter(({ element }: Finding) => !exceptions.has(element))
    .map(
      ({ file, node, element, problem }: Finding) =>
        `${file.path}:${String(lineOf(file, node))} ${element}: ${problem}`,
    );

  if (examined === 0)
    problems.push(
      `It examined nothing in ${project.src}, so it protects nothing. It looked for ${_inspect(check.options)}. A file ` +
        'or a name probably changed: correct the options of the check, or its profile if the sources are in another ' +
        'folder. Remove the check only if what it protects is gone.',
    );

  for (const element of exceptions) {
    if (!found.has(element)) problems.push(`The exception "${element}" matches nothing any more: remove it.`);
  }

  return {
    name: check.name,
    why: check.why,
    examined,
    src: project.src,
    accepted: findings.filter(({ element }: Finding) => exceptions.has(element)).length,
    problems,
  };
}

function _inspect(options: unknown): string {
  return inspect(options, {
    depth: Infinity,
    breakLength: Infinity,
  });
}
