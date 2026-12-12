import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';

import type { CommandReport, Violation } from '../base/diagnostics.ts';
import type { NpmManifest } from '../manifest.ts';

const COMMAND = 'check gitbook-sync';

/**
 * Writes the folders `paths` of `branch` of `repository` under `destination`, at their paths in the
 * repository, and returns the commit it read. The default clones through `gh`, because the space of
 * zama-ai/fhevm is private; tests give a local one.
 */
export type SpaceFetcher = (
  repository: string,
  branch: string,
  paths: readonly string[],
  destination: string,
) => string;

/** A shallow, sparse clone of only `paths`, authenticated by the GitHub CLI. */
export function githubSpaceFetcher(): SpaceFetcher {
  return (repository, branch, paths, destination) => {
    const git = (args: readonly string[]): string =>
      execFileSync('git', ['-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential', ...args], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    try {
      git([
        'clone',
        '--quiet',
        '--depth',
        '1',
        '--filter=blob:none',
        '--sparse',
        '--branch',
        branch,
        `${repository}.git`,
        destination,
      ]);
      git(['-C', destination, 'sparse-checkout', 'set', '--no-cone', ...paths.map((path) => `/${path}/`)]);
      return git(['-C', destination, 'rev-parse', 'HEAD']).trim();
    } catch (error) {
      throw new Error(
        `cannot read ${branch} of ${repository}: it is a private repository, so an authenticated GitHub CLI is ` +
          `required (\`gh auth status\`). Underlying error: ${(error as Error).message}`,
      );
    }
  };
}

/** Every file below `root`, as a path relative to it written with `/`. */
function filesOf(root: string): readonly string[] {
  if (!existsSync(root)) return [];
  const files: string[] = [];
  const walk = (folder: string): void => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) walk(path);
      else files.push(relative(root, path).split(sep).join('/'));
    }
  };
  walk(root);
  return files.sort();
}

/** The first line where two texts differ, with both versions of it, cut to a readable length. */
function firstDifference(saved: string, generated: string): string {
  const a = saved.split('\n');
  const b = generated.split('\n');
  const show = (line: string | undefined): string =>
    line === undefined ? '(end of file)' : JSON.stringify(line.length > 100 ? `${line.slice(0, 100)}…` : line);
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    if (a[index] !== b[index]) {
      return `first difference at line ${index + 1}: fhevm has ${show(a[index])}, fhevm-mocks generates ${show(b[index])}`;
    }
  }
  return 'the files differ only in their bytes, not in their lines';
}

/**
 * Renders the GitBook export of each product that `npm-manifest.json#docs` lists into a copy of the
 * target space, and compares the copy with the space as the target branch holds it, file by file
 * (NR-115). fhevm-mocks is the only writer of these pages, so a page edited on the target, a page
 * fhevm-mocks changed and did not export, and a generator that changed its output all show the same
 * way. It never writes to the target.
 *
 * INFORMATIVE FOR NOW (NR-115, GAP): each difference is a note, printed at every verbosity, and the
 * exit code stays 0 until the doc workflow between the teams is defined. Only what stops the
 * comparison fails: no `docs` entry, no export map, a generator error, a target with no SUMMARY.md.
 */
export function checkGitbookSync(options: {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
  readonly fetchSpace?: SpaceFetcher;
}): CommandReport {
  const docs = options.manifest.docs;
  if (docs === undefined) {
    return {
      command: COMMAND,
      checkedPackageKeys: ['./npm-manifest.json'],
      checkedItemLabel: 'doc(s)',
      violations: [
        { rule: 'NR-115', packageKey: './npm-manifest.json', message: 'names no `docs` entry: no doc to check' },
      ],
    };
  }
  const products = Object.entries(docs.products);
  const violations: Violation[] = [];
  const spaceOf = new Map<string, { readonly target: string; readonly root: string }>();
  for (const [key] of products) {
    const mapFile = join(options.workspaceRoot, key, 'export-map.json');
    if (!existsSync(mapFile)) {
      violations.push({ rule: 'NR-115', packageKey: key, message: 'has no export-map.json' });
      continue;
    }
    const map = JSON.parse(readFileSync(mapFile, 'utf8')) as { target?: unknown; root?: unknown };
    if (typeof map.target !== 'string' || typeof map.root !== 'string' || map.root === '') {
      violations.push({ rule: 'NR-115', packageKey: key, message: 'export-map.json gives no `target` or no `root`' });
      continue;
    }
    spaceOf.set(key, { target: map.target, root: map.root });
  }
  if (violations.length > 0) {
    return {
      command: COMMAND,
      checkedPackageKeys: products.map(([key]) => key),
      checkedItemLabel: 'doc(s)',
      violations,
    };
  }

  const scratch = mkdtempSync(join(tmpdir(), 'gitbook-sync-'));
  try {
    const saved = join(scratch, 'saved');
    const fetch = options.fetchSpace ?? githubSpaceFetcher();
    const commit = fetch(
      docs.target.repository,
      docs.target.branch,
      [...new Set([...spaceOf.values()].map((space) => space.target))],
      saved,
    );
    const where = `${docs.target.branch} (${commit.slice(0, 12)}) of ${docs.target.repository}`;
    const verboseSuccesses: string[] = [];
    const differences: string[] = [];

    products.forEach(([key, product], index) => {
      const { target: space, root } = spaceOf.get(key) as { target: string; root: string };
      const savedSpace = join(saved, space);
      if (!existsSync(join(savedSpace, 'SUMMARY.md'))) {
        violations.push({ rule: 'NR-115', packageKey: key, message: `${where} has no ${space}/SUMMARY.md` });
        return;
      }
      const generatedSpace = join(scratch, `generated-${index}`, space);
      cpSync(savedSpace, generatedSpace, { recursive: true });
      // The product's folder starts empty, so a file that only the target has shows even if a generator
      // leaves the files it does not write: the copy then holds exactly what the generator wrote there.
      rmSync(join(generatedSpace, root), { recursive: true, force: true });
      try {
        execFileSync(
          process.execPath,
          [
            resolve(options.workspaceRoot, product.generator),
            '--summary',
            join(generatedSpace, 'SUMMARY.md'),
            '--docs',
            resolve(options.workspaceRoot, key),
          ],
          { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
        );
      } catch (error) {
        const stderr = (error as { stderr?: string }).stderr?.trim();
        violations.push({
          rule: 'NR-115',
          packageKey: key,
          message: `${product.generator} failed: ${stderr || (error as Error).message}`,
        });
        return;
      }

      const savedFiles = filesOf(savedSpace);
      const generatedFiles = filesOf(generatedSpace);
      const savedSet = new Set(savedFiles);
      const generatedSet = new Set(generatedFiles);
      const before = differences.length;
      const differ = (message: string): void => {
        differences.push(`[NR-115] ${key}: ${message}`);
      };
      for (const file of [...new Set([...savedFiles, ...generatedFiles])].sort()) {
        const path = `${space}/${file}`;
        if (!savedSet.has(file)) {
          differ(`${path}: generated, but missing on ${where}`);
        } else if (!generatedSet.has(file)) {
          differ(`${path}: on ${where}, but not generated`);
        } else {
          const a = readFileSync(join(savedSpace, file));
          const b = readFileSync(join(generatedSpace, file));
          if (!a.equals(b)) {
            differ(`${path}: differs from ${where}; ${firstDifference(a.toString('utf8'), b.toString('utf8'))}`);
          }
        }
      }
      if (differences.length === before) verboseSuccesses.push(`${key}: equal to ${space} on ${where}`);
    });

    return {
      command: COMMAND,
      checkedPackageKeys: products.map(([key]) => key),
      checkedItemLabel: 'doc(s)',
      verboseSuccesses,
      ...(differences.length > 0
        ? {
            notes: [
              ...differences,
              `${differences.length} difference(s), reported only: NR-115 does not fail on them yet`,
            ],
          }
        : {}),
      violations,
    };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
