import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import type { Violation } from '../diagnostics.ts';

/** The reviewed uses of a repository root, one `<file>:<line, leading blanks removed>` per line (TOPOR-06.1). */
export const REVIEWED_FILE = 'rules/topology/checks/TOPOR-06.reviewed.txt';

/** A line that obtains or names a repository root. */
const REPOSITORY_ROOT =
  /show-toplevel|show-prefix|gitRepositoryRoot|resolveRepoRoot|gitRepoRoot|\b(repositoryRoot|repoRoot)\b/;

/** A line that passes a pathspec to git: reviewed in a file that holds a repository root. */
const PATHSPEC = /'--', /;

/** The declaration of a test whose name says it runs below the repository root (TOPOR-06.2). */
const BELOW_ROOT_TEST = /^\s*(void )?test\(['"`][^'"`]*below the repository root/;

const GATE_TARGET = 'check-npm-cli-pre-build:';

const GATE_COMMAND = /run-fhevm-npm,([a-z0-9 -]+)/g;

/** The commands that may run before `check manifest-coverage`: itself, and one that loads no manifest. */
const BEFORE_COVERAGE = /^check (manifest-coverage|fhetest-consistency)( |$)/;

/** A recipe line whose failure does not stop the gate. */
const DOES_NOT_STOP = /^\s-|\|\| *(true|:)|; *true/;

export type RepositoryRootUseInput = {
  readonly workspaceRoot: string;
  /** The lines of the reviewed list, as REVIEWED_FILE holds them. */
  readonly reviewed: readonly string[];
};

/**
 * TOPOR-06: the code of `fhevm-npm` (tests left out) uses a repository root for git alone (06.1, every use reviewed),
 * a test runs a check below the repository root (06.2), and the gate runs `check manifest-coverage` before every check
 * that loads the manifest, each line stopping it on a failure (06.3). A file that cannot be read throws: not decided.
 */
export function validateRepositoryRootUse(input: RepositoryRootUseInput): readonly Violation[] {
  return [
    ...unreviewedRepositoryRoots(input),
    ...missingBelowRootTest(input.workspaceRoot),
    ...gateOrder(input.workspaceRoot),
  ];
}

function unreviewedRepositoryRoots(input: RepositoryRootUseInput): readonly Violation[] {
  const reviewed = new Set(input.reviewed);
  const uses = new Set<string>();

  for (const file of typeScriptFiles(input.workspaceRoot, 'fhevm-npm')) {
    const lines = readFileSync(join(input.workspaceRoot, file), 'utf8').split('\n');
    const holdsRoot = lines.some((line) => REPOSITORY_ROOT.test(line));
    for (const line of lines) {
      if (REPOSITORY_ROOT.test(line) || (holdsRoot && PATHSPEC.test(line))) uses.add(`${file}:${line.trimStart()}`);
    }
  }

  return [...uses]
    .filter((use) => !reviewed.has(use))
    .sort()
    .map((use) => {
      const colon = use.indexOf(':');
      return violation({
        subRule: 'TOPOR-06.1',
        file: use.slice(0, colon),
        message: `not in ${REVIEWED_FILE}, the line to add once reviewed: ${use}`,
      });
    });
}

/** The `.ts` files under `folder`, relative to `root`, outside every `node_modules` and `test` folder. */
function typeScriptFiles(root: string, folder: string): readonly string[] {
  return readdirSync(join(root, folder), { withFileTypes: true }).flatMap((entry) => {
    const path = `${folder}/${entry.name}`;
    if (entry.isDirectory()) {
      return entry.name === 'node_modules' || entry.name === 'test' ? [] : typeScriptFiles(root, path);
    }
    return entry.isFile() && entry.name.endsWith('.ts') ? [path] : [];
  });
}

function missingBelowRootTest(workspaceRoot: string): readonly Violation[] {
  const folder = join(workspaceRoot, 'fhevm-npm', 'test');
  const runs = readdirSync(folder)
    .filter((file) => file.endsWith('.test.ts'))
    .flatMap((file) => readFileSync(join(folder, file), 'utf8').split('\n'))
    .some((line) => BELOW_ROOT_TEST.test(line) && !/todo|skip/.test(line));

  return runs
    ? []
    : [
        violation({
          subRule: 'TOPOR-06.2',
          file: 'fhevm-npm/test',
          message: "no test named '… below the repository root …'",
        }),
      ];
}

function gateOrder(workspaceRoot: string): readonly Violation[] {
  const gate = gateLines(readFileSync(join(workspaceRoot, 'Makefile'), 'utf8'));
  const violations: Violation[] = [];
  const finding = (message: string): void => {
    violations.push(violation({ subRule: 'TOPOR-06.3', file: 'Makefile', message }));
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
  readonly subRule: 'TOPOR-06.1' | 'TOPOR-06.2' | 'TOPOR-06.3';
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
