import type { NpmManifest } from '../manifest.ts';
import type { Violation } from '../base/diagnostics.ts';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { validateWorkspaces } from '../base/checks/workspaces.ts';
import { loadPackages } from '../base/npm.ts';
import { packageDirectory } from '../base/paths.ts';
import { loadNpmManifest } from '../manifest.ts';

// TOPOR-03.1, 03.4 and 03.5 on a copy of the real tree: the manifest and the package.json of each of its entries.
// Each test applies one mutant to the copy and expects check workspaces, or the loader, to reject it. The packages
// a mutant touches are picked by their role in the real manifest, so the tests follow the tree as it changes.

const SOURCE_WORKSPACE = join(import.meta.dirname, '..', '..');
const SOURCE_MANIFEST = loadNpmManifest(join(SOURCE_WORKSPACE, 'npm-manifest.json'));

type JsonObject = Record<string, unknown>;

type EditJsonInput = {
  readonly file: string;
  readonly edit: (value: JsonObject) => void;
};

type RealTreeCopy = {
  readonly workspace: string;
  readonly cleanup: () => void;
};

test('the copy of the real tree passes check workspaces before any mutant', () => {
  const copy = copyRealTree();
  try {
    assert.deepEqual(checkWorkspaces(copy.workspace), []);
  } finally {
    copy.cleanup();
  }
});

test('TOPOR-03.1: a glob in the workspaces of the . root fails, in a copy of the real tree', () => {
  const copy = copyRealTree();
  try {
    editJson({
      file: join(copy.workspace, 'package.json'),
      edit: (packageJson: JsonObject) => {
        packageJson['workspaces'] = [...(packageJson['workspaces'] as string[]), 'mutant/*'];
      },
    });

    assert.ok(
      checkWorkspaces(copy.workspace).some(
        (violation: Violation) =>
          violation.rule === 'NR-02' &&
          violation.packageKey === './package.json' &&
          violation.message.includes("'mutant/*' must be an explicit relative path, not a glob"),
      ),
    );
  } finally {
    copy.cleanup();
  }
});

test('TOPOR-03.1: a glob in the workspaces of a package that is not a root fails, in a copy of the real tree', () => {
  const copy = copyRealTree();
  const key = firstKey((entry: NpmManifest['packages'][string]) => entry.kind !== 'workspace-root');
  try {
    editJson({
      file: join(packageDirectory(copy.workspace, key), 'package.json'),
      edit: (packageJson: JsonObject) => {
        packageJson['workspaces'] = ['mutant/*'];
      },
    });

    assert.deepEqual(checkWorkspaces(copy.workspace), [
      {
        rule: 'NR-02',
        subRule: 'TOPOR-03.1',
        packageKey: `${key}/package.json`,
        message: "workspace entry 'mutant/*' must be an explicit relative path, not a glob",
      },
    ]);
  } finally {
    copy.cleanup();
  }
});

test('TOPOR-03.4: two published members with one name fail, in a copy of the real tree', () => {
  const copy = copyRealTree();
  const published = Object.entries(SOURCE_MANIFEST.packages)
    .filter(([, entry]: [string, NpmManifest['packages'][string]]) => entry.kind === 'published' && entry.member)
    .map(([key]: [string, NpmManifest['packages'][string]]) => key);
  assert.ok(published.length >= 2, 'the real tree has two published members');
  const [first, second] = published as [string, string];
  try {
    const name = readJson(join(packageDirectory(copy.workspace, first), 'package.json'))['name'];
    editJson({
      file: join(packageDirectory(copy.workspace, second), 'package.json'),
      edit: (packageJson: JsonObject) => {
        packageJson['name'] = name;
      },
    });

    const sharedName = checkWorkspaces(copy.workspace)
      .filter((violation: Violation) => violation.rule === 'NR-04')
      .map((violation: Violation) => violation.packageKey)
      .sort();
    assert.deepEqual(sharedName, [`${first}/package.json`, `${second}/package.json`].sort());
  } finally {
    copy.cleanup();
  }
});

test('TOPOR-03.5: a member of the . root inside another installation root fails, in a copy of the real tree', () => {
  const copy = copyRealTree();
  const root = firstKey((entry: NpmManifest['packages'][string], key: string) => {
    return entry.kind === 'workspace-root' && key !== '.';
  });
  const member = firstKey((entry: NpmManifest['packages'][string]) => {
    return entry.member && entry.memberOf === root && entry.kind !== 'published';
  });
  const fromRoot = member.slice(root.length + 1);
  try {
    editJson({
      file: join(copy.workspace, 'npm-manifest.json'),
      edit: (manifest: JsonObject) => {
        delete ((manifest['packages'] as JsonObject)[member] as JsonObject)['memberOf'];
      },
    });
    editJson({
      file: join(copy.workspace, 'package.json'),
      edit: (packageJson: JsonObject) => {
        packageJson['workspaces'] = [...(packageJson['workspaces'] as string[]), member.slice(2)];
      },
    });
    editJson({
      file: join(packageDirectory(copy.workspace, root), 'package.json'),
      edit: (packageJson: JsonObject) => {
        packageJson['workspaces'] = (packageJson['workspaces'] as string[]).filter(
          (entry: string) => entry !== fromRoot,
        );
      },
    });

    assert.deepEqual(checkWorkspaces(copy.workspace), [
      {
        rule: 'member-of',
        subRule: 'TOPOR-03.5',
        packageKey: `${member}/package.json`,
        message: `a member inside installation root '${root}' must declare memberOf: "${root}"`,
      },
    ]);
  } finally {
    copy.cleanup();
  }
});

test('TOPOR-03.5: a member outside the folder of its installation root fails to load, in a copy of the real tree', () => {
  const copy = copyRealTree();
  const root = firstKey((entry: NpmManifest['packages'][string], key: string) => {
    return entry.kind === 'workspace-root' && key !== '.';
  });
  const member = firstKey((entry: NpmManifest['packages'][string], key: string) => {
    return entry.member && entry.memberOf === undefined && key !== '.' && !key.startsWith(`${root}/`);
  });
  try {
    editJson({
      file: join(copy.workspace, 'npm-manifest.json'),
      edit: (manifest: JsonObject) => {
        ((manifest['packages'] as JsonObject)[member] as JsonObject)['memberOf'] = root;
      },
    });

    assert.throws(
      () => loadNpmManifest(join(copy.workspace, 'npm-manifest.json')),
      /a member must live inside its installation root/,
    );
  } finally {
    copy.cleanup();
  }
});

/**
 * Copies the real manifest and the package.json of each of its entries into a new temporary folder.
 */
function copyRealTree(): RealTreeCopy {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-workspaces-real-'));

  cpSync(join(SOURCE_WORKSPACE, 'npm-manifest.json'), join(workspace, 'npm-manifest.json'));
  for (const key of Object.keys(SOURCE_MANIFEST.packages)) {
    const target = join(packageDirectory(workspace, key), 'package.json');
    mkdirSync(dirname(target), { recursive: true });
    cpSync(join(packageDirectory(SOURCE_WORKSPACE, key), 'package.json'), target);
  }

  return {
    workspace,
    cleanup: () => rmSync(workspace, { recursive: true, force: true }),
  };
}

/**
 * Runs check workspaces on a workspace: loads its manifest and packages, and returns the violations.
 */
function checkWorkspaces(workspace: string): readonly Violation[] {
  const manifest = loadNpmManifest(join(workspace, 'npm-manifest.json'));

  return validateWorkspaces(loadPackages(workspace, manifest));
}

/**
 * Returns the first key of the real manifest whose entry matches, in the manifest's order.
 */
function firstKey(matches: (entry: NpmManifest['packages'][string], key: string) => boolean): string {
  const key = Object.entries(SOURCE_MANIFEST.packages).find(
    ([candidate, entry]: [string, NpmManifest['packages'][string]]) => matches(entry, candidate),
  )?.[0];
  assert.ok(key !== undefined, 'the real tree has a package for this mutant');

  return key;
}

function readJson(file: string): JsonObject {
  return JSON.parse(readFileSync(file, 'utf8')) as JsonObject;
}

function editJson(input: EditJsonInput): void {
  const value = readJson(input.file);
  input.edit(value);

  writeFileSync(input.file, `${JSON.stringify(value, undefined, 2)}\n`);
}
