import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import {
  decideVersr01,
  decideVersr02,
  decideVersr03,
  decideVersr04,
  renderedRangeFindings,
} from '../base/checks/versioning-rules.ts';
import { packageDirectory } from '../base/paths.ts';
import { checkRule, checkRuleReply } from '../commands/check-rule.ts';
import { HH_V2_CONSTANTS_FILE } from '../commands/sync-hh-v2-constants.ts';
import { type NpmManifest, loadNpmManifest } from '../manifest.ts';
import { loadedPackage, NPM_DISTRIBUTION } from './helpers.ts';

const SOURCE_WORKSPACE = join(import.meta.dirname, '..', '..', '..');
const SOURCE_MANIFEST = loadNpmManifest(join(SOURCE_WORKSPACE, 'npm-manifest.json'));
const PLUGIN_V3 = './hardhat/v3/plugin/pkg';
const TEMPLATE = './hardhat/v3/fhevm-hardhat-template/pkg';

/**
 * A git repository holding what the Versioning rules read, copied from the real tree: the manifest, versions.json,
 * each entry's package.json and package-lock.json, the generated paths, and the Hardhat 2 constants. No tag.
 */
function copyVersioningTree(): string {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-versioning-'));
  execFileSync('git', ['init', '--quiet', workspace]);
  const copy = (relPath: string) => {
    const source = join(SOURCE_WORKSPACE, relPath);
    if (!existsSync(source)) return;
    mkdirSync(dirname(join(workspace, relPath)), { recursive: true });
    cpSync(source, join(workspace, relPath), { recursive: true });
  };
  for (const file of ['npm-manifest.json', 'versions.json', HH_V2_CONSTANTS_FILE]) copy(file);
  for (const [key, entry] of Object.entries(SOURCE_MANIFEST.packages)) {
    const folder = key === '.' ? '' : key.slice(2);
    for (const file of ['package.json', 'package-lock.json']) copy(join(folder, file));
    for (const element of entry.generated ?? []) copy(join(folder, element.relPath.slice(2)));
  }
  return workspace;
}

const manifestOf = (workspace: string): NpmManifest => loadNpmManifest(join(workspace, 'npm-manifest.json'));
const lines = (decision: { readonly violations: readonly { subRule?: string; packageKey: string }[] }) =>
  decision.violations.map((violation) => `${violation.subRule ?? '?'} ${violation.packageKey}`).sort();
const git = (workspace: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: workspace, encoding: 'utf8' });

function editJson(file: string, edit: (value: Record<string, unknown>) => void): void {
  const value = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  edit(value);
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

/** The reason that leaves the tarballs of VERSR-03.1 not decided when `check --rule VERSR-03` runs with no `--pack`. */
const VERSR_03_NO_PACK =
  'VERSR-03.1 is not decided on the tarballs (the DISTD-06 npm render): run check --rule VERSR-03 --pack, which packs ' +
  'each npm-published package';

/** The "prompt" item of a sub-rule of the versioning book that no script decides, as the reply gives it. */
const promptItem = (subRule: string) => ({
  action: 'prompt',
  subRule,
  text: `no script decides ${subRule}: run the prompt`,
  prompt: { file: `fhevm-npm/rules/versioning/checks/${subRule}.prompt.md`, freshSubagent: false },
});

const centralOf = (workspace: string, key: string): string =>
  (JSON.parse(readFileSync(join(workspace, 'versions.json'), 'utf8')) as { packages: Record<string, string> }).packages[
    key
  ]!;

test('on a copy of the real tree with no tag: VERSR-02 and VERSR-03 hold; VERSR-04 and the 0.0.0 template wait for the tags', () => {
  const workspace = copyVersioningTree();
  try {
    const manifest = manifestOf(workspace);
    const versr01 = decideVersr01(workspace, manifest);
    assert.deepEqual(versr01.violations, []);
    assert.deepEqual(versr01.undecided, [
      `VERSR-01.4 ${TEMPLATE}: its central version is 0.0.0, off the branch release line, and the repository holds no v* tag, so whether it has a release is not known`,
    ]);
    assert.deepEqual(decideVersr02(workspace, manifest), { violations: [], undecided: [] });
    // With no packer, the rendered package.json is judged and the tarballs are not.
    assert.deepEqual(decideVersr03(workspace, manifest), { violations: [], undecided: [VERSR_03_NO_PACK] });
    assert.deepEqual(decideVersr04(workspace, manifest), {
      violations: [],
      undecided: [
        'VERSR-04: the repository holds no v* tag, so its releases are not known: fetch the release tags ' +
          '(`git fetch --tags`) and run it again',
      ],
    });
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('VERSR-01.1 to VERSR-01.3: a schema pattern error, a missing key and a key out of order', async () => {
  const workspace = copyVersioningTree();
  try {
    const manifest = manifestOf(workspace);
    editJson(join(workspace, 'versions.json'), (file) => {
      const packages = file['packages'] as Record<string, string>;
      packages[PLUGIN_V3] = '0.14.2-01';
    });
    const pattern = decideVersr01(workspace, manifest);
    assert.deepEqual(lines(pattern), [`VERSR-01.1 ./versions.json`]);
    assert.match(pattern.violations[0]?.message ?? '', /'\.\/hardhat\/v3\/plugin\/pkg' is "0\.14\.2-01"/);

    editJson(join(workspace, 'versions.json'), (file) => {
      const packages = file['packages'] as Record<string, string>;
      const entries = Object.entries(packages).filter(([key]) => key !== './foundry/forge-fhevm-std/pkg');
      entries.reverse();
      file['packages'] = Object.fromEntries(entries.map(([key, value]) => [key, key === PLUGIN_V3 ? '0.14.2' : value]));
    });
    cpSync(join(SOURCE_WORKSPACE, 'fhevm-npm', 'engine', 'cel'), join(workspace, 'fhevm-npm', 'engine', 'cel'), {
      recursive: true,
    });
    cpSync(join(SOURCE_WORKSPACE, 'fhevm-npm', 'rules'), join(workspace, 'fhevm-npm', 'rules'), { recursive: true });
    cpSync(join(SOURCE_WORKSPACE, 'rules'), join(workspace, 'rules'), {
      recursive: true,
      filter: (path) => !/\/(entries|groups)(\/|$)/.test(path),
    });
    const result = await checkRule({ ruleId: 'VERSR-01', workspaceRoot: workspace });
    assert.deepEqual(result.findings.map((line) => line.split(':')[0]).sort(), [
      'VERSR-01.2 ./foundry/forge-fhevm-std/pkg',
      'VERSR-01.3 ./versions.json',
    ]);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('VERSR-02.1, .3 and .5: a package.json, a generated version file and the Hardhat 2 constant off the central version', async () => {
  const workspace = copyVersioningTree();
  try {
    editJson(join(packageDirectory(workspace, PLUGIN_V3), 'package.json'), (pkg) => {
      pkg['version'] = '0.14.1';
    });
    const versionFile = join(workspace, 'foundry', 'forge-fhevm-std', 'pkg', 'src', 'StdFhevmVersion.sol');
    writeFileSync(versionFile, readFileSync(versionFile, 'utf8').replace(/VERSION = "[^"]*";/, 'VERSION = "0.0.1";'));
    const constants = join(workspace, HH_V2_CONSTANTS_FILE);
    const central = centralOf(workspace, './host-contracts-cleartext/v14/pkg');
    writeFileSync(
      constants,
      readFileSync(constants, 'utf8').replace(
        `// @fhevm/host-contracts-cleartext@${central}`,
        '// @fhevm/host-contracts-cleartext@0.0.1',
      ),
    );

    cpSync(join(SOURCE_WORKSPACE, 'fhevm-npm', 'engine', 'cel'), join(workspace, 'fhevm-npm', 'engine', 'cel'), {
      recursive: true,
    });
    cpSync(join(SOURCE_WORKSPACE, 'fhevm-npm', 'rules'), join(workspace, 'fhevm-npm', 'rules'), { recursive: true });
    cpSync(join(SOURCE_WORKSPACE, 'rules'), join(workspace, 'rules'), {
      recursive: true,
      filter: (path) => !/\/(entries|groups)(\/|$)/.test(path),
    });
    const result = await checkRule({ ruleId: 'VERSR-02', workspaceRoot: workspace });
    assert.deepEqual(result.findings.map((line) => line.split(':')[0]).sort(), [
      'VERSR-02.1 ./hardhat/v3/plugin/pkg',
      'VERSR-02.3 ./foundry/forge-fhevm-std/pkg/src/StdFhevmVersion.sol',
      `VERSR-02.5 ./${HH_V2_CONSTANTS_FILE}`,
    ]);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('VERSR-02 is not decided when versions.json breaks VERSR-01', () => {
  const workspace = copyVersioningTree();
  try {
    editJson(join(workspace, 'versions.json'), (file) => {
      delete (file['packages'] as Record<string, string>)[PLUGIN_V3];
    });
    const decision = decideVersr02(workspace, manifestOf(workspace));
    assert.deepEqual(decision.violations, []);
    assert.deepEqual(decision.undecided, [
      'VERSR-02 is not decided: versions.json breaks VERSR-01; run check --rule VERSR-01',
    ]);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('VERSR-03.1: a rendered range off the central version of the payload the link resolves to by folder', () => {
  const library = loadedPackage(
    './library/pkg',
    { kind: 'published', name: '@scope/library', member: true, distribution: NPM_DISTRIBUTION },
    { name: '@scope/library', version: '0.13.4-1' },
  );
  const plugin = loadedPackage(
    './plugin/pkg',
    { kind: 'published', name: '@scope/plugin', member: true, distribution: NPM_DISTRIBUTION },
    { name: '@scope/plugin', version: '0.13.0', dependencies: { '@scope/library': 'file:../../library/pkg' } },
  );
  const versions = {
    $schema: './fhevm-npm/schemas/versions.schema.json' as const,
    schemaVersion: 1 as const,
    packages: { './library/pkg': '0.13.4-1', './plugin/pkg': '0.13.0' },
  };
  const rendered = (to: string) => ({
    packageJson: {},
    replacements: [{ field: 'dependencies', name: '@scope/library', from: 'file:../../library/pkg', to }],
  });

  // A prerelease renders exactly (VERSD-03).
  assert.deepEqual(renderedRangeFindings(plugin, rendered('0.13.4-1'), [library, plugin], versions), []);
  assert.deepEqual(
    renderedRangeFindings(plugin, rendered('~0.13.4-1'), [library, plugin], versions).map((v) => [
      v.subRule,
      v.message,
    ]),
    [
      [
        'VERSR-03.1',
        `renders '@scope/library' as "~0.13.4-1"; the payload its file: link resolves to (./library/pkg) is at 0.13.4-1, so "0.13.4-1"`,
      ],
    ],
  );
});

test('VERSR-04.1: a central version that is not canonical SemVer is not decided, never passed', () => {
  const workspace = copyVersioningTree();
  try {
    git(workspace, 'add', '-A');
    git(workspace, 'commit', '--quiet', '-m', 'base');
    git(workspace, 'tag', 'v0.14.2');
    editJson(join(workspace, 'versions.json'), (file) => {
      (file['packages'] as Record<string, string>)[PLUGIN_V3] = '0.14.2-01';
    });
    assert.deepEqual(decideVersr04(workspace, manifestOf(workspace)), {
      violations: [],
      undecided: [
        `VERSR-04.1 is not decided for '${PLUGIN_V3}': its central version 0.14.2-01 is not canonical SemVer ` +
          '(VERSR-01.1): run check --rule VERSR-01',
      ],
    });
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('VERSR-04.1 and the 0.0.0 exemption of VERSR-01.4 read the releases reachable from HEAD', () => {
  const workspace = copyVersioningTree();
  try {
    const manifest = manifestOf(workspace);
    const pluginJson = join(packageDirectory(workspace, PLUGIN_V3), 'package.json');
    const templateJson = join(packageDirectory(workspace, TEMPLATE), 'package.json');
    const setVersion = (file: string, version: string) =>
      editJson(file, (pkg) => {
        pkg['version'] = version;
      });

    git(workspace, 'add', '-A');
    git(workspace, 'commit', '--quiet', '-m', 'base');
    git(workspace, 'tag', 'v0.14.2');
    assert.deepEqual(decideVersr04(workspace, manifest), { violations: [], undecided: [] });
    // The template at 0.0.0 has no release: exempt.
    assert.deepEqual(decideVersr01(workspace, manifest), { violations: [], undecided: [] });

    // A release v0.14.3 of the plugin, then HEAD back at 0.14.2: below it.
    setVersion(pluginJson, '0.14.3');
    git(workspace, 'commit', '--quiet', '-am', 'release');
    git(workspace, 'tag', 'v0.14.3');
    setVersion(pluginJson, '0.14.2');
    git(workspace, 'commit', '--quiet', '-am', 'back');
    const below = decideVersr04(workspace, manifest);
    assert.deepEqual(below.undecided, []);
    assert.deepEqual(
      below.violations.map((v) => [v.subRule, v.packageKey, v.message]),
      [['VERSR-04.1', './versions.json', `'${PLUGIN_V3}' is 0.14.2, below its release 0.14.3`]],
    );

    // A release of the template at 0.1.0: its central version 0.0.0 is no longer exempt.
    setVersion(templateJson, '0.1.0');
    git(workspace, 'commit', '--quiet', '-am', 'template');
    git(workspace, 'tag', 'v0.1.0');
    const template = decideVersr01(workspace, manifest);
    assert.deepEqual(
      template.violations.map((v) => [v.subRule, v.packageKey, v.message]),
      [
        [
          'VERSR-01.4',
          './versions.json',
          `'${TEMPLATE}' is 0.0.0, off the branch release line, after its release 0.1.0`,
        ],
      ],
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('check --rule VERSR-01 prints the VERSR-01.2 line of a missing key, though VERSR-01.4 is not decided (VERSI-11)', async () => {
  const workspace = copyVersioningTree();
  try {
    // check --rule reads the CEL rules from the workspace.
    cpSync(join(SOURCE_WORKSPACE, 'fhevm-npm', 'engine', 'cel'), join(workspace, 'fhevm-npm', 'engine', 'cel'), {
      recursive: true,
    });
    cpSync(join(SOURCE_WORKSPACE, 'fhevm-npm', 'rules'), join(workspace, 'fhevm-npm', 'rules'), { recursive: true });
    cpSync(join(SOURCE_WORKSPACE, 'rules'), join(workspace, 'rules'), {
      recursive: true,
      filter: (path) => !/\/(entries|groups)(\/|$)/.test(path),
    });
    const file = join(workspace, 'versions.json');
    const versions = JSON.parse(readFileSync(file, 'utf8')) as { packages: Record<string, string> };
    delete versions.packages['./hardhat/v3/fhevm-hardhat-template/pkg'];
    writeFileSync(file, `${JSON.stringify(versions, null, 2)}\n`);
    const result = await checkRule({ workspaceRoot: workspace, ruleId: 'VERSR-01' });
    assert.equal(result.exitCode, 1);
    assert.ok(
      result.findings.some((line) => line.startsWith('VERSR-01.2 ') && line.includes('fhevm-hardhat-template')),
      result.findings.join('\n'),
    );
    assert.ok(
      result.undecided.some((line) => line.includes('VERSR-01.4')),
      result.undecided.join('\n'),
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('VERSR-04 on a shallow clone: not decided, and the line names the command that fetches the tags', () => {
  const workspace = copyVersioningTree();
  try {
    const shallow = (args: readonly string[]): string => (args[0] === 'rev-parse' ? 'true\n' : '');
    assert.deepEqual(decideVersr04(workspace, manifestOf(workspace), shallow), {
      violations: [],
      undecided: [
        'VERSR-04: the clone is shallow, so its releases are not known: fetch the release tags ' +
          '(`git fetch --unshallow --tags`) and run it again',
      ],
    });
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

/** A packer that tars the staged copy as npm would, after `tamper` edits its package.json; it never runs npm. */
const fakePacker =
  (tamper: (packageJson: Record<string, Record<string, string>>) => void) =>
  (staged: string, outDir: string): string => {
    const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-fake-pack-'));
    try {
      cpSync(staged, join(root, 'package'), { recursive: true });
      const file = join(root, 'package', 'package.json');
      const packageJson = JSON.parse(readFileSync(file, 'utf8')) as Record<string, Record<string, string>>;
      tamper(packageJson);
      writeFileSync(file, `${JSON.stringify(packageJson, null, 2)}\n`);
      mkdirSync(outDir, { recursive: true });
      const tarball = join(outDir, `${String(packageJson.name).replace(/^@/, '').replace('/', '-')}.tgz`);
      execFileSync('tar', ['-czf', tarball, '-C', root, 'package']);
      return tarball;
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  };

test('VERSR-03 --pack: each npm-published package is packed, and a range its tarball changed is a VERSR-03.1 finding', () => {
  const workspace = copyVersioningTree();
  try {
    const manifest = manifestOf(workspace);
    assert.deepEqual(decideVersr03(workspace, manifest, { packer: fakePacker(() => undefined) }), {
      violations: [],
      undecided: [],
    });
    const tampered = decideVersr03(workspace, manifest, {
      packer: fakePacker((packageJson) => {
        const dependencies = packageJson.dependencies ?? {};
        for (const name of Object.keys(dependencies)) {
          if (dependencies[name]?.startsWith('~')) dependencies[name] = '~0.0.1';
        }
      }),
    });
    assert.deepEqual(lines(tampered), [`VERSR-03.1 ${PLUGIN_V3}/package.json`]);
    assert.match(
      tampered.violations[0]?.message ?? '',
      /tarball asks for '@fhevm\/host-contracts-cleartext' as "~0\.0\.1"/,
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('check --rule VERSR-03 with a packer judges the tarballs; a packer on another rule is refused', async () => {
  const workspace = copyVersioningTree();
  try {
    cpSync(join(SOURCE_WORKSPACE, 'fhevm-npm', 'engine', 'cel'), join(workspace, 'fhevm-npm', 'engine', 'cel'), {
      recursive: true,
    });
    cpSync(join(SOURCE_WORKSPACE, 'fhevm-npm', 'rules'), join(workspace, 'fhevm-npm', 'rules'), { recursive: true });
    cpSync(join(SOURCE_WORKSPACE, 'rules'), join(workspace, 'rules'), {
      recursive: true,
      filter: (path) => !/\/(entries|groups)(\/|$)/.test(path),
    });
    const pack = fakePacker((packageJson) => {
      const dependencies = packageJson.dependencies ?? {};
      for (const name of Object.keys(dependencies)) {
        if (dependencies[name]?.startsWith('~')) dependencies[name] = '~0.0.1';
      }
    });
    const packed = await checkRule({ workspaceRoot: workspace, ruleId: 'VERSR-03', pack });
    assert.equal(packed.exitCode, 1, packed.undecided.join('\n'));
    assert.ok(
      packed.findings.some((line) => line.startsWith(`VERSR-03.1 ${PLUGIN_V3}/package.json`)),
      packed.findings.join('\n'),
    );
    const other = await checkRule({ workspaceRoot: workspace, ruleId: 'VERSR-01', pack });
    assert.equal(other.exitCode, 2);
    assert.deepEqual(other.undecided, ['--pack applies to VERSR-03 only, not to VERSR-01']);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

// check --rule <ID> --json: the reply of the rule-book preamble, for the versioning book.

test('--json: on the real tree, VERSR-01 holds; VERSR-02 and VERSR-04 wait for their prompts, VERSR-03 for --pack', async () => {
  const expected = {
    'VERSR-01': { result: 'holds', items: [] },
    'VERSR-02': { result: 'undecided', items: [promptItem('VERSR-02.6')] },
    'VERSR-03': { result: 'undecided', items: [{ action: 'report', text: VERSR_03_NO_PACK }] },
    'VERSR-04': { result: 'undecided', items: [promptItem('VERSR-04.2'), promptItem('VERSR-04.3')] },
  } as const;
  for (const [ruleId, { result, items }] of Object.entries(expected)) {
    const outcome = await checkRuleReply({ workspaceRoot: SOURCE_WORKSPACE, ruleId });
    const text = JSON.stringify(outcome, undefined, 2);

    assert.ok('reply' in outcome, text);
    assert.deepEqual(outcome.reply, { rule: ruleId, result, items }, text);
    assert.equal(outcome.exitCode, result === 'holds' ? 0 : 2, text);
  }
});

test('the prompt files of the versioning and vendoring books, and who runs each', () => {
  for (const [file, fresh] of [
    ['fhevm-npm/rules/versioning/checks/VERSR-02.6.prompt.md', false],
    ['fhevm-npm/rules/versioning/checks/VERSR-04.2.prompt.md', false],
    ['fhevm-npm/rules/versioning/checks/VERSR-04.3.prompt.md', false],
    ['fhevm-npm/rules/vendoring/checks/VENDR-01.7.prompt.md', true],
    ['fhevm-npm/rules/vendoring/checks/VENDR-02.3.prompt.md', false],
  ] as const) {
    const prompt = readFileSync(join(SOURCE_WORKSPACE, file), 'utf8');
    assert.match(prompt, new RegExp(`^---\\nfreshSubagent: ${String(fresh)}\\n---\\n\\n\\S`), file);
  }
});

test('--json: a broken VERSR rule replies "broken", each finding a "fix" item under its sub-rule', async () => {
  const workspace = copyVersioningTree();
  try {
    editJson(join(workspace, 'versions.json'), (file) => {
      const packages = file['packages'] as Record<string, string>;
      packages[PLUGIN_V3] = '0.14.2-01';
    });
    // `check --rule` also runs the CEL rules of the rule (VERSR-01.4), which read their `.cel` files in the books.
    cpSync(join(SOURCE_WORKSPACE, 'fhevm-npm', 'engine', 'cel'), join(workspace, 'fhevm-npm', 'engine', 'cel'), {
      recursive: true,
    });
    cpSync(join(SOURCE_WORKSPACE, 'fhevm-npm', 'rules'), join(workspace, 'fhevm-npm', 'rules'), { recursive: true });
    cpSync(join(SOURCE_WORKSPACE, 'rules'), join(workspace, 'rules'), { recursive: true });

    const outcome = await checkRuleReply({ workspaceRoot: workspace, ruleId: 'VERSR-01' });
    const text = JSON.stringify(outcome, undefined, 2);

    assert.ok('reply' in outcome, text);
    assert.equal(outcome.reply.result, 'broken', text);
    // The copy holds no v* tag: VERSR-01.4 on the 0.0.0 template is a "report" item beside the finding.
    const fixes = outcome.reply.items.filter((item) => item.action === 'fix');
    assert.equal(fixes.length, 1, text);
    assert.equal(fixes[0]?.subRule, 'VERSR-01.1', text);
    assert.equal(fixes[0]?.place, './versions.json', text);
    assert.match(fixes[0]?.text ?? '', /'\.\/hardhat\/v3\/plugin\/pkg' is "0\.14\.2-01"/, text);
    // The how-tos whose fixes list VERSR-01.1, as alternatives: VERSH-01, the one of the books today.
    assert.deepEqual(fixes[0]?.howtos, ['VERSH-01'], text);
    assert.equal(outcome.exitCode, 1, text);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});
