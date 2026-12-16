import { closeSync, existsSync, openSync, readSync, statSync } from 'node:fs';
import { posix, resolve } from 'node:path';

import type { NpmManifest } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';
import { toolRoot } from '../paths.ts';
import { gitVisibleFiles } from '../repository.ts';

/** How many first lines of a file can hold its generated banner. */
export const BANNER_LINES = 15;

/** Enough bytes for the first lines of any file, read without loading the whole file. */
export const HEAD_BYTES = 4096;

/** A comment opener, and NatSpec's `@notice`, that come before the words of a banner. */
const COMMENT_PREFIX = /^\s*(\/\/+|#+|<!--|\/\*+|\*+|"|;+|--)?\s*(@notice\s+)?/;

/**
 * The opening words of a generated banner: a line that says a generator wrote the file. Prose that only mentions
 * generation, or a "do not edit" without a generator, is no banner.
 */
const BANNER =
  /^(auto-?generated|generated (by|from|with)|this file is (automatically )?@?generated|@generated|do not edit\s*[—-]\s*your changes will be overwritten)/i;

/** The lockfiles that a package manager writes. Their own tools keep them, so no `generated` path declares them. */
const LOCKFILES: ReadonlySet<string> = new Set([
  'package-lock.json',
  'npm-shrinkwrap.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'bun.lockb',
  'Cargo.lock',
  'foundry.lock',
  'soldeer.lock',
]);

export function isLockfile(path: string): boolean {
  return LOCKFILES.has(posix.basename(path));
}

/** The banner line among the first lines of a file, trimmed; a `.template` file is a generator's source. */
export function bannerLine(path: string, head: string | undefined): string | undefined {
  if (head === undefined || path.endsWith('.template') || isLockfile(path)) return undefined;
  return head
    .split('\n')
    .slice(0, BANNER_LINES)
    .find((line) => BANNER.test(line.replace(COMMENT_PREFIX, '')))
    ?.trim();
}

/** A `generated` or `vendored` path of the manifest, from the workspace root, without its `./`. */
export type DeclaredPath = {
  readonly owner: string;
  readonly path: string;
  readonly field: string;
  readonly by?: string;
};

/** Each `generated[].relPath` of the manifest, resolved from its entry. */
export function generatedPaths(manifest: NpmManifest): readonly DeclaredPath[] {
  return Object.entries(manifest.packages).flatMap(([owner, entry]) =>
    (entry.generated ?? []).map((element, index) => ({
      owner,
      path: fromRoot(owner, element.relPath),
      field: `generated[${index}].relPath`,
      by: element.by,
    })),
  );
}

/** Each vendored copy of the manifest: the folder, or each file named in `files`. */
export function vendoredPaths(manifest: NpmManifest): readonly DeclaredPath[] {
  return Object.entries(manifest.packages).flatMap(([owner, entry]) =>
    (entry.vendored ?? []).flatMap((element, index) => {
      const folder = fromRoot(owner, element.relPath);
      const field = `vendored[${index}].relPath`;
      return element.files === undefined
        ? [{ owner, path: folder, field }]
        : element.files.map((file) => ({ owner, path: `${folder}/${file}`, field }));
    }),
  );
}

/** The declared path that holds `file`, when one does. */
export function coveringPath(declared: readonly DeclaredPath[], file: string): DeclaredPath | undefined {
  return declared.find(({ path }) => file === path || file.startsWith(`${path}/`));
}

export type GeneratedDeclaredInput = {
  readonly manifest: NpmManifest;
  /** Every file git sees, from the workspace root, without `./`. */
  readonly files: readonly string[];
  /** The first bytes of a file from the workspace root; undefined for a missing file. */
  readonly head: (file: string) => string | undefined;
  readonly exists: (path: string) => boolean;
  /** Folders from the workspace root, without `./`, that the manifest leaves out (TOPOR-01.1). */
  readonly excluded: readonly string[];
};

/**
 * TOPOR-01.5: a file whose first lines carry a generated banner lies under a `generated` or a `vendored` path of
 * the manifest, and each `generated` path exists.
 */
export function validateGeneratedDeclared(input: GeneratedDeclaredInput): readonly Violation[] {
  const { manifest } = input;
  const generated = generatedPaths(manifest);
  const declared = [...generated, ...vendoredPaths(manifest)];
  const violations: Violation[] = [];

  for (const { owner, path, field } of generated) {
    if (input.exists(path)) continue;
    violations.push({
      rule: 'generated-declared',
      subRule: 'TOPOR-01.5',
      packageKey: owner,
      message: `'${field}' names ./${path}, which does not exist`,
    });
  }

  const excluded = (file: string): boolean =>
    input.excluded.some((folder) => folder === '' || file === folder || file.startsWith(`${folder}/`));
  for (const file of input.files) {
    if (excluded(file) || coveringPath(declared, file) !== undefined) continue;
    const banner = bannerLine(file, input.head(file));
    if (banner === undefined) continue;
    violations.push({
      rule: 'generated-declared',
      subRule: 'TOPOR-01.5',
      packageKey: holdingEntry(manifest, file),
      message:
        `./${file} carries a generated banner, but no 'generated' or 'vendored' path of npm-manifest.json ` +
        `holds it: add it to 'generated' of its entry, with the command that writes it. Banner: ${banner}`,
    });
  }
  return violations;
}

/** TOPOR-01.5 on the disk: the files git sees, minus the validator and inventory.exclude. */
export function inspectGeneratedDeclared(workspaceRoot: string, manifest: NpmManifest): readonly Violation[] {
  const absolute = (path: string): string => resolve(workspaceRoot, path);
  const toolFolder = posix.relative(workspaceRoot.split('\\').join('/'), toolRoot.split('\\').join('/'));
  return validateGeneratedDeclared({
    manifest,
    files: gitVisibleFiles(workspaceRoot),
    head: (file) => readHead(absolute(file)),
    exists: (path) => existsSync(absolute(path)),
    excluded: [
      ...(toolFolder.startsWith('..') ? [] : [toolFolder]),
      ...(manifest.inventory?.exclude ?? []).map((key) => key.replace(/^\.\//, '')),
    ],
  });
}

/** The first HEAD_BYTES of a file; undefined for a folder or a missing file. */
export function readHead(path: string): string | undefined {
  if (!existsSync(path) || !statSync(path).isFile()) return undefined;
  const descriptor = openSync(path, 'r');
  try {
    const buffer = Buffer.alloc(HEAD_BYTES);
    return buffer.toString('utf8', 0, readSync(descriptor, buffer, 0, HEAD_BYTES, 0));
  } finally {
    closeSync(descriptor);
  }
}

/** A path from the workspace root, without `./`, for a `./` path relative to an entry. */
function fromRoot(owner: string, relPath: string): string {
  const tail = relPath.replace(/^\.\//, '').replace(/\/$/, '');
  return owner === '.' ? tail : `${owner.slice(2)}/${tail}`;
}

/** The deepest entry, a non-package left out, whose folder holds the file. */
function holdingEntry(manifest: NpmManifest, file: string): string {
  return Object.entries(manifest.packages)
    .filter(([key, entry]) => entry.kind !== 'non-package' && (key === '.' || file.startsWith(`${key.slice(2)}/`)))
    .map(([key]) => key)
    .reduce((deepest, key) => (key.length > deepest.length ? key : deepest), '.');
}
