import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import type { Violation } from '../diagnostics.ts';

/** The declaration of a test whose name says it runs below the repository root (TOPOR-06.1). */
const BELOW_ROOT_TEST = /^\s*(void )?test\(['"`][^'"`]*below the repository root/;

const GATE_TARGET = 'check-npm-cli-pre-build:';

const GATE_COMMAND = /run-fhevm-npm,([a-z0-9 -]+)/g;

/** The commands that may run before `check manifest-coverage`: itself, and one that loads no manifest. */
const BEFORE_COVERAGE = /^check (manifest-coverage|fhetest-consistency)( |$)/;

/** A recipe line whose failure does not stop the gate. */
const DOES_NOT_STOP = /^\s-|\|\| *(true|:)|; *true/;

export type RepositoryRootUseInput = {
  readonly workspaceRoot: string;
};

/**
 * TOPOR-06: a test runs a check below the repository root (06.1), and the gate runs `check manifest-coverage` before
 * every check that loads the manifest, each line stopping it on a failure (06.2). A file that cannot be read throws:
 * not decided.
 */
export function validateRepositoryRootUse(input: RepositoryRootUseInput): readonly Violation[] {
  return [...missingBelowRootTest(input.workspaceRoot), ...gateOrder(input.workspaceRoot)];
}

function missingBelowRootTest(workspaceRoot: string): readonly Violation[] {
  const folder = join(workspaceRoot, 'fhevm-npm', 'engine', 'test');
  const runs = readdirSync(folder)
    .filter((file) => file.endsWith('.test.ts'))
    .flatMap((file) => readFileSync(join(folder, file), 'utf8').split('\n'))
    .some((line) => BELOW_ROOT_TEST.test(line) && !/todo|skip/.test(line));

  return runs
    ? []
    : [
        violation({
          subRule: 'TOPOR-06.1',
          file: 'fhevm-npm/engine/test',
          message: "no test named '… below the repository root …'",
        }),
      ];
}

function gateOrder(workspaceRoot: string): readonly Violation[] {
  const gate = gateLines(readFileSync(join(workspaceRoot, 'Makefile'), 'utf8'));
  const violations: Violation[] = [];
  const finding = (message: string): void => {
    violations.push(violation({ subRule: 'TOPOR-06.2', file: 'Makefile', message }));
  };

  const commands = gate.flatMap((line) => [...line.matchAll(GATE_COMMAND)].map((match) => (match[1] ?? '').trimEnd()));
  const coverage = commands.findIndex((command) => command.startsWith('check manifest-coverage'));
  if (coverage === -1) finding('no check manifest-coverage');

  for (const command of coverage === -1 ? commands : commands.slice(0, coverage + 1)) {
    if (!BEFORE_COVERAGE.test(command)) finding(`runs before check manifest-coverage: ${command}`);
  }
  for (const line of gate) {
    if (DOES_NOT_STOP.test(line)) finding(`does not stop the gate: ${line}`);
  }
  return violations;
}

/** The lines of the gate recipe, from its target to the first empty line, comments left out. */
function gateLines(makefile: string): readonly string[] {
  const lines = makefile.split('\n');
  const start = lines.findIndex((line) => line.startsWith(GATE_TARGET));
  if (start === -1) return [];

  const end = lines.indexOf('', start);
  return lines.slice(start, end === -1 ? undefined : end).filter((line) => !/^\s*@?#/.test(line));
}

type FindingInput = {
  readonly subRule: 'TOPOR-06.1' | 'TOPOR-06.2';
  readonly file: string;
  readonly message: string;
};

function violation(input: FindingInput): Violation {
  return {
    rule: 'repository-root',
    subRule: input.subRule,
    packageKey: input.file,
    message: input.message,
  };
}
