// Says who owns a path: a generator, a vendored source, the frozen previous generation, or nobody.
//
// Nothing here is a list to maintain. Generated paths come from the `rm` lines of the `clean:generate:*` scripts,
// vendored ones from `vendored` in npm-manifest.json, generations from `generations`.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const clean = (path) => posix.normalize(path).replace(/^\.\//, '').replace(/\/$/, '');

/** The paths a `rm -f`/`rm -rf` line deletes. Anything after `&&`, `||`, `;` or a redirection is another command. */
export function removedPaths(script) {
  const match = /^rm -r?f\s+([^&|;>]+)/.exec(script);
  return match ? match[1].trim().split(/\s+/) : [];
}

/** Reads every owner of the workspace at `root`, most specific first. */
export function loadOwners(root = ROOT) {
  const manifest = readJson(join(root, 'npm-manifest.json'));
  const owners = [];

  for (const [key, entry] of Object.entries(manifest.packages)) {
    const folder = clean(key);
    for (const { relPath, source, files, renamed } of entry.vendored ?? []) {
      const copyFolder = clean(posix.join(folder, relPath));
      if (typeof source !== 'string') {
        owners.push({
          kind: 'vendored',
          path: copyFolder,
          source: `${source.repository} (${source.from})`,
          fix: 'the copy is pinned: move the pin instead, see `./fhevm-npm-cli bump vendored --help`',
        });
        continue;
      }
      // A local copy lists its files: anything else in the folder is written by hand.
      for (const file of files) {
        const original = posix.join(clean(source), renamed?.[file] ?? file);
        owners.push({
          kind: 'vendored',
          path: posix.join(copyFolder, file),
          source: original,
          local: original,
          fix: `edit ${original}, then run: make generate`,
        });
      }
    }

    const packageJson = join(root, folder, 'package.json');
    if (!existsSync(packageJson)) continue;
    for (const [name, script] of Object.entries(readJson(packageJson).scripts ?? {})) {
      if (!name.startsWith('clean:generate:')) continue;
      const generator = name.replace('clean:', '');
      for (const path of removedPaths(script)) {
        owners.push({
          kind: 'generated',
          path: clean(posix.join(folder, path)),
          source: `\`${generator}\` in ${posix.join(folder, 'package.json')}`,
          fix: `edit what \`${generator}\` reads, then run: make generate`,
        });
      }
    }
  }

  for (const { previous } of Object.values(manifest.generations ?? {})) {
    if (previous === undefined) continue;
    owners.push({
      kind: 'frozen',
      path: clean(previous),
      source: 'the previous generation, fixed on its own release branch',
      fix: 'the upgrade tests start from this copy, so an edit here tests a stack nobody ships',
    });
  }
  return owners;
}

/** The name of the folder of the current generation. */
export function currentGeneration(root = ROOT) {
  const [{ current }] = Object.values(readJson(join(root, 'npm-manifest.json')).generations);
  return posix.basename(clean(current));
}
