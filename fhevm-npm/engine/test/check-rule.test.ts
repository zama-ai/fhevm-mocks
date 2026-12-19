import type { CheckItem, CheckRuleResult, RuleBooks } from '../commands/check-rule.ts';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { checkRule, checkRuleCommand, checkRuleReply } from '../commands/check-rule.ts';
import { jsonBooksExamples, jsonBooksPhrase } from '../base/json-rule-books.ts';
import { packageDirectory } from '../base/paths.ts';
import { CEL_RULES_FILE, readCelRules } from '../base/cel/rules.ts';

// `check --rule <ID>` on a copy of the real tree: the manifest and the package.json of each of its entries, in a
// git repository of its own. Each test applies one mutant and expects the line of the sub-rule it breaks.

const SOURCE_WORKSPACE = join(import.meta.dirname, '..', '..', '..');
const SOURCE_MANIFEST = JSON.parse(readFileSync(join(SOURCE_WORKSPACE, 'npm-manifest.json'), 'utf8')) as JsonObject;

const ROOT_KEY = '.';
const SHARED_HELPER = './common';
const DEV_OWNER = './host-contracts-cleartext/v14';
const NPM_PAYLOAD = './host-contracts-cleartext/v14/pkg';
const OTHER_PAYLOAD = './foundry/forge-fhevm-std/pkg';
const OTHER_OWNER = './foundry/forge-fhevm-std';
const STANDALONE = './host-contracts-cleartext/v14/test-consumer/esm';
const CLUSTER_ROOT = './hardhat/v3';
const CLUSTER_MEMBER = './hardhat/v3/e2e';
const PUBLISHED_WITH_CJS_CONSUMER = './host-contracts-cleartext/v14/pkg';

type JsonObject = Record<string, unknown>;

type Mutant = {
  readonly name: string;
  readonly ruleId: string;
  readonly subRule: string;
  /** True when the loader rejects the mutant: the finding is the loader's, not a CEL rule's. */
  readonly loaderRejects?: boolean;
  readonly apply: (workspace: string) => void;
};

type EditJsonInput = {
  readonly file: string;
  readonly edit: (value: JsonObject) => void;
};

/** One entry of a manifest, by its key. */
type ManifestEntryInput = {
  readonly manifest: JsonObject;
  readonly key: string;
};

/** The package.json of one entry of a workspace. */
type PackageJsonInput = {
  readonly workspace: string;
  readonly key: string;
};

type WriteJsonInput = {
  readonly file: string;
  readonly value: unknown;
};

type EditManifestInput = {
  readonly workspace: string;
  readonly edit: (manifest: JsonObject) => void;
};

type EditPackageJsonInput = {
  readonly workspace: string;
  readonly key: string;
  readonly edit: (packageJson: JsonObject) => void;
};

type RealTreeCopy = {
  readonly workspace: string;
  readonly cleanup: () => void;
};

test('the real tree as copied: the guards on the mutants hold', () => {
  const kinds: Readonly<Record<string, string>> = {
    [ROOT_KEY]: 'workspace-root',
    [SHARED_HELPER]: 'shared-helper',
    [DEV_OWNER]: 'dev',
    [NPM_PAYLOAD]: 'published',
    [OTHER_PAYLOAD]: 'published',
    [OTHER_OWNER]: 'dev',
    [STANDALONE]: 'standalone',
    [CLUSTER_ROOT]: 'workspace-root',
    [CLUSTER_MEMBER]: 'internal-consumer',
  };

  for (const [key, kind] of Object.entries(kinds)) {
    assert.equal(
      manifestEntry({
        manifest: SOURCE_MANIFEST,
        key: key,
      })['kind'],
      kind,
      key,
    );
  }
  assert.ok(
    Array.isArray(
      consumerTests({
        manifest: SOURCE_MANIFEST,
        key: PUBLISHED_WITH_CJS_CONSUMER,
      })['cjs'],
    ),
  );
});

for (const ruleId of ['TOPOR-01', 'TOPOR-03', 'TOPOR-04', 'TOPOR-05', 'DISTR-01']) {
  test(`${ruleId} holds on the copy of the real tree: exit 0 and no line`, async () => {
    const copy = copyRealTree();
    try {
      const result = await checkRule({
        workspaceRoot: copy.workspace,
        ruleId,
      });

      assert.deepEqual(result.findings, []);
      assert.deepEqual(result.undecided, []);
      assert.equal(result.exitCode, 0);
    } finally {
      copy.cleanup();
    }
  });
}

const MUTANTS: readonly Mutant[] = [
  {
    name: 'a package.json on disk that the manifest does not list',
    ruleId: 'TOPOR-01',
    subRule: 'TOPOR-01.2',
    apply: (workspace: string) =>
      writeJson({
        file: join(workspace, 'extra', 'package.json'),
        value: {},
      }),
  },
  {
    name: 'a packages key written twice',
    ruleId: 'TOPOR-01',
    subRule: 'TOPOR-01.2',
    apply: (workspace: string) => {
      const file = join(workspace, 'npm-manifest.json');
      const text = readFileSync(file, 'utf8');
      const copy = JSON.stringify(
        manifestEntry({
          manifest: SOURCE_MANIFEST,
          key: SHARED_HELPER,
        }),
      );
      writeFileSync(file, text.replace('"packages": {', `"packages": {\n    "${SHARED_HELPER}": ${copy},`));
    },
  },
  {
    name: 'a tarballs.relPath that is a symlink out of the workspace',
    ruleId: 'TOPOR-01',
    subRule: 'TOPOR-01.3',
    apply: (workspace: string) => {
      const relPath = (SOURCE_MANIFEST['tarballs'] as JsonObject)['relPath'] as string;
      const outside = mkdtempSync(join(tmpdir(), 'fhevm-npm-check-rule-outside-'));
      symlinkSync(outside, join(workspace, relPath.slice(2)), 'dir');
    },
  },
  {
    name: 'a consumerTests value that names no key',
    ruleId: 'TOPOR-01',
    subRule: 'TOPOR-01.4',
    apply: (workspace: string) =>
      editManifest({
        workspace,
        edit: (manifest: JsonObject) => {
          consumerTests({
            manifest: manifest,
            key: PUBLISHED_WITH_CJS_CONSUMER,
          })['cjs'] = ['./missing'];
        },
      }),
  },
  {
    name: 'a glob in the workspaces of the . root',
    ruleId: 'TOPOR-03',
    subRule: 'TOPOR-03.1',
    apply: (workspace: string) =>
      editPackageJson({
        workspace,
        key: ROOT_KEY,
        edit: (packageJson: JsonObject) => {
          packageJson['workspaces'] = [...(packageJson['workspaces'] as string[]), 'mutant/*'];
        },
      }),
  },
  {
    name: 'a member missing from the workspaces of its root',
    ruleId: 'TOPOR-03',
    subRule: 'TOPOR-03.2',
    apply: (workspace: string) =>
      editPackageJson({
        workspace,
        key: ROOT_KEY,
        edit: (packageJson: JsonObject) => {
          packageJson['workspaces'] = (packageJson['workspaces'] as string[]).filter(
            (entry: string) => entry !== SHARED_HELPER.slice(2),
          );
        },
      }),
  },
  {
    name: 'a standalone entry listed in the workspaces of a root',
    ruleId: 'TOPOR-03',
    subRule: 'TOPOR-03.3',
    apply: (workspace: string) =>
      editPackageJson({
        workspace,
        key: ROOT_KEY,
        edit: (packageJson: JsonObject) => {
          packageJson['workspaces'] = [...(packageJson['workspaces'] as string[]), STANDALONE.slice(2)];
        },
      }),
  },
  {
    name: 'a standalone entry marked as a member, which the loader rejects',
    ruleId: 'TOPOR-03',
    subRule: 'TOPOR-03.3',
    loaderRejects: true,
    apply: (workspace: string) =>
      editManifest({
        workspace,
        edit: (manifest: JsonObject) => {
          manifestEntry({
            manifest: manifest,
            key: STANDALONE,
          })['member'] = true;
        },
      }),
  },
  {
    name: 'two published members with one name',
    ruleId: 'TOPOR-03',
    subRule: 'TOPOR-03.4',
    apply: (workspace: string) => {
      const name = readPackageJson({
        workspace: workspace,
        key: NPM_PAYLOAD,
      })['name'];
      editPackageJson({
        workspace,
        key: OTHER_PAYLOAD,
        edit: (packageJson: JsonObject) => {
          packageJson['name'] = name;
        },
      });
    },
  },
  {
    name: 'a member of . inside another installation root',
    ruleId: 'TOPOR-03',
    subRule: 'TOPOR-03.5',
    apply: (workspace: string) => {
      editManifest({
        workspace,
        edit: (manifest: JsonObject) => {
          delete manifestEntry({
            manifest: manifest,
            key: CLUSTER_MEMBER,
          })['memberOf'];
        },
      });
      editPackageJson({
        workspace,
        key: ROOT_KEY,
        edit: (packageJson: JsonObject) => {
          packageJson['workspaces'] = [...(packageJson['workspaces'] as string[]), CLUSTER_MEMBER.slice(2)];
        },
      });
      editPackageJson({
        workspace,
        key: CLUSTER_ROOT,
        edit: (packageJson: JsonObject) => {
          packageJson['workspaces'] = (packageJson['workspaces'] as string[]).filter(
            (entry: string) => entry !== CLUSTER_MEMBER.slice(CLUSTER_ROOT.length + 1),
          );
        },
      });
    },
  },
  {
    name: 'a member outside the folder of its root, which the loader rejects',
    ruleId: 'TOPOR-03',
    subRule: 'TOPOR-03.5',
    loaderRejects: true,
    apply: (workspace: string) =>
      editManifest({
        workspace,
        edit: (manifest: JsonObject) => {
          manifestEntry({
            manifest: manifest,
            key: SHARED_HELPER,
          })['memberOf'] = CLUSTER_ROOT;
        },
      }),
  },
  {
    name: 'a private development package whose name does not end in -dev',
    ruleId: 'TOPOR-04',
    subRule: 'TOPOR-04.1',
    apply: (workspace: string) =>
      editPackageJson({
        workspace,
        key: SHARED_HELPER,
        edit: (packageJson: JsonObject) => {
          packageJson['name'] = 'mutant-common';
        },
      }),
  },
  {
    name: 'a private development package that does not set private: true',
    ruleId: 'TOPOR-04',
    subRule: 'TOPOR-04.2',
    apply: (workspace: string) =>
      editPackageJson({
        workspace,
        key: SHARED_HELPER,
        edit: (packageJson: JsonObject) => {
          delete packageJson['private'];
        },
      }),
  },
  {
    name: 'a private development package whose version is not 0.0.0',
    ruleId: 'TOPOR-04',
    subRule: 'TOPOR-04.3',
    apply: (workspace: string) =>
      editPackageJson({
        workspace,
        key: SHARED_HELPER,
        edit: (packageJson: JsonObject) => {
          packageJson['version'] = '1.0.0';
        },
      }),
  },
  {
    name: 'a published package whose name ends in -dev',
    ruleId: 'TOPOR-04',
    subRule: 'TOPOR-04.4',
    apply: (workspace: string) =>
      editPackageJson({
        workspace,
        key: NPM_PAYLOAD,
        edit: (packageJson: JsonObject) => {
          packageJson['name'] = `${String(packageJson['name'])}-dev`;
        },
      }),
  },
  {
    name: 'a dev publishedRelPath that does not end in /pkg, which the loader rejects',
    ruleId: 'TOPOR-05',
    subRule: 'TOPOR-05.1',
    loaderRejects: true,
    apply: (workspace: string) =>
      editManifest({
        workspace,
        edit: (manifest: JsonObject) => {
          manifestEntry({
            manifest: manifest,
            key: DEV_OWNER,
          })['publishedRelPath'] = `${DEV_OWNER}/out`;
        },
      }),
  },
  {
    name: 'a publishedRelPath whose target is an entry of another kind',
    ruleId: 'TOPOR-05',
    subRule: 'TOPOR-05.2',
    apply: (workspace: string) =>
      editManifest({
        workspace,
        edit: (manifest: JsonObject) => {
          (manifest['packages'] as JsonObject)[OTHER_PAYLOAD] = {
            kind: 'non-package',
            type: 'esm',
            browser: false,
            member: false,
          };
        },
      }),
  },
  {
    name: 'a published entry with two dev owners',
    ruleId: 'TOPOR-05',
    subRule: 'TOPOR-05.3',
    apply: (workspace: string) =>
      editManifest({
        workspace,
        edit: (manifest: JsonObject) => {
          manifestEntry({
            manifest: manifest,
            key: OTHER_OWNER,
          })['publishedRelPath'] = NPM_PAYLOAD;
        },
      }),
  },
  {
    name: 'an npm-distributed published package with devDependencies',
    ruleId: 'TOPOR-05',
    subRule: 'TOPOR-05.4',
    apply: (workspace: string) =>
      editPackageJson({
        workspace,
        key: NPM_PAYLOAD,
        edit: (packageJson: JsonObject) => {
          packageJson['devDependencies'] = {
            typescript: '^5.0.0',
          };
        },
      }),
  },
  {
    name: 'a published package that declares forge:fmt',
    ruleId: 'TOPOR-05',
    subRule: 'TOPOR-05.5',
    apply: (workspace: string) =>
      editPackageJson({
        workspace,
        key: OTHER_PAYLOAD,
        edit: (packageJson: JsonObject) => {
          packageJson['scripts'] = {
            'forge:fmt': 'forge fmt',
          };
        },
      }),
  },
  {
    name: 'a pack:tarball that is not publish pack with its own key',
    ruleId: 'TOPOR-05',
    subRule: 'TOPOR-05.6',
    apply: (workspace: string) =>
      editPackageJson({
        workspace,
        key: DEV_OWNER,
        edit: (packageJson: JsonObject) => {
          (packageJson['scripts'] as JsonObject)['pack:tarball'] = 'npm pack';
        },
      }),
  },
  {
    name: 'a package other than dev that declares test:consumer',
    ruleId: 'TOPOR-05',
    subRule: 'TOPOR-05.7',
    apply: (workspace: string) =>
      editPackageJson({
        workspace,
        key: SHARED_HELPER,
        edit: (packageJson: JsonObject) => {
          packageJson['scripts'] = {
            ...(packageJson['scripts'] as JsonObject | undefined),
            'test:consumer': 'node ./test.ts',
          };
        },
      }),
  },
  {
    name: 'a distribution on an entry that is not published',
    ruleId: 'DISTR-01',
    subRule: 'DISTR-01.1',
    loaderRejects: true,
    apply: (workspace: string) =>
      editManifest({
        workspace,
        edit: (manifest: JsonObject) => {
          manifestEntry({ manifest, key: SHARED_HELPER })['distribution'] = { npm: { release: 'none' } };
        },
      }),
  },
  {
    name: 'consumer tests on an entry with no distribution',
    ruleId: 'DISTR-01',
    subRule: 'DISTR-01.1',
    loaderRejects: true,
    apply: (workspace: string) =>
      editManifest({
        workspace,
        edit: (manifest: JsonObject) => {
          delete manifestEntry({ manifest, key: NPM_PAYLOAD })['distribution'];
        },
      }),
  },
  {
    name: 'soldeer beside npm not released here',
    ruleId: 'DISTR-01',
    subRule: 'DISTR-01.1',
    loaderRejects: true,
    apply: (workspace: string) =>
      editManifest({
        workspace,
        edit: (manifest: JsonObject) => {
          distributionOf({ manifest, key: OTHER_PAYLOAD })['npm'] = { release: 'none' };
        },
      }),
  },
  {
    name: 'an npm since with a prerelease part',
    ruleId: 'DISTR-01',
    subRule: 'DISTR-01.2',
    loaderRejects: true,
    apply: (workspace: string) =>
      editManifest({
        workspace,
        edit: (manifest: JsonObject) => {
          (distributionOf({ manifest, key: OTHER_PAYLOAD })['npm'] as JsonObject)['since'] = '0.13.0-rc.1';
        },
      }),
  },
  {
    name: 'a git content kind of its own',
    ruleId: 'DISTR-01',
    subRule: 'DISTR-01.3',
    loaderRejects: true,
    apply: (workspace: string) =>
      editManifest({
        workspace,
        edit: (manifest: JsonObject) => {
          ((distributionOf({ manifest, key: OTHER_PAYLOAD })['git'] as JsonObject)['content'] as JsonObject)['kind'] =
            'archive';
        },
      }),
  },
  {
    name: 'a base on a one-way destination',
    ruleId: 'DISTR-01',
    subRule: 'DISTR-01.4',
    loaderRejects: true,
    apply: (workspace: string) =>
      editManifest({
        workspace,
        edit: (manifest: JsonObject) => {
          ((distributionOf({ manifest, key: OTHER_PAYLOAD })['git'] as JsonObject)['sync'] as JsonObject)['base'] =
            '0123456789abcdef0123456789abcdef01234567';
        },
      }),
  },
  {
    name: 'destination-only files on a one-way destination',
    ruleId: 'DISTR-01',
    subRule: 'DISTR-01.5',
    loaderRejects: true,
    apply: (workspace: string) =>
      editManifest({
        workspace,
        edit: (manifest: JsonObject) => {
          (distributionOf({ manifest, key: OTHER_PAYLOAD })['git'] as JsonObject)['destinationOnly'] = ['.github/**'];
        },
      }),
  },
  {
    name: 'soldeer without name',
    ruleId: 'DISTR-01',
    subRule: 'DISTR-01.6',
    loaderRejects: true,
    apply: (workspace: string) =>
      editManifest({
        workspace,
        edit: (manifest: JsonObject) => {
          delete (distributionOf({ manifest, key: OTHER_PAYLOAD })['soldeer'] as JsonObject)['name'];
        },
      }),
  },
  {
    name: 'a pin commit that is not 40 hex digits',
    ruleId: 'DISTR-01',
    subRule: 'DISTR-01.7',
    loaderRejects: true,
    apply: (workspace: string) =>
      editManifest({
        workspace,
        edit: (manifest: JsonObject) => {
          previousOrigin(manifest)['pin'] = { commit: 'd62b626' };
        },
      }),
  },
];

/** The sub-rules a CEL rule decides, with the line `check --rule` prints for the entry that breaks it. */
const CEL_LINES: Readonly<Record<string, string>> = Object.fromEntries(
  readCelRules(SOURCE_WORKSPACE).map((rule) => [rule.id, rule.message]),
);

for (const mutant of MUTANTS.filter((each) => CEL_LINES[each.subRule] !== undefined && each.loaderRejects !== true)) {
  test(`${mutant.subRule}: check --rule ${mutant.ruleId} reports the CEL rule's finding for ${mutant.name}`, async () => {
    const copy = copyRealTree();
    try {
      mutant.apply(copy.workspace);

      const result = await checkRule({ workspaceRoot: copy.workspace, ruleId: mutant.ruleId });

      assert.ok(
        result.findings.some(
          (line: string) => line.startsWith(`${mutant.subRule} `) && line.includes(`: ${CEL_LINES[mutant.subRule]}`),
        ),
        describe(result),
      );
    } finally {
      copy.cleanup();
    }
  });
}

for (const mutant of MUTANTS) {
  test(`${mutant.subRule}: ${mutant.name} fails check --rule ${mutant.ruleId}`, async () => {
    const copy = copyRealTree();
    try {
      mutant.apply(copy.workspace);

      const result = await checkRule({
        workspaceRoot: copy.workspace,
        ruleId: mutant.ruleId,
      });

      assert.ok(
        result.findings.some((line: string) => line.startsWith(`${mutant.subRule} `)),
        describe(result),
      );
      assert.ok(
        result.findings.every((line: string) => line.startsWith(`${mutant.ruleId}.`)),
        describe(result),
      );
      assert.equal(result.exitCode, 1, describe(result));
    } finally {
      copy.cleanup();
    }
  });
}

/** The vendored copies of the real tree, and the folders of their local sources, added to a copy of it. */
function copyVendoredCopies(workspace: string): void {
  for (const [key, entry] of Object.entries(SOURCE_MANIFEST['packages'] as JsonObject)) {
    for (const element of ((entry as JsonObject)['vendored'] ?? []) as JsonObject[]) {
      const relPath = String(element['relPath']).slice(2);
      const from = join(packageDirectory(SOURCE_WORKSPACE, key), relPath);
      const to = join(packageDirectory(workspace, key), relPath);
      const files = element['files'] as string[] | undefined;
      if (files === undefined) cpSync(from, to, { recursive: true });
      for (const file of files ?? []) cpSync(join(from, file), join(to, file));
      if (typeof element['source'] === 'string') {
        const source = String(element['source']).slice(2);
        cpSync(join(SOURCE_WORKSPACE, source), join(workspace, source), { recursive: true });
      }
    }
  }
}

/** The first file of the first copy of `key` at `relPath`, in a copy of the real tree. */
function firstCopiedFile(input: {
  readonly workspace: string;
  readonly key: string;
  readonly relPath: string;
}): string {
  const folder = join(packageDirectory(input.workspace, input.key), input.relPath.slice(2));
  const file = readdirSync(folder, { recursive: true, withFileTypes: true }).find((each) => each.isFile());
  assert.ok(file, `${input.key} ${input.relPath} holds a file`);
  return join(file.parentPath, file.name);
}

/** check --rule `ruleId` on a copy of the real tree with its vendored copies, after `mutate`. */
async function checkVendoring(
  ruleId: string,
  mutate: (workspace: string) => void = () => {},
): Promise<CheckRuleResult> {
  const copy = copyRealTree();
  try {
    copyVendoredCopies(copy.workspace);
    cpSync(join(SOURCE_WORKSPACE, 'fhevm-npm', 'schemas'), join(copy.workspace, 'fhevm-npm', 'schemas'), {
      recursive: true,
    });
    mutate(copy.workspace);
    return await checkRule({ workspaceRoot: copy.workspace, ruleId });
  } finally {
    copy.cleanup();
  }
}

test('VENDR-02 has no finding on a copy of the real tree with its vendored copies; its prompt leaves it not decided', async () => {
  assert.deepEqual(await checkVendoring('VENDR-02'), {
    findings: [],
    undecided: [
      'VENDR-02.3 is not decided by a script: run the prompt fhevm-npm/rules/vendoring/checks/VENDR-02.3.prompt.md',
    ],
    exitCode: 2,
  });
});

for (const [subRule, key, relPath] of [
  ['VENDR-02.1', './hardhat/v3/plugin/pkg', './src/internal/vendored'],
  ['VENDR-02.2', './host-contracts-cleartext/v14', './internal/zama-config'],
] as const) {
  test(`${subRule}: a copy of ${key} ${relPath} edited by hand fails check --rule VENDR-02`, async () => {
    const result = await checkVendoring('VENDR-02', (workspace: string) => {
      const file = firstCopiedFile({ workspace, key, relPath });
      writeFileSync(file, `${readFileSync(file, 'utf8')}// edited by hand\n`);
    });

    assert.ok(
      result.findings.some((line: string) => line.startsWith(`${subRule} `)),
      describe(result),
    );
    assert.ok(
      result.findings.every((line: string) => line.startsWith('VENDR-02.')),
      describe(result),
    );
    assert.equal(result.exitCode, 1, describe(result));
  });
}

const V14 = './host-contracts-cleartext/v14';
const V14_PAYLOAD = './host-contracts-cleartext/v14/pkg';

/** The `i`-th element of `vendored` of `key`, in a parsed manifest. */
function vendoredElement(manifest: JsonObject, key: string, index: number): JsonObject {
  return (manifestEntry({ manifest, key })['vendored'] as JsonObject[])[index] as JsonObject;
}

/** One mutant of a vendoring sub-rule: what it edits, in a copy of the real tree with its copies. */
const VENDORING_MUTANTS: readonly {
  readonly name: string;
  readonly subRule: string;
  readonly apply: (workspace: string) => void;
}[] = [
  {
    name: 'a pinned copy that renames a file (the loader and the schema reject it)',
    subRule: 'VENDR-01.1',
    apply: (workspace) =>
      editManifest({
        workspace,
        edit: (manifest) => {
          vendoredElement(manifest, V14, 0)['renamed'] = { 'A.sol': 'B.sol' };
        },
      }),
  },
  {
    name: 'a pinned copy that lists files (the schema rejects it)',
    subRule: 'VENDR-01.1',
    apply: (workspace) =>
      editManifest({
        workspace,
        edit: (manifest) => {
          vendoredElement(manifest, V14, 0)['files'] = ['ZamaConfig.sol'];
        },
      }),
  },
  {
    name: 'a local copy that renames a file to its own name (the loader alone rejects it)',
    subRule: 'VENDR-01.1',
    apply: (workspace) =>
      editManifest({
        workspace,
        edit: (manifest) => {
          const element = vendoredElement(manifest, './hardhat/v3/plugin/pkg', 0);
          const file = (element['files'] as string[])[0] as string;
          element['renamed'] = { [file]: file };
        },
      }),
  },
  {
    name: 'two local copies with two sources',
    subRule: 'VENDR-01.2',
    apply: (workspace) =>
      editManifest({
        workspace,
        edit: (manifest) => {
          vendoredElement(manifest, './hardhat/v3/plugin/pkg', 0)['source'] = './common-vendored/other';
        },
      }),
  },
  {
    name: 'a pinned copy without a digest',
    subRule: 'VENDR-01.3',
    apply: (workspace) =>
      editManifest({
        workspace,
        edit: (manifest) => {
          delete (vendoredElement(manifest, V14, 0)['source'] as JsonObject)['digest'];
        },
      }),
  },
  {
    name: 'a vendoredFrom whose tag is not the tag of its pin',
    subRule: 'VENDR-01.4',
    apply: (workspace) =>
      editPackageJson({
        workspace,
        key: V14,
        edit: (packageJson) => {
          ((packageJson['fhevm'] as JsonObject)['vendoredFrom'] as JsonObject)['tag'] = 'v0.0.0';
        },
      }),
  },
  {
    name: 'two pins of one generation from one repository at two commits',
    subRule: 'VENDR-01.5',
    apply: (workspace) =>
      editManifest({
        workspace,
        edit: (manifest) => {
          (vendoredElement(manifest, V14_PAYLOAD, 0)['source'] as JsonObject)['commit'] = 'f'.repeat(40);
        },
      }),
  },
  {
    name: 'an owner of a copy without check:vendored-origin',
    subRule: 'VENDR-01.6',
    apply: (workspace) =>
      editPackageJson({
        workspace,
        key: V14,
        edit: (packageJson) => {
          delete (packageJson['scripts'] as JsonObject)['check:vendored-origin'];
        },
      }),
  },
];

test('VENDR-01 has no finding on a copy of the real tree with its vendored copies; its prompt leaves it not decided', async () => {
  assert.deepEqual(await checkVendoring('VENDR-01'), {
    findings: [],
    undecided: [
      'VENDR-01.7 is not decided by a script: run the prompt fhevm-npm/rules/vendoring/checks/VENDR-01.7.prompt.md',
    ],
    exitCode: 2,
  });
});

for (const mutant of VENDORING_MUTANTS) {
  test(`${mutant.subRule}: ${mutant.name} fails check --rule VENDR-01`, async () => {
    const result = await checkVendoring('VENDR-01', mutant.apply);

    assert.ok(
      result.findings.some((line: string) => line.startsWith(`${mutant.subRule} `)),
      describe(result),
    );
    assert.ok(
      result.findings.every((line: string) => line.startsWith('VENDR-01.')),
      describe(result),
    );
    assert.equal(result.exitCode, 1, describe(result));
  });
}

test('VENDR-01: without the schema of npm-manifest.json, .1 and .3 are not decided, never passed', async () => {
  const result = await checkVendoring('VENDR-01', (workspace: string) =>
    rmSync(join(workspace, 'fhevm-npm', 'schemas'), { recursive: true, force: true }),
  );

  assert.deepEqual(result.findings, [], describe(result));
  assert.match(result.undecided.join('\n'), /the schema of npm-manifest\.json could not be applied/, describe(result));
  assert.equal(result.exitCode, 2, describe(result));
});

test('A3: a rule is still decided when the manifest does not load', async () => {
  const copy = copyRealTree();
  try {
    editManifest({
      workspace: copy.workspace,
      edit: (manifest: JsonObject) => {
        manifestEntry({
          manifest: manifest,
          key: SHARED_HELPER,
        })['memberOf'] = CLUSTER_ROOT;
      },
    });

    const names = await checkRule({
      workspaceRoot: copy.workspace,
      ruleId: 'TOPOR-04',
    });
    assert.deepEqual(names.findings, [], describe(names));
    assert.equal(names.exitCode, 0, describe(names));

    editPackageJson({
      workspace: copy.workspace,
      key: SHARED_HELPER,
      edit: (packageJson: JsonObject) => {
        packageJson['version'] = '1.0.0';
      },
    });
    const broken = await checkRule({
      workspaceRoot: copy.workspace,
      ruleId: 'TOPOR-04',
    });
    assert.ok(
      broken.findings.some((line: string) => line.startsWith('TOPOR-04.3 ')),
      describe(broken),
    );
    assert.equal(broken.exitCode, 1, describe(broken));
  } finally {
    copy.cleanup();
  }
});

test('a manifest that is not JSON leaves every rule undecided: exit 2 with the reason', async () => {
  const copy = copyRealTree();
  try {
    writeFileSync(join(copy.workspace, 'npm-manifest.json'), '{ not json');

    const result = await checkRule({
      workspaceRoot: copy.workspace,
      ruleId: 'TOPOR-03',
    });

    assert.deepEqual(result.findings, []);
    assert.equal(result.undecided.length, 1);
    assert.equal(result.exitCode, 2);
  } finally {
    copy.cleanup();
  }
});

test('TOPOR-06: check --rule decides it on the real tree, and holds', async () => {
  assert.deepEqual(await checkRule({ workspaceRoot: SOURCE_WORKSPACE, ruleId: 'TOPOR-06' }), {
    findings: [],
    undecided: [],
    exitCode: 0,
  });
});

test('TOPOR-06: a root without the code of fhevm-npm is not decided, never passed', async () => {
  const copy = copyRealTree();
  try {
    const result = await checkRule({ workspaceRoot: copy.workspace, ruleId: 'TOPOR-06' });

    assert.equal(result.exitCode, 2);
    assert.match(result.undecided[0] ?? '', /the checks of TOPOR-06 could not run/);
  } finally {
    copy.cleanup();
  }
});

test('DISTR-01: a schema finding on distribution, consumerTests or previous is not reported under TOPOR-02.1', async () => {
  const copy = copyRealTree();
  try {
    const schema = join('fhevm-npm', 'schemas', 'npm-manifest.schema.json');
    mkdirSync(dirname(join(copy.workspace, schema)), { recursive: true });
    cpSync(join(SOURCE_WORKSPACE, schema), join(copy.workspace, schema));
    editManifest({
      workspace: copy.workspace,
      edit: (manifest: JsonObject) => {
        (distributionOf({ manifest, key: OTHER_PAYLOAD })['npm'] as JsonObject)['since'] = '0.13.0-rc.1';
        previousOrigin(manifest)['pin'] = { commit: 'd62b626' };
        manifestEntry({ manifest, key: SHARED_HELPER })['distribution'] = { npm: { release: 'none' } };
      },
    });

    const result = await checkRule({ workspaceRoot: copy.workspace, ruleId: 'TOPOR-02' });

    assert.deepEqual(
      result.findings.filter((line: string) =>
        /\.(distribution|consumerTests|previous)\b|only a published payload has a distribution/.test(line),
      ),
      [],
      describe(result),
    );
    // TOPOR-02 ran: the lines are left out, not the check.
    assert.ok(!result.undecided.some((reason: string) => reason.includes('could not run')), describe(result));
  } finally {
    copy.cleanup();
  }
});

test('DISTR-06: check --rule decides it on the real tree, and holds', async () => {
  const result = await checkRule({ workspaceRoot: SOURCE_WORKSPACE, ruleId: 'DISTR-06' });
  assert.deepEqual(result, { findings: [], undecided: [], exitCode: 0 }, describe(result));
});

test('DISTR-06: a workflow job that writes to npmjs.com without the guard is a DISTR-06.1 finding; no workflows, not decided', async () => {
  const copy = copyRealTree();
  try {
    assert.equal((await checkRule({ workspaceRoot: copy.workspace, ruleId: 'DISTR-06' })).exitCode, 2);
    const workflow = join(copy.workspace, '.github', 'workflows', 'rogue.yml');
    mkdirSync(dirname(workflow), { recursive: true });
    writeFileSync(
      workflow,
      'jobs:\n  ship:\n    runs-on: ubuntu-latest\n    steps:\n      - name: Publish\n        run: npm publish x.tgz\n',
    );
    const result = await checkRule({ workspaceRoot: copy.workspace, ruleId: 'DISTR-06' });
    assert.equal(result.exitCode, 1, describe(result));
    assert.match(
      result.findings[0] ?? '',
      /^DISTR-06\.1 \.github\/workflows\/rogue\.yml: job ship writes to npmjs\.com/,
    );
  } finally {
    copy.cleanup();
  }
});

test('DISTR-07: check --rule decides it on the real tree, and holds; a tree with no Git history is not decided', async () => {
  const result = await checkRule({ workspaceRoot: SOURCE_WORKSPACE, ruleId: 'DISTR-07' });
  assert.deepEqual(result, { findings: [], undecided: [], exitCode: 0 }, describe(result));
  const copy = copyRealTree();
  try {
    const unread = await checkRule({ workspaceRoot: copy.workspace, ruleId: 'DISTR-07' });
    assert.equal(unread.exitCode, 2, describe(unread));
    assert.match(unread.undecided[0] ?? '', /^\.\/foundry\/forge-fhevm-std\/pkg: /);
  } finally {
    copy.cleanup();
  }
});

test('TOPOR-02: check --rule decides it on the real tree, and waits only for the TOPOR-02.2 prompt', async () => {
  assert.deepEqual(await checkRule({ workspaceRoot: SOURCE_WORKSPACE, ruleId: 'TOPOR-02' }), {
    findings: [],
    undecided: [
      'TOPOR-02.2 is not decided by a script: run the prompt fhevm-npm/rules/topology/checks/TOPOR-02.2.prompt.md',
    ],
    exitCode: 2,
  });
});

test('B0: a rule of another book with no check is not decided, and names its issues', async () => {
  const books = fixtureBooks();
  try {
    const result = await checkRule({ workspaceRoot: SOURCE_WORKSPACE, ruleId: 'ZZR-01', books: books.books });

    assert.deepEqual(result.findings, [], describe(result));
    assert.equal(result.exitCode, 2, describe(result));
    assert.deepEqual(result.undecided, ['ZZR-01 has no check that check --rule runs yet; its issues: ZZI-01, ZZI-02']);
  } finally {
    books.cleanup();
  }
});

test('B0: a CEL rule of another book decides its rule, each finding under its sub-rule', async () => {
  const books = fixtureBooks();
  const copy = copyRealTree();
  try {
    addCelRule({ workspace: copy.workspace, id: 'ZZR-01.1', expr: `['${SHARED_HELPER}']` });

    const result = await checkRule({ workspaceRoot: copy.workspace, ruleId: 'ZZR-01', books: books.books });

    assert.deepEqual(result.findings, [`ZZR-01.1 ${SHARED_HELPER}: a mutant finding`], describe(result));
    assert.equal(result.exitCode, 1, describe(result));
  } finally {
    copy.cleanup();
    books.cleanup();
  }
});

test('B0: a CEL rule named by its rule ID, with no sub-rule, decides that rule', async () => {
  const books = fixtureBooks();
  const copy = copyRealTree();
  try {
    addCelRule({ workspace: copy.workspace, id: 'NR-01', expr: `['${SHARED_HELPER}']` });
    const broken = await checkRule({ workspaceRoot: copy.workspace, ruleId: 'NR-01' });
    assert.deepEqual(broken.findings, [`NR-01 ${SHARED_HELPER}: a mutant finding`], describe(broken));
    assert.equal(broken.exitCode, 1, describe(broken));

    addCelRule({ workspace: copy.workspace, id: 'ZZR-02', expr: '[]' });
    const holds = await checkRule({ workspaceRoot: copy.workspace, ruleId: 'ZZR-02', books: books.books });
    assert.deepEqual(holds, { findings: [], undecided: [], exitCode: 0 });
  } finally {
    copy.cleanup();
    books.cleanup();
  }
});

test('B0: a rule of the book whose prefix is empty, as R-01, is a rule ID', async () => {
  const result = await checkRule({ workspaceRoot: SOURCE_WORKSPACE, ruleId: 'R-01' });

  assert.equal(result.exitCode, 2, describe(result));
  assert.match(result.undecided[0] ?? '', /^R-01 has no check that check --rule runs yet/);
});

test('an unknown ID exits 2 with the reason', async () => {
  for (const ruleId of ['TOPOR-99', 'TOPOR-05.6', 'NR-03', 'ZZZR-01', 'TOPOD-01']) {
    const result = await checkRule({
      workspaceRoot: SOURCE_WORKSPACE,
      ruleId,
    });

    assert.deepEqual(result.findings, [], ruleId);
    assert.equal(result.undecided.length, 1, ruleId);
    assert.equal(result.exitCode, 2, ruleId);
  }
});

test('the CLI runs check --rule: lines on stdout, exit 1 on a finding', () => {
  const copy = copyRealTree();
  try {
    editPackageJson({
      workspace: copy.workspace,
      key: SHARED_HELPER,
      edit: (packageJson: JsonObject) => {
        packageJson['version'] = '1.0.0';
      },
    });

    let status = 0;
    let stdout = '';
    try {
      execFileSync(
        process.execPath,
        [join(SOURCE_WORKSPACE, 'fhevm-npm', 'fhevm-npm.ts'), 'check', '--rule', 'TOPOR-04', '--root', copy.workspace],
        {
          encoding: 'utf8',
          stdio: 'pipe',
        },
      );
    } catch (error) {
      const failure = error as {
        readonly status: number;
        readonly stdout: string;
      };
      status = failure.status;
      stdout = failure.stdout;
    }

    assert.equal(status, 1);
    assert.match(stdout, /^TOPOR-04\.3 \.\/common: /m);
  } finally {
    copy.cleanup();
  }
});

/**
 * Copies the real manifest and the package.json of each of its entries into a new git repository.
 */
function copyRealTree(): RealTreeCopy {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-check-rule-'));
  execFileSync('git', ['init', '--quiet', workspace]);

  cpSync(join(SOURCE_WORKSPACE, 'npm-manifest.json'), join(workspace, 'npm-manifest.json'));
  for (const key of Object.keys(SOURCE_MANIFEST['packages'] as JsonObject)) {
    const target = join(packageDirectory(workspace, key), 'package.json');
    mkdirSync(dirname(target), { recursive: true });
    cpSync(join(packageDirectory(SOURCE_WORKSPACE, key), 'package.json'), target);
  }
  // TOPOR-01.5: every declared generated path exists.
  for (const [key, entry] of Object.entries(SOURCE_MANIFEST['packages'] as JsonObject)) {
    for (const element of ((entry as JsonObject)['generated'] ?? []) as JsonObject[]) {
      const relPath = String(element['relPath']).slice(2);
      cpSync(join(packageDirectory(SOURCE_WORKSPACE, key), relPath), join(packageDirectory(workspace, key), relPath), {
        recursive: true,
      });
    }
  }

  // check --rule runs the CEL rules of the rule too: their index and every rule book's .cel files.
  cpSync(join(SOURCE_WORKSPACE, CEL_RULES_FILE), join(workspace, CEL_RULES_FILE));
  for (const rulesRoot of ['rules', join('fhevm-npm', 'rules')]) {
    const absRoot = join(SOURCE_WORKSPACE, rulesRoot);
    if (!existsSync(absRoot)) continue;
    for (const book of readdirSync(absRoot)) {
      const checks = join(absRoot, book, 'checks');
      if (!existsSync(checks)) continue;
      for (const file of readdirSync(checks).filter((name) => name.endsWith('.cel'))) {
        mkdirSync(join(workspace, rulesRoot, book, 'checks'), { recursive: true });
        cpSync(join(checks, file), join(workspace, rulesRoot, book, 'checks', file));
      }
    }
  }

  return {
    workspace,
    cleanup: () => rmSync(workspace, { recursive: true, force: true }),
  };
}

function describe(result: CheckRuleResult): string {
  return JSON.stringify(result, undefined, 2);
}

function manifestEntry(input: ManifestEntryInput): JsonObject {
  return (input.manifest['packages'] as JsonObject)[input.key] as JsonObject;
}

function distributionOf(input: ManifestEntryInput): JsonObject {
  return manifestEntry(input)['distribution'] as JsonObject;
}

/** The origin of the first family's previous generation. */
function previousOrigin(manifest: JsonObject): JsonObject {
  const family = Object.values(manifest['generations'] as JsonObject)[0] as JsonObject;
  return (family['previous'] as JsonObject)['origin'] as JsonObject;
}

function consumerTests(input: ManifestEntryInput): JsonObject {
  return manifestEntry(input)['consumerTests'] as JsonObject;
}

function readPackageJson(input: PackageJsonInput): JsonObject {
  const file = join(packageDirectory(input.workspace, input.key), 'package.json');

  return JSON.parse(readFileSync(file, 'utf8')) as JsonObject;
}

function writeJson(input: WriteJsonInput): void {
  mkdirSync(dirname(input.file), {
    recursive: true,
  });

  writeFileSync(input.file, `${JSON.stringify(input.value, undefined, 2)}\n`);
}

function editJson(input: EditJsonInput): void {
  const value = JSON.parse(readFileSync(input.file, 'utf8')) as JsonObject;
  input.edit(value);

  writeJson({
    file: input.file,
    value,
  });
}

function editManifest(input: EditManifestInput): void {
  editJson({
    file: join(input.workspace, 'npm-manifest.json'),
    edit: input.edit,
  });
}

function editPackageJson(input: EditPackageJsonInput): void {
  editJson({
    file: join(packageDirectory(input.workspace, input.key), 'package.json'),
    edit: input.edit,
  });
}

/** A rules book of its own, prefix ZZ, beside the real kinds: ZZR-01 lists two issues, ZZR-02 none. */
function fixtureBooks(): { readonly books: RuleBooks; readonly cleanup: () => void } {
  const rulesRoot = mkdtempSync(join(tmpdir(), 'fhevm-npm-check-rule-books-'));
  const book = join(rulesRoot, 'zz', 'rules');
  mkdirSync(join(book, 'entries'), { recursive: true });
  writeFileSync(join(book, 'README.md'), '---\nkind: rules\nprefix: ZZ\n---\n\n# ZZ rules\n');
  const entry = (id: string, issues: string) =>
    `---\nid: ${id}\ntag: GAP\nshort: A rule of the fixture.\nparams:\n  - 'root (dir, default .): The root.'\n${issues}---\n\n## Rule\n\n**${id}.1** A sub-rule.\n`;
  writeFileSync(join(book, 'entries', 'ZZR-01.md'), entry('ZZR-01', 'issues:\n  - ZZI-01\n  - ZZI-02\n'));
  writeFileSync(join(book, 'entries', 'ZZR-02.md'), entry('ZZR-02', ''));

  return {
    books: { rulesRoot, kindsRoot: join(SOURCE_WORKSPACE, '.claude', 'skills') },
    cleanup: () => rmSync(rulesRoot, { recursive: true, force: true }),
  };
}

/** Adds one CEL rule, with the message "a mutant finding", to the index and to rules/fixture/checks/ of a copy. */
function addCelRule(input: { readonly workspace: string; readonly id: string; readonly expr: string }): void {
  editJson({
    file: join(input.workspace, CEL_RULES_FILE),
    edit: (index: JsonObject) => {
      (index['rules'] as JsonObject[]).push({ id: input.id, message: 'a mutant finding' });
    },
  });
  mkdirSync(join(input.workspace, 'rules', 'fixture', 'checks'), { recursive: true });
  writeFileSync(join(input.workspace, 'rules', 'fixture', 'checks', `${input.id}.cel`), `${input.expr}\n`);
}

test('VERSR-01 to VERSR-04: check --rule decides each on the real tree with no finding; only prompts and --pack stay', async () => {
  for (const ruleId of ['VERSR-01', 'VERSR-02', 'VERSR-03', 'VERSR-04']) {
    const result = await checkRule({ workspaceRoot: SOURCE_WORKSPACE, ruleId });
    assert.deepEqual(result.findings, [], `${ruleId}: ${describe(result)}`);
    assert.ok(
      result.undecided.every((reason) =>
        /is not decided by a script: run the prompt|run check --rule VERSR-03 --pack/.test(reason),
      ),
      `${ruleId}: ${describe(result)}`,
    );
    assert.equal(result.exitCode, ruleId === 'VERSR-01' ? 0 : 2, `${ruleId}: ${describe(result)}`);
  }
});

test('a rule ID takes two or three digits and an optional letter: NR-110 and NR-113 are rule IDs', async () => {
  for (const ruleId of ['NR-110', 'NR-113']) {
    const result = await checkRule({ workspaceRoot: SOURCE_WORKSPACE, ruleId });
    assert.ok(
      result.undecided.every((reason) => !/is not the ID of a rule/.test(reason)),
      `${ruleId}: ${describe(result)}`,
    );
  }
  for (const ruleId of ['NR-4', 'NR-1100', 'NR-110A', 'TOPOR-05.1']) {
    const result = await checkRule({ workspaceRoot: SOURCE_WORKSPACE, ruleId });
    assert.deepEqual(result.undecided, [`'${ruleId}' is not the ID of a rule, such as TOPOR-05 or R-01`], ruleId);
    assert.equal(result.exitCode, 2, ruleId);
  }
});

////////////////////////////////////////////////////////////////////////////////
// check --rule <ID> --json: the reply of the rule-book preamble
////////////////////////////////////////////////////////////////////////////////

test('--json: a topology rule that holds replies "holds" with no item, exit 0', async () => {
  const copy = copyRealTree();
  try {
    const outcome = await checkRuleReply({
      workspaceRoot: copy.workspace,
      ruleId: 'TOPOR-01',
    });

    assert.deepEqual(outcome, {
      reply: {
        rule: 'TOPOR-01',
        result: 'holds',
        items: [],
      },
      exitCode: 0,
    });
  } finally {
    copy.cleanup();
  }
});

test('--json: a broken topology rule replies "broken", each finding a "fix" item under its sub-rule, exit 1', async () => {
  const copy = copyRealTree();
  try {
    writeJson({
      file: join(copy.workspace, 'extra', 'package.json'),
      value: {},
    });

    const outcome = await checkRuleReply({
      workspaceRoot: copy.workspace,
      ruleId: 'TOPOR-01',
    });
    const text = JSON.stringify(outcome, undefined, 2);

    assert.ok('reply' in outcome, text);
    assert.equal(outcome.reply.rule, 'TOPOR-01', text);
    assert.equal(outcome.reply.result, 'broken', text);
    assert.equal(outcome.exitCode, 1, text);
    assert.ok(
      outcome.reply.items.some((item: CheckItem) => item.subRule === 'TOPOR-01.2'),
      text,
    );
    for (const item of outcome.reply.items) {
      assert.equal(item.action, 'fix', text);
      assert.match(item.subRule ?? '', /^TOPOR-01\.\d+$/, text);
      assert.ok(item.text.length > 0, text);
    }
    // No how-to lists TOPOR-01.2 in its fixes: the item carries no howtos key at all.
    for (const item of outcome.reply.items.filter((candidate: CheckItem) => candidate.subRule === 'TOPOR-01.2')) {
      assert.equal('howtos' in item, false, text);
    }
  } finally {
    copy.cleanup();
  }
});

test('--json: a topology rule that is not decided replies "undecided", each reason a "report" item, exit 2', async () => {
  const copy = copyRealTree();
  try {
    writeFileSync(join(copy.workspace, 'npm-manifest.json'), '{ not json');

    const outcome = await checkRuleReply({
      workspaceRoot: copy.workspace,
      ruleId: 'TOPOR-03',
    });
    const text = JSON.stringify(outcome, undefined, 2);

    assert.ok('reply' in outcome, text);
    assert.equal(outcome.reply.result, 'undecided', text);
    assert.equal(outcome.reply.items.length, 1, text);
    assert.equal(outcome.reply.items[0]?.action, 'report', text);
    assert.match(outcome.reply.items[0]?.text ?? '', /npm-manifest\.json cannot be read as JSON/, text);
    assert.equal(outcome.exitCode, 2, text);
  } finally {
    copy.cleanup();
  }
});

test('--json: a rule of another book replies one "stop" item, exit 2', async () => {
  for (const ruleId of ['NR-07', 'R-01']) {
    const outcome = await checkRuleReply({
      workspaceRoot: SOURCE_WORKSPACE,
      ruleId,
    });
    const shown = JSON.stringify(outcome, undefined, 2);

    assert.ok('reply' in outcome, shown);
    assert.equal(outcome.reply.rule, ruleId, shown);
    assert.equal(outcome.reply.result, 'undecided', shown);
    assert.equal(outcome.reply.items.length, 1, shown);
    assert.equal(outcome.reply.items[0]?.action, 'stop', shown);
    assert.ok(
      outcome.reply.items[0]?.text.startsWith(`--json covers the rules of the ${jsonBooksPhrase()} books only`),
      shown,
    );
    assert.equal(outcome.exitCode, 2, shown);
  }
});

test('--json: an ID that names no rule is a usage error: no JSON on stdout, the reason on stderr, exit 2', async (t) => {
  const cases: readonly { readonly ruleId: string; readonly error: string }[] = [
    { ruleId: 'TOPOR-01.2', error: "error: 'TOPOR-01.2' is a sub-rule ID: pass its rule ID, TOPOR-01" },
    { ruleId: 'TOPOR-99', error: 'error: TOPOR-99 has no entry' },
    { ruleId: 'foo', error: "error: 'foo' is not the ID of a rule, such as TOPOR-01" },
  ];

  for (const { ruleId, error } of cases) {
    const out: string[] = [];
    const err: string[] = [];
    t.mock.method(console, 'log', (line: string) => out.push(line));
    t.mock.method(console, 'error', (line: string) => err.push(line));

    const exitCode = await checkRuleCommand({
      workspaceRoot: SOURCE_WORKSPACE,
      ruleId,
      json: true,
    });

    t.mock.restoreAll();
    assert.deepEqual(out, [], ruleId);
    assert.equal(err.length, 1, ruleId);
    assert.ok(err[0]?.startsWith(error), `${ruleId}: ${err[0]}`);
    assert.equal(exitCode, 2, ruleId);
  }
});

test('--json: the command prints exactly one JSON object on stdout and nothing on stderr', async (t) => {
  const out: string[] = [];
  const err: string[] = [];
  t.mock.method(console, 'log', (line: string) => out.push(line));
  t.mock.method(console, 'error', (line: string) => err.push(line));

  const exitCode = await checkRuleCommand({
    workspaceRoot: SOURCE_WORKSPACE,
    ruleId: 'R-01',
    json: true,
  });

  t.mock.restoreAll();
  assert.equal(out.length, 1, out.join('\n'));
  assert.deepEqual(err, []);
  assert.deepEqual(JSON.parse(out[0] ?? ''), {
    rule: 'R-01',
    result: 'undecided',
    items: [
      {
        action: 'stop',
        text:
          `--json covers the rules of the ${jsonBooksPhrase()} books only, such as ${jsonBooksExamples()}; ` +
          "'R-01' is not one of them",
      },
    ],
  });
  assert.equal(exitCode, 2);
});

test('--json: a TOPOR-02 finding keeps its whole place, even when a key holds ": "', async () => {
  const copy = copyRealTree();
  try {
    const schema = join('fhevm-npm', 'schemas', 'npm-manifest.schema.json');
    mkdirSync(dirname(join(copy.workspace, schema)), { recursive: true });
    cpSync(join(SOURCE_WORKSPACE, schema), join(copy.workspace, schema));
    editManifest({
      workspace: copy.workspace,
      edit: (manifest: JsonObject) => {
        (manifest['packages'] as JsonObject)['./a: b'] = manifestEntry({ manifest, key: SHARED_HELPER });
      },
    });

    const outcome = await checkRuleReply({ workspaceRoot: copy.workspace, ruleId: 'TOPOR-02' });
    const text = JSON.stringify(outcome, undefined, 2);

    assert.ok('reply' in outcome, text);
    assert.equal(outcome.reply.result, 'broken', text);
    const onKey = outcome.reply.items.filter((item: CheckItem) => text.includes('a: b') && item.place?.includes('./a'));
    assert.ok(onKey.length > 0, text);
    for (const item of onKey) {
      assert.match(item.place ?? '', /\.\/a: b/, text);
      assert.match(item.subRule ?? '', /^TOPOR-02\.\d+$/, text);
    }
  } finally {
    copy.cleanup();
  }
});

test('--json: the vendoring rules get a reply of their own, not a "stop" item', async () => {
  for (const ruleId of ['VENDR-01', 'VENDR-02', 'VENDR-03']) {
    const outcome = await checkRuleReply({ workspaceRoot: SOURCE_WORKSPACE, ruleId });
    const text = JSON.stringify(outcome, undefined, 2);

    assert.ok('reply' in outcome, text);
    assert.equal(outcome.reply.rule, ruleId, text);
    assert.ok(
      outcome.reply.items.every((item: CheckItem) => item.action !== 'stop'),
      text,
    );
  }
});

test('--json: a broken vendoring rule replies "broken", each finding a "fix" item under its sub-rule', async () => {
  const copy = copyRealTree();
  try {
    copyVendoredCopies(copy.workspace);
    cpSync(join(SOURCE_WORKSPACE, 'fhevm-npm', 'schemas'), join(copy.workspace, 'fhevm-npm', 'schemas'), {
      recursive: true,
    });
    const file = firstCopiedFile({
      workspace: copy.workspace,
      key: './hardhat/v3/plugin/pkg',
      relPath: './src/internal/vendored',
    });
    writeFileSync(file, `${readFileSync(file, 'utf8')}// edited by hand\n`);

    const outcome = await checkRuleReply({ workspaceRoot: copy.workspace, ruleId: 'VENDR-02' });
    const text = JSON.stringify(outcome, undefined, 2);

    assert.ok('reply' in outcome, text);
    assert.equal(outcome.reply.result, 'broken', text);
    // Beside the "fix" items, VENDR-02.3 keeps its "prompt" item: no script decides it.
    const fixes = outcome.reply.items.filter((item: CheckItem) => item.action === 'fix');
    assert.ok(fixes.length > 0, text);
    for (const item of fixes) assert.match(item.subRule ?? '', /^VENDR-02\.\d+$/, text);
    assert.deepEqual(
      outcome.reply.items
        .filter((item: CheckItem) => item.action !== 'fix')
        .map((item: CheckItem) => [item.action, item.subRule]),
      [['prompt', 'VENDR-02.3']],
      text,
    );
    assert.equal(outcome.exitCode, 1, text);
  } finally {
    copy.cleanup();
  }
});

// The distribution book. DISTR-08 to DISTR-12 read the destinations over the network: no test here runs them.

test('--json: DISTR-01 to DISTR-07 get a reply of their own, and hold on the real tree', async () => {
  for (const ruleId of ['DISTR-01', 'DISTR-02', 'DISTR-03', 'DISTR-04', 'DISTR-05', 'DISTR-06', 'DISTR-07']) {
    const outcome = await checkRuleReply({ workspaceRoot: SOURCE_WORKSPACE, ruleId });
    const text = JSON.stringify(outcome, undefined, 2);

    assert.ok('reply' in outcome, text);
    assert.deepEqual(outcome.reply, { rule: ruleId, result: 'holds', items: [] }, text);
    assert.equal(outcome.exitCode, 0, text);
  }
});

test('--json: a publish job without the guard is a DISTR-06.1 "fix" item, with the how-to that fixes it', async () => {
  const copy = copyRealTree();
  try {
    const workflow = join(copy.workspace, '.github', 'workflows', 'rogue.yml');
    mkdirSync(dirname(workflow), { recursive: true });
    writeFileSync(
      workflow,
      'jobs:\n  ship:\n    runs-on: ubuntu-latest\n    steps:\n      - name: Publish\n        run: npm publish x.tgz\n',
    );

    const outcome = await checkRuleReply({ workspaceRoot: copy.workspace, ruleId: 'DISTR-06' });
    const text = JSON.stringify(outcome, undefined, 2);

    assert.ok('reply' in outcome, text);
    assert.equal(outcome.reply.result, 'broken', text);
    const fixes = outcome.reply.items.filter((item: CheckItem) => item.action === 'fix');
    assert.equal(fixes.length, 1, text);
    assert.equal(fixes[0]?.subRule, 'DISTR-06.1', text);
    assert.match(fixes[0]?.text ?? '', /job ship writes to npmjs\.com/, text);
    assert.deepEqual(fixes[0]?.howtos, ['DISTH-02'], text);
    assert.equal(outcome.exitCode, 1, text);
  } finally {
    copy.cleanup();
  }
});

test('--json: two entries on one Git repository are a DISTR-04.1 "fix" item, from its CEL rule', async () => {
  const copy = copyRealTree();
  try {
    editManifest({
      workspace: copy.workspace,
      edit: (manifest: JsonObject) => {
        const template = distributionOf({ manifest, key: './hardhat/v3/fhevm-hardhat-template/pkg' });
        (template['git'] as JsonObject)['repository'] = 'https://github.com/zama-ai/fhevm-forge.git';
      },
    });

    const outcome = await checkRuleReply({ workspaceRoot: copy.workspace, ruleId: 'DISTR-04' });
    const text = JSON.stringify(outcome, undefined, 2);

    assert.ok('reply' in outcome, text);
    assert.equal(outcome.reply.result, 'broken', text);
    assert.ok(outcome.reply.items.length > 0, text);
    for (const item of outcome.reply.items) {
      assert.equal(item.action, 'fix', text);
      assert.equal(item.subRule, 'DISTR-04.1', text);
    }
    assert.equal(outcome.exitCode, 1, text);
  } finally {
    copy.cleanup();
  }
});
