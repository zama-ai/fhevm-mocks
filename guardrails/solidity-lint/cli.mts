// Checks the Solidity sources of Foundry projects against the rules of their `solidity-lint.config.mts`.
//
//   node cli.mts <folder of a Foundry project>...

import type { Check, CheckReport, SolidityLintConfig } from './check.mts';
import type { Project } from './project.mts';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runCheck } from './check.mts';
import { loadProject } from './project.mts';

const CONFIG_FILE = 'solidity-lint.config.mts';

const EXAMPLE = `import type { SolidityLintConfig } from '<path to this folder>/check.mts';

export default {
  checks: [
    {
      name: 'private-functions-start-with-underscore',
      rule: 'underscore-is-private',
      options: { functions: { files: /^src\\// } },
      why: 'What breaks without it.',
    },
  ],
} satisfies SolidityLintConfig;`;

async function _readConfig(folder: string): Promise<SolidityLintConfig> {
  const path = resolve(folder, CONFIG_FILE);
  if (!existsSync(path)) throw new Error(`No ${join(folder, CONFIG_FILE)}. Create it, for example:\n\n${EXAMPLE}`);

  const config = ((await import(pathToFileURL(path).href)) as { default?: SolidityLintConfig }).default;
  if (config === undefined || config.checks.length === 0)
    throw new Error(`${path} must export by default a config with at least one check.`);

  return config;
}

function _print({ name, why, examined, src, accepted, problems }: CheckReport): void {
  const exceptions = accepted === 0 ? '' : `, ${String(accepted)} exception(s)`;
  if (problems.length === 0) {
    console.log(`  ✅ ${name}: ${String(examined)} examined in ${src}${exceptions}`);
    return;
  }

  console.error(`  ❌ ${name}: ${why}`);
  for (const problem of problems) console.error(`     ${problem}`);
}

async function _checkFolder(folder: string): Promise<boolean> {
  const { solc, checks } = await _readConfig(folder);
  const projects = new Map<string | undefined, Project>();
  const projectOf = (profile: string | undefined): Project => {
    const project =
      projects.get(profile) ??
      loadProject(folder, {
        profile,
        solc,
      });
    projects.set(profile, project);

    return project;
  };

  console.log(folder);
  const reports = checks.map((check: Check) => runCheck(projectOf(check.profile), check));
  for (const report of reports) _print(report);

  return reports.every(({ problems }: CheckReport) => problems.length === 0);
}

type FolderResult = {
  readonly passed: boolean;
  readonly output: string;
};

async function _checkInProcess(folder: string): Promise<FolderResult> {
  const child = spawn(process.execPath, [import.meta.filename, folder], { stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  for (const stream of [child.stdout, child.stderr])
    stream.setEncoding('utf8').on('data', (text: string) => {
      output += text;
    });
  const [status, signal] = (await once(child, 'close')) as [unknown, unknown];

  return {
    passed: status === 0,
    output: typeof signal === 'string' ? `${output}${folder}: stopped by ${signal}\n` : output,
  };
}

const folders = process.argv.slice(2);
if (folders.length === 0) {
  console.error('Name the folder of at least one Foundry project.');
  process.exit(2);
}

const [first = '', ...others] = folders;
if (others.length === 0) {
  if (!(await _checkFolder(first))) process.exitCode = 1;
} else {
  // solc blocks the process that runs it, so each folder has its own. A folder that crashes does not hide the others.
  for (const { passed, output } of await Promise.all(folders.map(_checkInProcess))) {
    (passed ? process.stdout : process.stderr).write(output);
    if (!passed) process.exitCode = 1;
  }
}
