import type { NpmManifest } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';
import type { LoadedPackage } from '../npm.ts';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { hardhatTemplateV2PackageKey, patchHardhatTemplateV2Manifest } from '../mirrors/hardhat-template-v2.ts';
import { loadPackages } from '../npm.ts';
import { gitRepositoryRoot } from '../repository.ts';
import { defined } from '../defined.ts';

export type MirrorValidation = {
  readonly packageKey: string;
  readonly repository: string;
  readonly comparedFiles: number;
  readonly violations: readonly Violation[];
};

export function validateMirror(workspaceRoot: string, manifest: NpmManifest, selector: string): MirrorValidation {
  const pkg = _selectMirrorPackage(workspaceRoot, manifest, selector);
  const { repository } = defined(pkg.inventory.mirror, 'mirror');
  if (pkg.key !== hardhatTemplateV2PackageKey) {
    throw new Error(`${pkg.key}: no package-specific mirror comparison is implemented`);
  }

  const temporaryRoot = mkdtempSync(join(tmpdir(), 'fhevm-npm-mirror-'));
  const upstreamDirectory = join(temporaryRoot, 'upstream');
  try {
    execFileSync('git', ['clone', '--depth', '1', '--quiet', repository, upstreamDirectory], { stdio: 'inherit' });
    return _compareHardhatTemplate({
      workspaceRoot,
      manifest,
      localDirectory: pkg.directory,
      upstreamDirectory,
      packageKey: pkg.key,
      repository,
    });
  } finally {
    rmSync(temporaryRoot, {
      recursive: true,
      force: true,
    });
  }
}

type CompareHardhatTemplateParameters = {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
  readonly localDirectory: string;
  readonly upstreamDirectory: string;
  readonly packageKey: string;
  readonly repository: string;
};

function _compareHardhatTemplate(params: CompareHardhatTemplateParameters): MirrorValidation {
  const { workspaceRoot, manifest, localDirectory, upstreamDirectory, packageKey, repository } = params;

  const ignored = (path: string): boolean => path === 'package-lock.json' || path.startsWith('.github/');
  const upstreamFiles = _gitFiles(upstreamDirectory).filter((path: string) => !ignored(path));
  const repositoryRoot = gitRepositoryRoot(workspaceRoot);
  const localPrefix = `${relative(repositoryRoot, localDirectory).split(sep).join('/')}/`;
  const localFiles = execFileSync(
    'git',
    ['-C', repositoryRoot, 'ls-files', '--cached', '--others', '--exclude-standard', '--', localPrefix],
    { encoding: 'utf8' },
  )
    .split('\n')
    .filter(Boolean)
    .map((path: string) => path.slice(localPrefix.length))
    .filter((path: string) => !ignored(path))
    .sort();

  const violations: Violation[] = [];
  for (const path of upstreamFiles.filter((file: string) => !localFiles.includes(file))) {
    violations.push({
      rule: 'mirror',
      packageKey,
      message: `mirror is missing upstream file '${path}'`,
    });
  }
  for (const path of localFiles.filter((file: string) => !upstreamFiles.includes(file))) {
    violations.push({
      rule: 'mirror',
      packageKey,
      message: `mirror has unexpected file '${path}'`,
    });
  }

  for (const path of upstreamFiles.filter((file: string) => localFiles.includes(file))) {
    if (path === 'package.json') {
      const upstreamManifest = JSON.parse(readFileSync(join(upstreamDirectory, path), 'utf8')) as Record<
        string,
        unknown
      >;
      const expected = `${JSON.stringify(
        patchHardhatTemplateV2Manifest({
          source: upstreamManifest,
          workspaceRoot,
          npmManifest: manifest,
        }),
        null,
        2,
      )}\n`;
      if (readFileSync(join(localDirectory, path), 'utf8') !== expected) {
        violations.push({
          rule: 'mirror',
          packageKey,
          message: `mirror file '${path}' differs from its expected workspace transformation`,
        });
      }
      continue;
    }
    const local = readFileSync(join(localDirectory, path));
    const upstream = readFileSync(join(upstreamDirectory, path));
    if (!local.equals(upstream)) {
      violations.push({
        rule: 'mirror',
        packageKey,
        message: `mirror file '${path}' differs from upstream`,
      });
    }
  }

  return {
    packageKey,
    repository,
    comparedFiles: upstreamFiles.length,
    violations,
  };
}

function _selectMirrorPackage(workspaceRoot: string, manifest: NpmManifest, selector: string): LoadedPackage {
  const packages = loadPackages(workspaceRoot, manifest).filter(
    (pkg: LoadedPackage) => pkg.inventory.mirror !== undefined,
  );
  const normalized = selector === '.' || selector.startsWith('./') ? selector : `./${selector.replace(/^\//, '')}`;
  const matches = packages.filter((pkg: LoadedPackage) => pkg.key === normalized || pkg.packageJson.name === selector);
  if (matches.length === 0) throw new Error(`No manifest mirror matches '${selector}'`);
  if (matches.length > 1) {
    throw new Error(
      `Mirror selector '${selector}' is ambiguous; use a package path: ${matches.map((pkg: LoadedPackage) => pkg.key).join(', ')}`,
    );
  }
  return defined(matches[0], 'mirror package');
}

function _gitFiles(directory: string): readonly string[] {
  return execFileSync('git', ['-C', directory, 'ls-files'], { encoding: 'utf8' }).split('\n').filter(Boolean).sort();
}
