import type { Dirent } from 'node:fs';
import type { NpmManifest, NpmManifestEntry, VendoredEntry } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { DOCS_DIRECTORY, packageDirectory } from '../paths.ts';
import { firstDifference } from '../compare.ts';

const BANNED_TOOL = 'solhint';
const GENERATED_DIRECTORIES = new Set(['broadcast', 'cache', 'dependencies', 'node_modules', 'out', 'tarballs']);
const WORKSPACE_SCAN_EXCLUSIONS = new Set(['.git', 'node_modules', 'tarballs']);

export type LintPolicyInspection = {
  readonly checkedPaths: readonly string[];
  readonly violations: readonly Violation[];
};

export function inspectLintPolicy(workspaceRoot: string, manifest: NpmManifest): LintPolicyInspection {
  const mirrorOnlyRoots = _mirrorOnlyPackageRoots(workspaceRoot, manifest);
  const vendoredRoots = _vendoredSourceRoots(workspaceRoot, manifest);
  const checkedPaths: string[] = [];
  const violations: Violation[] = [];

  _walkDirectory(workspaceRoot, (path: string, entry: Dirent) => {
    if (_isInsideAny(path, mirrorOnlyRoots)) return 'skip';
    if (entry.isDirectory()) {
      if (WORKSPACE_SCAN_EXCLUSIONS.has(entry.name)) return 'skip';
      if (_isForbiddenConfigName(entry.name)) {
        violations.push(_violation(workspaceRoot, path, 'forbidden Solidity-linter configuration path exists'));
      }
      return 'continue';
    }

    if (entry.name === 'package.json') {
      checkedPaths.push(_pathKey(workspaceRoot, path));
      _inspectTextForBannedTool({
        workspaceRoot,
        file: path,
        message: 'package.json contains the banned Solidity linter',
        violations,
      });
    }
    if (_isForbiddenConfigName(entry.name)) {
      violations.push(_violation(workspaceRoot, path, 'forbidden Solidity-linter configuration file exists'));
    }
    return 'continue';
  });

  _inspectInstalledBinaries({
    workspaceRoot,
    mirrorOnlyRoots,
    checkedPaths,
    violations,
  });

  for (const projectRoot of _foundryProjectRoots(workspaceRoot, manifest, mirrorOnlyRoots)) {
    _walkDirectory(projectRoot, (path: string, entry: Dirent) => {
      if (_isInsideAny(path, mirrorOnlyRoots) || _isInsideAny(path, vendoredRoots)) return 'skip';
      if (entry.isDirectory()) return GENERATED_DIRECTORIES.has(entry.name) ? 'skip' : 'continue';
      if (!entry.name.endsWith('.sol')) return 'continue';
      checkedPaths.push(_pathKey(workspaceRoot, path));
      _inspectTextForBannedTool({
        workspaceRoot,
        file: path,
        message: 'owned Solidity contains a banned linter directive',
        violations,
      });
      return 'continue';
    });
  }

  return {
    checkedPaths: [...new Set(checkedPaths)].sort(),
    violations,
  };
}

type InspectInstalledBinariesParameters = {
  readonly workspaceRoot: string;
  readonly mirrorOnlyRoots: readonly string[];
  readonly checkedPaths: string[];
  readonly violations: Violation[];
};

/**
 * Strict on purpose: since the template went workspace-native (its render, not its workspace form,
 * carries solhint), NO workspace package declares the banned tool — an installed binary anywhere is
 * therefore always a violation.
 */
function _inspectInstalledBinaries(params: InspectInstalledBinariesParameters): void {
  const { workspaceRoot, mirrorOnlyRoots, checkedPaths, violations } = params;

  _walkDirectory(workspaceRoot, (path: string, entry: Dirent) => {
    if (_isInsideAny(path, mirrorOnlyRoots)) return 'skip';
    if (!entry.isDirectory()) return 'continue';
    if (entry.name === '.git' || entry.name === 'tarballs') return 'skip';
    if (entry.name !== 'node_modules') return 'continue';

    const binary = join(path, '.bin', BANNED_TOOL);
    checkedPaths.push(_pathKey(workspaceRoot, join(path, '.bin')));
    if (existsSync(binary)) {
      violations.push(_violation(workspaceRoot, binary, 'installed banned Solidity-linter binary is runnable'));
    }
    return 'continue';
  });
}

type InspectTextForBannedToolParameters = {
  readonly workspaceRoot: string;
  readonly file: string;
  readonly message: string;
  readonly violations: Violation[];
};

function _inspectTextForBannedTool(params: InspectTextForBannedToolParameters): void {
  const { workspaceRoot, file, message, violations } = params;

  const lines = readFileSync(file, 'utf8').split('\n');
  for (const [index, line] of lines.entries()) {
    if (!line.includes(BANNED_TOOL)) continue;
    violations.push(_violation(workspaceRoot, file, `${message} '${BANNED_TOOL}' at line ${index + 1}`));
  }
}

function _mirrorOnlyPackageRoots(workspaceRoot: string, manifest: NpmManifest): readonly string[] {
  const ownersByPayload = new Map<string, string>();
  for (const [key, entry] of Object.entries(manifest.packages)) {
    if (entry.kind === 'dev' && entry.publishedRelPath !== undefined) ownersByPayload.set(entry.publishedRelPath, key);
  }

  return Object.entries(manifest.packages)
    .filter(([, entry]: [string, NpmManifestEntry]) => {
      const channels = entry.distribution ?? ['npm'];
      return channels.includes('mirror') && !channels.includes('npm');
    })
    .map(([key]: [string, NpmManifestEntry]) => packageDirectory(workspaceRoot, ownersByPayload.get(key) ?? key))
    .sort();
}

function _vendoredSourceRoots(workspaceRoot: string, manifest: NpmManifest): readonly string[] {
  return Object.entries(manifest.packages).flatMap(([key, entry]: [string, NpmManifestEntry]) => {
    const directory = packageDirectory(workspaceRoot, key);
    return (entry.vendored ?? []).map((vendored: VendoredEntry) => resolve(directory, vendored.relPath));
  });
}

function _foundryProjectRoots(
  workspaceRoot: string,
  manifest: NpmManifest,
  mirrorOnlyRoots: readonly string[],
): readonly string[] {
  const roots = Object.entries(manifest.packages)
    .filter(([, entry]: [string, NpmManifestEntry]) => entry.kind === 'dev')
    .map(([key]: [string, NpmManifestEntry]) => packageDirectory(workspaceRoot, key))
    .filter(
      (directory: string) => !_isInsideAny(directory, mirrorOnlyRoots) && existsSync(join(directory, 'foundry.toml')),
    )
    .sort((left: string, right: string) => firstDifference(left.length - right.length, left.localeCompare(right)));

  return roots.filter(
    (root: string, index: number) => !roots.slice(0, index).some((parent: string) => _isInside(root, parent)),
  );
}

function _walkDirectory(directory: string, visit: (path: string, entry: Dirent) => 'continue' | 'skip'): void {
  let entries: Dirent[];
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    // No tool of the workspace reads a docs folder (R-09).
    if (entry.isDirectory() && entry.name === DOCS_DIRECTORY) continue;
    const path = join(directory, entry.name);
    const action = visit(path, entry);
    if (action === 'skip' || !entry.isDirectory() || entry.isSymbolicLink()) continue;
    _walkDirectory(path, visit);
  }
}

function _isForbiddenConfigName(name: string): boolean {
  return name.startsWith(`.${BANNED_TOOL}`) || name.startsWith(`${BANNED_TOOL}.config.`);
}

function _isInsideAny(path: string, roots: readonly string[]): boolean {
  return roots.some((root: string) => _isInside(path, root));
}

function _isInside(path: string, root: string): boolean {
  const rel = relative(root, path);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`));
}

function _violation(workspaceRoot: string, file: string, message: string): Violation {
  return {
    rule: 'NR-89',
    packageKey: _pathKey(workspaceRoot, file),
    message,
  };
}

function _pathKey(workspaceRoot: string, path: string): string {
  const rel = relative(workspaceRoot, path).split(sep).join('/');
  return rel === '' ? '.' : `./${rel}`;
}
