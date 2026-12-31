import type { NpmManifest, NpmManifestEntry } from '../manifest.ts';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE_EXTENSION = /\.(?:c|m)?(?:j|t)sx?$/;

export const toolRoot = dirname(dirname(fileURLToPath(import.meta.url)));
export const defaultWorkspaceRoot = dirname(toolRoot);

export function resolveFrom(baseDir: string, value: string): string {
  return isAbsolute(value) ? resolve(value) : resolve(baseDir, value);
}

export function packageDirectory(workspaceRoot: string, packageKey: string): string {
  const directory = packageKey === '.' ? workspaceRoot : resolve(workspaceRoot, packageKey.slice(2));
  _assertInside(workspaceRoot, directory, `manifest package key ${packageKey}`);
  return directory;
}

export function workspaceRelativePath(workspaceRoot: string, absolutePath: string): string {
  return relative(workspaceRoot, absolutePath).split(sep).join('/');
}

/**
 * The path of `to` seen from `from`, and `.` when both are the same folder.
 */
export function relativeOrDot(from: string, to: string): string {
  const path = relative(from, to);
  return path === '' ? '.' : path;
}

/**
 * The optional documentation folder of a package, next to its published `pkg/` (R-09). No tool of the workspace
 * reads its `skills/`; only the doc checks and the doc site read its pages.
 */
export const DOCS_DIRECTORY = 'docs';

/** The folder of skills that every docs folder holds, which no tool of the workspace reads (R-09). */
export const DOCS_SKILLS_DIRECTORY = 'skills';

/**
 * True when a workspace-relative path, written with `/`, lies inside a docs folder.
 */
export function isInDocsFolder(path: string): boolean {
  return `/${path}/`.includes(`/${DOCS_DIRECTORY}/`);
}

/**
 * True when a workspace-relative path, written with `/`, lies inside the `skills/` of a docs folder.
 */
export function isInDocsSkillsFolder(path: string): boolean {
  return `/${path}/`.includes(`/${DOCS_DIRECTORY}/${DOCS_SKILLS_DIRECTORY}/`);
}

export function listOwnedSourceFiles(
  workspaceRoot: string,
  ownerKey: string,
  manifest: NpmManifest,
): readonly string[] {
  const ownerDirectory = packageDirectory(workspaceRoot, ownerKey);
  const ownerRelative = relativeOrDot(workspaceRoot, ownerDirectory).split(sep).join('/');
  const output = execFileSync(
    'git',
    ['-C', workspaceRoot, 'ls-files', '--cached', '--others', '--exclude-standard', '--', ownerRelative],
    { encoding: 'utf8' },
  );

  // A nested package owns its own sources, and a tree of `inventory.exclude` is owned by no package of the
  // inventory: neither is the owner's. An excluded tree that does not exist excludes nothing.
  const excludedRoots = [
    ...Object.entries(manifest.packages)
      .filter(
        ([candidateKey, entry]: [string, NpmManifestEntry]) =>
          candidateKey !== ownerKey && entry.kind !== 'non-package' && _isDescendantKey(ownerKey, candidateKey),
      )
      .map(([candidateKey]: [string, NpmManifestEntry]) => candidateKey),
    ...(manifest.inventory?.exclude ?? []),
  ].map((key: string) => (key === '.' ? '' : key.slice(2)));

  return output
    .split('\n')
    .filter(Boolean)
    .filter((file: string) => SOURCE_EXTENSION.test(file))
    .filter((file: string) => !isInDocsFolder(file))
    .filter((file: string) => !excludedRoots.some((root: string) => file === root || file.startsWith(`${root}/`)))
    .map((file: string) => resolve(workspaceRoot, file))
    .filter(existsSync)
    .sort();
}

function _isDescendantKey(parentKey: string, candidateKey: string): boolean {
  if (parentKey === '.') return candidateKey !== '.';
  return candidateKey.startsWith(`${parentKey}/`);
}

function _assertInside(root: string, candidate: string, label: string): void {
  const rel = relative(resolve(root), resolve(candidate));
  if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new Error(`${label} resolves outside the workspace root`);
  }
}
