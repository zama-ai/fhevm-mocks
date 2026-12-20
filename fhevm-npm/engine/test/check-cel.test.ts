import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { celFacts } from '../base/cel/facts.ts';
import { CEL_RULES_FILE, type CelRule, celEvaluation, celFindings, readCelRules } from '../base/cel/rules.ts';
import { checkCel } from '../commands/check-cel.ts';
import { type RuleId, ruleFileState } from '../enforced-rules.ts';
import { type NpmManifest, loadNpmManifest } from '../manifest.ts';

const SOURCE_WORKSPACE = join(import.meta.dirname, '..', '..', '..');
const RULES = readCelRules(SOURCE_WORKSPACE);

type Mutable<T> = { -readonly [K in keyof T]: T[K] extends object ? Mutable<T[K]> : T[K] };
type Manifest = Mutable<NpmManifest>;
type Facts = { packages: Record<string, { packageJson: Record<string, unknown> }> };

/** A fresh deep copy of the real manifest, for one mutant. */
function realManifest(): Manifest {
  return structuredClone(loadNpmManifest(join(SOURCE_WORKSPACE, 'npm-manifest.json'))) as Manifest;
}

/** The facts of `manifest`, as `check cel` builds them, copied so a mutant may change a package.json. */
function factsOf(manifest: Manifest): Facts {
  return structuredClone(celFacts(SOURCE_WORKSPACE, manifest as NpmManifest)) as unknown as Facts;
}

/** The entry keys each rule reports, by rule ID. */
function findings(facts: Facts): Record<string, string[]> {
  const byRule: Record<string, string[]> = {};
  for (const violation of celFindings(RULES, facts)) {
    const id = violation.message.slice(0, violation.message.indexOf(':'));
    (byRule[id] ??= []).push(violation.packageKey);
  }
  return byRule;
}

function pinnedSource(manifest: Manifest, key: string): Record<string, unknown> {
  const element = (manifest.packages[key]?.vendored ?? []).find((each) => typeof each.source === 'object');
  assert.ok(element !== undefined, `${key} holds no pinned copy`);
  return element.source as unknown as Record<string, unknown>;
}

test('every CEL rule holds on the real workspace', () => {
  assert.deepEqual(findings(factsOf(realManifest())), {});
});

test('TOPOR-03.4: two published members with one name are both reported', () => {
  const facts = factsOf(realManifest());
  facts.packages['./hardhat/v3/plugin/pkg']!.packageJson.name = facts.packages['./hardhat/v2/plugin/pkg']!.packageJson
    .name as string;

  assert.deepEqual(findings(facts), {
    'CONSR-01.3': ['./hardhat/v3/plugin/pkg'],
    'DEPSR-01.1': ['./hardhat/v3/fhevm-hardhat-template/pkg', './hardhat/v3/e2e'],
    'TOPOR-03.4': ['./hardhat/v2/plugin/pkg', './hardhat/v3/plugin/pkg'],
    'TOPOR-04.5': ['./hardhat/v3/plugin/pkg'],
  });
});

test('TOPOR-03.1: a glob in the workspaces of a root, or of any other package, is reported', () => {
  const facts = factsOf(realManifest());
  const root = facts.packages['.']!.packageJson;
  root.workspaces = [...(root.workspaces as string[]), 'packages/*'];
  facts.packages['./hardhat/v2/plugin']!.packageJson.workspaces = ['{a,b}', 'explicit/path'];

  assert.deepEqual(findings(facts), { 'TOPOR-03.1': ['.', './hardhat/v2/plugin'] });
  assert.match(messages(facts, 'TOPOR-03.1')['./hardhat/v2/plugin'] ?? '', / \(\{a,b\}\)$/);
});

/** The `workspaces` array of the package.json of `key`, in `facts`, for a mutant to change. */
function workspacesOf(facts: Facts, key: string): string[] {
  return facts.packages[key]!.packageJson.workspaces as string[];
}

test('TOPOR-03.2: a member missing from the workspaces of its root is reported, in . and in a cluster', () => {
  const facts = factsOf(realManifest());
  facts.packages['.']!.packageJson.workspaces = workspacesOf(facts, '.').filter((entry) => entry !== 'common');
  facts.packages['./hardhat/v3']!.packageJson.workspaces = workspacesOf(facts, './hardhat/v3').filter(
    (entry) => entry !== 'e2e',
  );

  assert.deepEqual(findings(facts), { 'TOPOR-03.2': ['./common', './hardhat/v3/e2e'] });
  assert.match(messages(facts, 'TOPOR-03.2')['./hardhat/v3/e2e'] ?? '', / \(missing from \.\/hardhat\/v3 as e2e\)$/);
});

test('TOPOR-03.2: a workspaces entry that names no member of its root is reported against the root', () => {
  const facts = factsOf(realManifest());
  workspacesOf(facts, '.').push('nowhere');
  // A member of ./hardhat/v3 listed by . too: . has no such member.
  workspacesOf(facts, '.').push('hardhat/v3/e2e');

  assert.deepEqual(findings(facts), { 'TOPOR-03.2': ['.'] });
  assert.match(
    messages(facts, 'TOPOR-03.2')['.'] ?? '',
    / \(nowhere, hardhat\/v3\/e2e: no member of \. has this path\)$/,
  );
});

test('TOPOR-03.2: a member outside the folder of its root, which the loader rejects, gets no empty workspaces entry', () => {
  const manifest = realManifest();
  manifest.packages['./common']!.memberOf = './hardhat/v3';

  // The loader reports the member (TOPOR-03.5); here only . still lists a path that is no member of it.
  assert.deepEqual(findings(factsOf(manifest)), { 'TOPOR-03.2': ['.'] });
});

test('TOPOR-03.3: a standalone entry listed in the workspaces of a root is reported, never as TOPOR-03.2', () => {
  const facts = factsOf(realManifest());
  workspacesOf(facts, '.').push('host-contracts-cleartext/v14/test-consumer/esm');

  assert.deepEqual(findings(facts), { 'TOPOR-03.3': ['./host-contracts-cleartext/v14/test-consumer/esm'] });
  assert.match(
    messages(facts, 'TOPOR-03.3')['./host-contracts-cleartext/v14/test-consumer/esm'] ?? '',
    / \(listed in the workspaces of \.\)$/,
  );
});

test('TOPOR-03.5: a member of . inside the folder of another installation root is reported', () => {
  const manifest = realManifest();
  delete manifest.packages['./hardhat/v3/e2e']!.memberOf;
  const facts = factsOf(manifest);
  workspacesOf(facts, '.').push('hardhat/v3/e2e');
  facts.packages['./hardhat/v3']!.packageJson.workspaces = workspacesOf(facts, './hardhat/v3').filter(
    (entry) => entry !== 'e2e',
  );

  assert.deepEqual(findings(facts), { 'TOPOR-03.5': ['./hardhat/v3/e2e'] });
  assert.match(
    messages(facts, 'TOPOR-03.5')['./hardhat/v3/e2e'] ?? '',
    / \(inside installation root \.\/hardhat\/v3: declare memberOf: \.\/hardhat\/v3\)$/,
  );
});

test('TOPOR-04.1: a private development package whose name does not end in -dev, or has none, is reported', () => {
  const facts = factsOf(realManifest());
  facts.packages['./common']!.packageJson.name = 'mutant-common';
  delete facts.packages['./hardhat/v3/e2e']!.packageJson.name;

  assert.deepEqual(findings(facts), {
    'DEPSR-01.1': [
      './common-vendored',
      './host-contracts-cleartext/v13',
      './host-contracts-cleartext/v14',
      './hardhat/v2/plugin',
    ],
    'TOPOR-04.1': ['./common', './hardhat/v3/e2e'],
    'TOPOR-04.5': ['./common', './hardhat/v3/e2e'],
  });
  assert.match(messages(facts, 'TOPOR-04.1')['./common'] ?? '', / \(name mutant-common\)$/);
  assert.match(messages(facts, 'TOPOR-04.1')['./hardhat/v3/e2e'] ?? '', / \(no name\)$/);
});

test('TOPOR-04.2: a private development package that does not set private: true is reported', () => {
  const facts = factsOf(realManifest());
  delete facts.packages['./common']!.packageJson.private;
  facts.packages['./hardhat/v3/e2e']!.packageJson.private = false;

  assert.deepEqual(findings(facts), { 'TOPOR-04.2': ['./common', './hardhat/v3/e2e'] });
  assert.match(messages(facts, 'TOPOR-04.2')['./common'] ?? '', / \(no private\)$/);
  assert.match(messages(facts, 'TOPOR-04.2')['./hardhat/v3/e2e'] ?? '', / \(private false\)$/);
});

test('TOPOR-04.3: a private development package whose version is not 0.0.0, or is missing, is reported', () => {
  const facts = factsOf(realManifest());
  facts.packages['./common']!.packageJson.version = '1.2.3';
  delete facts.packages['./hardhat/v3/e2e']!.packageJson.version;

  assert.deepEqual(findings(facts), { 'TOPOR-04.3': ['./common', './hardhat/v3/e2e'] });
  assert.match(messages(facts, 'TOPOR-04.3')['./common'] ?? '', / \(version 1\.2\.3\)$/);
  assert.match(messages(facts, 'TOPOR-04.3')['./hardhat/v3/e2e'] ?? '', / \(no version\)$/);
});

test('TOPOR-04.4: a published package whose name ends in -dev is reported, never a private one', () => {
  const facts = factsOf(realManifest());
  const payload = facts.packages['./host-contracts-cleartext/v14/pkg']!.packageJson;
  payload.name = `${String(payload.name)}-dev`;

  assert.deepEqual(findings(facts), {
    'CONSR-01.3': ['./host-contracts-cleartext/v14/pkg'],
    'DEPSR-01.1': ['./hardhat/v2/plugin/pkg', './hardhat/v2/e2e', './hardhat/v3/plugin', './hardhat/v3/plugin/pkg'],
    'TOPOR-04.4': ['./host-contracts-cleartext/v14/pkg'],
    'TOPOR-04.5': ['./host-contracts-cleartext/v14/pkg'],
  });
  assert.match(
    messages(facts, 'TOPOR-04.4')['./host-contracts-cleartext/v14/pkg'] ?? '',
    new RegExp(` \\(name ${String(payload.name).replace(/[./]/g, '\\$&')}\\)$`),
  );
});

/** The `scripts` of the package.json of `key`, in `facts`, created when absent, for a mutant to change. */
function scriptsOf(facts: Facts, key: string): Record<string, unknown> {
  const packageJson = facts.packages[key]!.packageJson;
  packageJson.scripts ??= {};
  return packageJson.scripts as Record<string, unknown>;
}

const TEMPLATE_PAYLOAD = './hardhat/v3/fhevm-hardhat-template/pkg';

test('TOPOR-05.1: a dev entry whose publishedRelPath is not its own key followed by /pkg is reported', () => {
  const facts = factsOf(realManifest());
  (facts.packages['./hardhat/v2/plugin'] as Record<string, unknown>).publishedRelPath = './hardhat/v3/plugin/pkg';

  assert.deepEqual(findings(facts), { 'TOPOR-05.1': ['./hardhat/v2/plugin'] });
  assert.match(
    messages(facts, 'TOPOR-05.1')['./hardhat/v2/plugin'] ?? '',
    / \(\.\/hardhat\/v3\/plugin\/pkg, not \.\/hardhat\/v2\/plugin\/pkg\)$/,
  );
});

test('TOPOR-05.4: an npm-distributed payload with devDependencies or scripts is reported, a Git-only one is not', () => {
  const facts = factsOf(realManifest());
  facts.packages['./host-contracts-cleartext/v14/pkg']!.packageJson.devDependencies = {};
  scriptsOf(facts, './host-contracts-cleartext/v14/pkg')['build'] = 'tsc';
  scriptsOf(facts, './hardhat/v2/plugin/pkg')['test'] = 'node --test';
  facts.packages[TEMPLATE_PAYLOAD]!.packageJson.devDependencies = {};

  assert.deepEqual(findings(facts), {
    'TOPOR-05.4': ['./host-contracts-cleartext/v14/pkg', './hardhat/v2/plugin/pkg'],
  });
  assert.match(
    messages(facts, 'TOPOR-05.4')['./host-contracts-cleartext/v14/pkg'] ?? '',
    / \(devDependencies, scripts build\)$/,
  );
  assert.match(messages(facts, 'TOPOR-05.4')['./hardhat/v2/plugin/pkg'] ?? '', / \(scripts test\)$/);
});

test('TOPOR-05.5: a published package, Git-only included, with a non-empty forge:fmt or forge:lint is reported', () => {
  const facts = factsOf(realManifest());
  scriptsOf(facts, TEMPLATE_PAYLOAD)['forge:fmt'] = 'forge fmt';
  scriptsOf(facts, TEMPLATE_PAYLOAD)['forge:lint'] = '  ';

  assert.deepEqual(findings(facts), { 'TOPOR-05.5': [TEMPLATE_PAYLOAD] });
  assert.match(messages(facts, 'TOPOR-05.5')[TEMPLATE_PAYLOAD] ?? '', / \(forge:fmt\)$/);
});

test('TOPOR-05.6: the owner of an npm-distributed payload with a missing or wrong pack:tarball is reported', () => {
  const facts = factsOf(realManifest());
  scriptsOf(facts, './host-contracts-cleartext/v14')['pack:tarball'] = 'npm pack';
  // The previous generation has no distribution, so it leaves the npm-package rules (K5): its owner needs none.
  scriptsOf(facts, './host-contracts-cleartext/v13')['pack:tarball'] =
    'node ../../fhevm-npm/fhevm-npm.ts publish pack ./host-contracts-cleartext/v14';
  // An npm package not released here still packs (npm.release: none).
  delete scriptsOf(facts, './hardhat/v2/plugin')['pack:tarball'];
  // The owner of a Git-only payload needs none.
  delete scriptsOf(facts, './hardhat/v3/fhevm-hardhat-template')['pack:tarball'];

  assert.deepEqual(findings(facts), {
    'TOPOR-05.6': ['./host-contracts-cleartext/v14', './hardhat/v2/plugin'],
  });
  const lines = messages(facts, 'TOPOR-05.6');
  assert.match(lines['./hardhat/v2/plugin'] ?? '', / \(no pack:tarball\)$/);
  assert.match(lines['./host-contracts-cleartext/v14'] ?? '', / \(pack:tarball npm pack\)$/);
});

test('TOPOR-05.6: pack:tarball is publish pack with the key of its owner, through node or the launcher, and nothing else', () => {
  const owner = './host-contracts-cleartext/v14';
  const reported = (command: string): boolean => {
    const facts = factsOf(realManifest());
    scriptsOf(facts, owner)['pack:tarball'] = command;
    return (findings(facts)['TOPOR-05.6'] ?? []).includes(owner);
  };

  assert.equal(reported(`node ../../fhevm-npm/fhevm-npm.ts publish pack ${owner}`), false);
  assert.equal(reported(`../../fhevm-npm-cli publish pack ${owner}`), false);
  for (const command of [
    'npm pack',
    'npm pack ./pkg',
    'node ../../fhevm-npm/fhevm-npm.ts publish pack ./other',
    `node ../../fhevm-npm/fhevm-npm.ts publish pack ${owner} && echo done`,
    `rm -rf dist; node ../../fhevm-npm/fhevm-npm.ts publish pack ${owner}`,
    `node ../../fhevm-npm/fhevm-npm.ts publish pack ${owner}/pkg`,
  ]) {
    assert.equal(reported(command), true, command);
  }
});

test('TOPOR-05.7: a package other than dev that declares check:publint or test:consumer is reported', () => {
  const facts = factsOf(realManifest());
  scriptsOf(facts, './common')['test:consumer'] = 'node ./test.ts';
  scriptsOf(facts, './hardhat/v3/e2e')['check:publint'] = 'publint';

  assert.deepEqual(findings(facts), { 'TOPOR-05.7': ['./common', './hardhat/v3/e2e'] });
  assert.match(messages(facts, 'TOPOR-05.7')['./common'] ?? '', / \(test:consumer\)$/);
});

test('TOPOR-05.2: a dev entry whose publishedRelPath names no published entry is reported', () => {
  const manifest = realManifest();
  manifest.packages['./hardhat/v2/plugin']!.publishedRelPath = './hardhat/v2/nowhere/pkg';

  // The path is not its own key followed by /pkg (TOPOR-05.1), and the payload it no longer names has no dev owner
  // left (TOPOR-05.3).
  assert.deepEqual(findings(factsOf(manifest)), {
    'TOPOR-05.1': ['./hardhat/v2/plugin'],
    'TOPOR-05.2': ['./hardhat/v2/plugin'],
    'TOPOR-05.3': ['./hardhat/v2/plugin/pkg'],
  });
});

test('TOPOR-05.3: a published entry with two dev owners is reported', () => {
  const manifest = realManifest();
  manifest.packages['./hardhat/v2/second-owner'] = {
    ...manifest.packages['./hardhat/v2/plugin']!,
    publishedRelPath: './hardhat/v2/plugin/pkg',
  };

  // The new entry is a member its root does not list (TOPOR-03.2), with no package.json (TOPOR-04.1 to 04.3, no
  // pack:tarball: TOPOR-05.6, and missing TOOLR-03 scripts), and a payload that is not its own key followed by /pkg (TOPOR-05.1).
  const second = ['./hardhat/v2/second-owner'];
  assert.deepEqual(findings(factsOf(manifest)), {
    'CONSR-01.1': second,
    'PAYLR-03.1': second,
    'PKGFR-02.1': second,
    'PKGFR-02.3': second,
    'TOPOR-03.2': second,
    'TOPOR-04.1': second,
    'TOPOR-04.2': second,
    'TOPOR-04.3': second,
    'TOPOR-04.5': second,
    'TOPOR-05.1': second,
    'TOPOR-05.3': ['./hardhat/v2/plugin/pkg'],
    'TOPOR-05.6': second,
    'TOOLR-03.1': second,
    'TOOLR-03.2': second,
    'TOOLR-03.4': second,
  });
});

test('VENDR-01.5: the pins of one live generation from one repository at two commits are both reported', () => {
  const manifest = realManifest();
  pinnedSource(manifest, './host-contracts-cleartext/v14/pkg').commit = '0'.repeat(40);

  assert.deepEqual(findings(factsOf(manifest)), {
    'VENDR-01.4': ['./host-contracts-cleartext/v14/pkg'],
    'VENDR-01.5': ['./host-contracts-cleartext/v14', './host-contracts-cleartext/v14/pkg'],
  });
});

test('VENDR-01.5: one repository spelled with .git or a trailing slash is still one repository', () => {
  const manifest = realManifest();
  const source = pinnedSource(manifest, './host-contracts-cleartext/v14/pkg');
  source.repository = `${String(source.repository)}.git/`;
  source.commit = '0'.repeat(40);

  assert.deepEqual(findings(factsOf(manifest)), {
    'VENDR-01.4': ['./host-contracts-cleartext/v14/pkg'],
    'VENDR-01.5': ['./host-contracts-cleartext/v14', './host-contracts-cleartext/v14/pkg'],
  });
});

test('VENDR-01.5: two generations pinned at two tags are not compared with each other', () => {
  const manifest = realManifest();

  assert.notEqual(
    pinnedSource(manifest, './host-contracts-cleartext/v13').tag,
    pinnedSource(manifest, './host-contracts-cleartext/v14').tag,
  );
  assert.equal(findings(factsOf(manifest))['VENDR-01.5'], undefined);
});

test('VENDR-01.5: a pin without tag at the commit of its generation agrees; at another commit it is reported', () => {
  const manifest = realManifest();
  delete pinnedSource(manifest, './host-contracts-cleartext/v14/pkg').tag;

  assert.deepEqual(findings(factsOf(manifest)), {
    'VENDR-01.4': ['./host-contracts-cleartext/v14/pkg'],
  });

  pinnedSource(manifest, './host-contracts-cleartext/v14/pkg').commit = '0'.repeat(40);
  assert.deepEqual(findings(factsOf(manifest)), {
    'VENDR-01.4': ['./host-contracts-cleartext/v14/pkg'],
    'VENDR-01.5': ['./host-contracts-cleartext/v14', './host-contracts-cleartext/v14/pkg'],
  });
  assert.match(
    messages(factsOf(manifest), 'VENDR-01.5')['./host-contracts-cleartext/v14/pkg'] ?? '',
    / \(pins: 0{40}\)$/,
  );
});

/** The message of each finding, by entry key, for the rules whose ID is `id`. */
function messages(facts: Facts, id: string): Record<string, string> {
  return Object.fromEntries(
    celFindings(RULES, facts)
      .filter((violation) => violation.message.startsWith(`${id}: `))
      .map((violation) => [violation.packageKey, violation.message]),
  );
}

test('each finding names what is wrong: the name, the target, the owners, the pins', () => {
  const owners = realManifest();
  owners.packages['./hardhat/v2/second-owner'] = {
    ...owners.packages['./hardhat/v2/plugin']!,
    publishedRelPath: './hardhat/v2/plugin/pkg',
  };
  assert.match(
    messages(factsOf(owners), 'TOPOR-05.3')['./hardhat/v2/plugin/pkg'] ?? '',
    / \(2 dev owners: \.\/hardhat\/v2\/plugin, \.\/hardhat\/v2\/second-owner\)$/,
  );

  const target = realManifest();
  target.packages['./hardhat/v2/plugin']!.publishedRelPath = './hardhat/v2/nowhere/pkg';
  assert.match(
    messages(factsOf(target), 'TOPOR-05.2')['./hardhat/v2/plugin'] ?? '',
    / \(\.\/hardhat\/v2\/nowhere\/pkg is absent from the manifest\)$/,
  );
  assert.match(messages(factsOf(target), 'TOPOR-05.3')['./hardhat/v2/plugin/pkg'] ?? '', / \(no dev owner\)$/);

  const named = factsOf(realManifest());
  const name = named.packages['./hardhat/v2/plugin/pkg']!.packageJson.name as string;
  named.packages['./hardhat/v3/plugin/pkg']!.packageJson.name = name;
  assert.match(messages(named, 'TOPOR-03.4')['./hardhat/v3/plugin/pkg'] ?? '', new RegExp(` \\(name ${name}\\)$`));

  const pins = realManifest();
  pinnedSource(pins, './host-contracts-cleartext/v14/pkg').commit = '0'.repeat(40);
  assert.match(
    messages(factsOf(pins), 'VENDR-01.5')['./host-contracts-cleartext/v14/pkg'] ?? '',
    / \(pins: v0\.14\.7 0{40}\)$/,
  );
});

test('a list item that is neither an entry key nor a [key, detail] pair throws', () => {
  const triple: CelRule = { id: 'NR-42c', message: 'm', expr: "[['a', 'b', 'c']]" };

  assert.throws(() => celFindings([triple], factsOf(realManifest())), /holds something other than entry keys/);
});

test('the facts refuse a manifest entry that holds a field they derive', () => {
  const manifest = realManifest();
  (manifest.packages['./hardhat/v2/plugin'] as Record<string, unknown>).pins = [];

  assert.throws(() => factsOf(manifest), /^Error: \.\/hardhat\/v2\/plugin: the manifest entry holds 'pins'/);
});

test('a rule may open on several comment lines, which @bufbuild/cel alone fails to parse', () => {
  const commented: CelRule = { id: 'NR-42c', message: 'm', expr: "// one\n  // two\n// three\n['./common']" };

  assert.deepEqual(
    celFindings([commented], factsOf(realManifest())).map((violation) => violation.packageKey),
    ['./common'],
  );
});

test('a rule that cannot be evaluated is not decided: it throws, never passes', () => {
  const broken: CelRule = { id: 'NR-42c', message: 'm', expr: "self.packages['./nowhere'].kind" };

  assert.throws(
    () => celFindings([broken], factsOf(realManifest())),
    /^Error: NR-42c: the CEL rule cannot be evaluated/,
  );
});

test('a rule that returns something other than a list of entry keys throws', () => {
  const notAList: CelRule = { id: 'NR-42c', message: 'm', expr: 'true' };
  const notKeys: CelRule = { id: 'NR-42c', message: 'm', expr: '[1, 2]' };

  assert.throws(() => celFindings([notAList], factsOf(realManifest())), /returns true, not a list of entry keys/);
  assert.throws(() => celFindings([notKeys], factsOf(realManifest())), /holds something other than entry keys/);
});

/** A workspace with the real rule index and the real rule books' checks folders. */
function rulesWorkspace(): string {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-cel-'));
  cpSync(join(SOURCE_WORKSPACE, CEL_RULES_FILE), join(root, CEL_RULES_FILE));
  // The checks folder of every book, as `readCelRules` looks for a rule's expression in each.
  for (const rulesRoot of ['rules', join('fhevm-npm', 'rules')]) {
    const absRoot = join(SOURCE_WORKSPACE, rulesRoot);
    if (!existsSync(absRoot)) continue;
    for (const book of readdirSync(absRoot)) {
      const checks = join(absRoot, book, 'checks');
      if (existsSync(checks)) cpSync(checks, join(root, rulesRoot, book, 'checks'), { recursive: true });
    }
  }
  return root;
}

test('a .cel file that no rule of the index names throws, so it never silently stops running', () => {
  const root = rulesWorkspace();
  try {
    assert.equal(readCelRules(root).length, RULES.length);
    writeFileSync(join(root, 'fhevm-npm', 'rules', 'topology', 'checks', 'TOPOR-09.1.cel'), '[]\n');

    assert.throws(() => readCelRules(root), /names fhevm-npm\/rules\/topology\/checks\/TOPOR-09\.1\.cel/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a rule whose .cel file is missing, or found in two books, throws', () => {
  const root = rulesWorkspace();
  try {
    cpSync(
      join(root, 'fhevm-npm', 'rules', 'vendoring', 'checks', 'VENDR-01.5.cel'),
      join(root, 'fhevm-npm', 'rules', 'topology', 'checks', 'VENDR-01.5.cel'),
    );
    assert.throws(() => readCelRules(root), /VENDR-01\.5: needs exactly one .*, found 2/);

    rmSync(join(root, 'fhevm-npm', 'rules', 'topology', 'checks', 'VENDR-01.5.cel'));
    rmSync(join(root, 'fhevm-npm', 'rules', 'vendoring', 'checks', 'VENDR-01.5.cel'));
    assert.throws(() => readCelRules(root), /VENDR-01\.5: needs exactly one .*, found 0/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

/** The `vendored` array of `key` in `manifest`, for a mutant to change. */
function copiesOf(manifest: Manifest, key: string): Record<string, unknown>[] {
  return manifest.packages[key]!.vendored as unknown as Record<string, unknown>[];
}

test('VENDR-01.1: a rewrite on a file outside files is reported', () => {
  const manifest = realManifest();
  const local = copiesOf(manifest, './hardhat/v3/plugin/pkg')[0]!;
  local.rewrites = [...(local.rewrites as unknown[]), { file: 'absent.ts', from: 'a', to: 'b' }];

  assert.deepEqual(findings(factsOf(manifest)), { 'VENDR-01.1': ['./hardhat/v3/plugin/pkg'] });
  assert.match(
    messages(factsOf(manifest), 'VENDR-01.1')['./hardhat/v3/plugin/pkg'] ?? '',
    / \(a rewrite on a file outside files\)$/,
  );
});

test('VENDR-01.1: two local copies of an entry that list one file at one relPath are reported', () => {
  const manifest = realManifest();
  copiesOf(manifest, './host-contracts-cleartext/v14/pkg').push({
    relPath: './ts',
    files: ['cleartext-config.ts'],
    source: './common-vendored/src',
    reason: 'dev-package',
  });

  assert.deepEqual(findings(factsOf(manifest)), { 'VENDR-01.1': ['./host-contracts-cleartext/v14/pkg'] });
  assert.match(
    messages(factsOf(manifest), 'VENDR-01.1')['./host-contracts-cleartext/v14/pkg'] ?? '',
    / \(two copies write one file\)$/,
  );
});

test('VENDR-01.1: a copy at or below the relPath of a pinned copy is reported', () => {
  const manifest = realManifest();
  copiesOf(manifest, './host-contracts-cleartext/v14/pkg').push({
    relPath: './src/contracts/extra',
    files: ['cleartext-config.ts'],
    source: './common-vendored/src',
    reason: 'dev-package',
  });

  assert.deepEqual(findings(factsOf(manifest)), { 'VENDR-01.1': ['./host-contracts-cleartext/v14/pkg'] });
  assert.match(
    messages(factsOf(manifest), 'VENDR-01.1')['./host-contracts-cleartext/v14/pkg'] ?? '',
    / \(a copy at or below the pinned \.\/src\/contracts\)$/,
  );
});

test('VENDR-01.4: a vendoredFrom on an entry without a pinned copy is reported, with or without vendored', () => {
  const facts = factsOf(realManifest());
  const vendoredFrom = { repository: 'https://github.com/zama-ai/fhevm', commit: '0'.repeat(40), from: 'a', to: 'b' };
  (facts.packages['./hardhat/v3/plugin/pkg']! as Record<string, unknown>).vendoredFrom = vendoredFrom;
  (facts.packages['./common']! as Record<string, unknown>).vendoredFrom = vendoredFrom;

  assert.deepEqual(findings(facts), { 'VENDR-01.4': ['./common', './hardhat/v3/plugin/pkg'] });
});

////////////////////////////////////////////////////////////////////////////////
// Distribution (DISTR-02 to DISTR-05)
////////////////////////////////////////////////////////////////////////////////

type FileLink = { field: string; name: string; spec: string; target?: string };

/** The `fileLinks` fact of `key`, in `facts`, for a mutant to change. */
function fileLinksOf(facts: Facts, key: string): FileLink[] {
  return (facts.packages[key] as unknown as { fileLinks: FileLink[] }).fileLinks;
}

/** The `distribution` of `key`, in `manifest`, for a mutant to change. */
function distributionOf(manifest: Manifest, key: string): Record<string, unknown> {
  const entry = manifest.packages[key] as unknown as { distribution?: Record<string, unknown> };
  entry.distribution ??= {};
  return entry.distribution;
}

const FORGE_PAYLOAD = './foundry/forge-fhevm-std/pkg';

test('the fileLinks fact resolves each file: link of a package.json to its manifest key, nested overrides included', () => {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-file-links-'));
  try {
    cpSync(join(SOURCE_WORKSPACE, 'npm-manifest.json'), join(root, 'npm-manifest.json'));
    const dir = join(root, 'a', 'pkg');
    mkdirSync(dir, { recursive: true });
    mkdirSync(join(root, 'b'));
    writeFileSync(join(root, 'b', 'package.json'), '{}');
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        dependencies: { b: 'file:../../b/', c: '^1.0.0' },
        devDependencies: { gone: 'file:../nowhere' },
        overrides: { x: { y: 'file:../../b' } },
      }),
    );
    const manifest = {
      packages: { './a/pkg': { kind: 'standalone', member: false }, './b': { kind: 'standalone', member: false } },
    } as unknown as NpmManifest;
    const facts = structuredClone(celFacts(root, manifest)) as unknown as Facts;

    assert.deepEqual(fileLinksOf(facts, './a/pkg'), [
      { field: 'dependencies', name: 'b', spec: 'file:../../b/', target: './b' },
      { field: 'devDependencies', name: 'gone', spec: 'file:../nowhere' },
      { field: 'overrides', name: 'y', spec: 'file:../../b', target: './b' },
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('DISTR-02.1: an entry inside the previous generation that carries a distribution is reported', () => {
  const manifest = realManifest();
  distributionOf(manifest, './host-contracts-cleartext/v13/pkg')['npm'] = { release: 'here', since: '0.13.0' };

  assert.deepEqual(findings(factsOf(manifest)), {
    'CONSR-01.1': ['./host-contracts-cleartext/v13'],
    'CONSR-01.2': ['./host-contracts-cleartext/v13/pkg'],
    'DISTR-02.1': ['./host-contracts-cleartext/v13/pkg'],
  });
  assert.match(
    messages(factsOf(manifest), 'DISTR-02.1')['./host-contracts-cleartext/v13/pkg'] ?? '',
    / \(inside \.\/host-contracts-cleartext\/v13\)$/,
  );
});

test('DISTR-02.2: a published entry outside the previous generation without a distribution is reported', () => {
  const manifest = realManifest();
  delete (manifest.packages['./host-contracts-cleartext/v14/pkg'] as { distribution?: unknown }).distribution;

  assert.deepEqual(findings(factsOf(manifest)), {
    'DEPSR-01.1': ['./hardhat/v2/plugin/pkg', './hardhat/v3/plugin/pkg'],
    'DISTR-02.2': ['./host-contracts-cleartext/v14/pkg'],
  });
});

test('DISTR-03.1 and DISTR-03.2: a file: link of an entry with soldeer, or with a tree, is reported', () => {
  const facts = factsOf(realManifest());
  fileLinksOf(facts, FORGE_PAYLOAD).push({ field: 'dependencies', name: 'b', spec: 'file:../b', target: './common' });

  assert.deepEqual(findings(facts), {
    'DEPSR-01.1': [FORGE_PAYLOAD],
    'DISTR-03.1': [FORGE_PAYLOAD],
    'DISTR-03.2': [FORGE_PAYLOAD],
  });
  assert.match(messages(facts, 'DISTR-03.1')[FORGE_PAYLOAD] ?? '', / \(dependencies b file:\.\.\/b\)$/);

  const tree = realManifest();
  delete (distributionOf(tree, FORGE_PAYLOAD) as { soldeer?: unknown }).soldeer;
  const treeFacts = factsOf(tree);
  fileLinksOf(treeFacts, FORGE_PAYLOAD).push({ field: 'devDependencies', name: 'b', spec: 'file:../b' });

  assert.deepEqual(findings(treeFacts), { 'DEPSR-01.1': [FORGE_PAYLOAD], 'DISTR-03.2': [FORGE_PAYLOAD] });
});

test('DISTR-03.3: a rendered entry whose file: link targets no npm-published entry is reported', () => {
  const facts = factsOf(realManifest());
  const [link] = fileLinksOf(facts, TEMPLATE_PAYLOAD);
  assert.ok(link !== undefined);
  link.target = './hardhat/v2/plugin/pkg';
  fileLinksOf(facts, TEMPLATE_PAYLOAD).push({ field: 'devDependencies', name: 'gone', spec: 'file:../gone' });

  assert.deepEqual(findings(facts), {
    'CONSR-01.3': ['./hardhat/v3/plugin/pkg'],
    'DEPSR-01.1': ['./hardhat/v3/fhevm-hardhat-template/pkg'],
    'DISTR-03.3': [TEMPLATE_PAYLOAD],
  });
  assert.match(
    messages(facts, 'DISTR-03.3')[TEMPLATE_PAYLOAD] ?? '',
    / \(@fhevm\/hardhat-plugin-v3 \.\/hardhat\/v2\/plugin\/pkg, gone file:\.\.\/gone\)$/,
  );
});

test('DISTR-04.1: two entries on one git.repository, spelled with .git or another case, are both reported', () => {
  const manifest = realManifest();
  const git = structuredClone(distributionOf(manifest, FORGE_PAYLOAD)['git']) as Record<string, unknown>;
  git['repository'] = 'https://github.com/Zama-AI/fhevm-forge.git';
  // Rendered, so the plugin's file: link to the npm-published v14 payload breaks no other rule.
  git['content'] = { kind: 'rendered' };
  distributionOf(manifest, './hardhat/v3/plugin/pkg')['git'] = git;

  assert.deepEqual(findings(factsOf(manifest)), { 'DISTR-04.1': [FORGE_PAYLOAD, './hardhat/v3/plugin/pkg'] });
});

test('DISTR-05.1: an npm-published package.json that sets private is reported, never one that is not npm-published', () => {
  const facts = factsOf(realManifest());
  facts.packages['./host-contracts-cleartext/v14/pkg']!.packageJson.private = false;
  facts.packages['./hardhat/v2/plugin/pkg']!.packageJson.private = true;
  facts.packages[TEMPLATE_PAYLOAD]!.packageJson.private = true;

  assert.deepEqual(findings(facts), { 'DISTR-05.1': ['./host-contracts-cleartext/v14/pkg'] });
  assert.match(messages(facts, 'DISTR-05.1')['./host-contracts-cleartext/v14/pkg'] ?? '', / \(private false\)$/);
});

type VersioningFacts = {
  releaseLine?: string;
  releaseLineNote?: string;
  packages: Record<string, { central?: string; generationLine?: string }>;
};

test('the versioning facts: central on each published entry, generationLine, and the one releaseLine', () => {
  const facts = celFacts(SOURCE_WORKSPACE, realManifest() as NpmManifest) as unknown as VersioningFacts;

  assert.equal(facts.packages['./hardhat/v3/plugin/pkg']?.central, '0.14.2');
  assert.equal(facts.packages['./host-contracts-cleartext/v13/pkg']?.central, '0.13.1');
  assert.equal('central' in (facts.packages['.'] ?? {}), false);
  assert.equal(facts.packages['./host-contracts-cleartext/v14/pkg']?.generationLine, '0.14');
  assert.equal(facts.packages['./host-contracts-cleartext/v13/pkg']?.generationLine, '0.13');
  assert.equal('generationLine' in (facts.packages['./hardhat/v3/plugin/pkg'] ?? {}), false);
  assert.equal(facts.releaseLine, '0.14');
  assert.equal(facts.releaseLineNote, undefined);
});

test('releaseLine is absent, with a note, for no generations, a never-released current one, or two lines', () => {
  const noteOf = (manifest: Manifest) => {
    const facts = celFacts(SOURCE_WORKSPACE, manifest as NpmManifest) as unknown as VersioningFacts;
    assert.equal(facts.releaseLine, undefined);
    return facts.releaseLineNote;
  };

  const none = realManifest();
  delete (none as { generations?: unknown }).generations;
  assert.equal(noteOf(none), 'no generations');

  const zombie = realManifest();
  zombie.generations!['host-contracts-cleartext']!.current = './host-contracts-cleartext/v15';
  assert.equal(noteOf(zombie), 'every current generation will never be released');

  const two = realManifest();
  (two.generations as Record<string, unknown>)['other'] = { current: './host-contracts-cleartext/v13' };
  assert.equal(noteOf(two), 'the current generations name more than one line: 0.13, 0.14');
});

test('a never-released generation has no generationLine; a manifest field named like a top-level fact throws', () => {
  // A previous generation in a v15 folder, which will never be released: its entry is in it, with no line.
  const zombie = realManifest();
  zombie.packages['./host-contracts-cleartext/v15/pkg'] = structuredClone(
    zombie.packages['./host-contracts-cleartext/v13/pkg']!,
  );
  zombie.generations!['host-contracts-cleartext']!.previous!.path = './host-contracts-cleartext/v15';
  const facts = celFacts(SOURCE_WORKSPACE, zombie as NpmManifest) as unknown as VersioningFacts;
  assert.equal('generationLine' in (facts.packages['./host-contracts-cleartext/v15/pkg'] ?? {}), false);
  assert.equal(facts.packages['./host-contracts-cleartext/v14/pkg']?.generationLine, '0.14');

  const clash = realManifest() as Manifest & { releaseLine?: string };
  clash.releaseLine = '9.9';
  assert.throws(
    () => celFacts(SOURCE_WORKSPACE, clash as NpmManifest),
    /holds 'releaseLine', a field the CEL facts derive/,
  );
});

test('with no versions.json the facts carry no central, and still load', () => {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-no-versions-'));
  try {
    const facts = celFacts(root, realManifest() as NpmManifest) as unknown as VersioningFacts;
    assert.equal(
      Object.values(facts.packages).some((entry) => 'central' in entry),
      false,
    );
    assert.equal(facts.releaseLine, '0.14');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

/** The versioning facts of `facts`, for a mutant to change. */
function versioning(facts: Facts): VersioningFacts {
  return facts as unknown as VersioningFacts;
}

test('VERSR-01.4: a v<N> payload at 0.<N-1>.5, or another payload off the release line, is reported', () => {
  const facts = factsOf(realManifest());
  versioning(facts).packages['./host-contracts-cleartext/v14/pkg']!.central = '0.13.5';
  versioning(facts).packages['./hardhat/v3/plugin/pkg']!.central = '0.15.0';

  assert.deepEqual(findings(facts), {
    'VERSR-01.4': ['./host-contracts-cleartext/v14/pkg', './hardhat/v3/plugin/pkg'],
    'VERSR-02.1': ['./host-contracts-cleartext/v14/pkg', './hardhat/v3/plugin/pkg'],
  });
  assert.match(
    messages(facts, 'VERSR-01.4')['./host-contracts-cleartext/v14/pkg'] ?? '',
    / \(0\.13\.5, not on 0\.14\)$/,
  );
});

test('VERSR-01.4: with no release line, a previous payload off its own line is reported, any other is not', () => {
  const facts = factsOf(realManifest());
  delete versioning(facts).releaseLine;
  versioning(facts).releaseLineNote = 'no generations';
  versioning(facts).packages['./host-contracts-cleartext/v13/pkg']!.central = '0.12.1';
  versioning(facts).packages['./hardhat/v3/plugin/pkg']!.central = '0.15.0';

  assert.deepEqual(findings(facts), {
    'VERSR-01.4': ['./host-contracts-cleartext/v13/pkg'],
    'VERSR-02.1': ['./host-contracts-cleartext/v13/pkg', './hardhat/v3/plugin/pkg'],
  });
});

test('VERSR-01.4: a central version 0.0.0 passes in CEL; its exemption before the first release is TypeScript', () => {
  const facts = factsOf(realManifest());
  versioning(facts).packages['./hardhat/v3/plugin/pkg']!.central = '0.0.0';

  assert.deepEqual(findings(facts), { 'VERSR-02.1': ['./hardhat/v3/plugin/pkg'] });
});

test('decision 48: with no central version, VERSR-01.4 alone is not decided; every other rule still runs', () => {
  const facts = factsOf(realManifest());
  for (const entry of Object.values(versioning(facts).packages)) delete entry.central;
  facts.packages['./hardhat/v3/plugin/pkg']!.packageJson.name = facts.packages['./hardhat/v2/plugin/pkg']!.packageJson
    .name as string;

  const result = celEvaluation(RULES, facts);
  assert.deepEqual(
    result.undecided.map((each) => each.id),
    ['VERSR-01.4'],
  );
  assert.match(result.undecided[0]?.reason ?? '', /^VERSR-01\.4: the CEL rule cannot be evaluated/);
  assert.deepEqual(
    result.violations.map((violation) => violation.packageKey),
    [
      './hardhat/v2/plugin/pkg',
      './hardhat/v3/plugin/pkg',
      './hardhat/v3/plugin/pkg',
      './hardhat/v3/plugin/pkg',
      './hardhat/v3/fhevm-hardhat-template/pkg',
      './hardhat/v3/e2e',
    ],
  );
  // celFindings, for the callers that decide one rule, still throws: after every rule ran.
  assert.throws(() => celFindings(RULES, facts), /^Error: VERSR-01\.4: the CEL rule cannot be evaluated/);
});

test('check cel prints its findings and the rules it cannot decide, then exits 2 through its error', () => {
  const root = rulesWorkspace();
  try {
    const manifest = realManifest();
    assert.throws(
      () => checkCel({ workspaceRoot: root, manifest: manifest as NpmManifest }),
      (error: Error) => {
        assert.match(
          error.message,
          /^check cel: not decided: VERSR-01\.4 \(VERSR-01\.4: the CEL rule cannot be evaluated/m,
        );
        return true;
      },
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the tag of every CEL rule names a live rule: a finding never reports under a retired one', () => {
  const stale = RULES.filter((rule) => rule.tag !== undefined && ruleFileState(rule.tag as RuleId) !== 'live').map(
    (rule) => `${rule.id} (tag ${String(rule.tag)})`,
  );

  assert.deepEqual(stale, []);
});

test('TOOLR-02.1: missing foundry.version in manifest is reported in CEL', () => {
  const manifest = realManifest();
  delete (manifest as { foundry?: unknown }).foundry;
  assert.deepEqual(findings(factsOf(manifest)), { 'TOOLR-02.1': ['./npm-manifest.json'] });
});

test('TOOLR-03.1..03.4: missing hygiene, compile, generate round-trip, and clean scripts are reported in CEL', () => {
  const facts = factsOf(realManifest());
  const pkgScripts = facts.packages['./hardhat/v2/plugin']!.packageJson.scripts as Record<string, string>;
  delete pkgScripts.lint;
  delete pkgScripts.compile;
  delete pkgScripts.clean;
  pkgScripts['generate:extra'] = 'echo gen';

  const result = findings(facts);
  assert.deepEqual(result['TOOLR-03.1'], ['./hardhat/v2/plugin']);
  assert.deepEqual(result['TOOLR-03.2'], ['./hardhat/v2/plugin']);
  assert.deepEqual(result['TOOLR-03.3'], ['./hardhat/v2/plugin']);
  assert.deepEqual(result['TOOLR-03.4'], ['./hardhat/v2/plugin']);
});

test('TOOLR-06.1 and TOOLR-06.2: test-ports.config.json group set, range, ordering, and contiguity are reported in CEL', () => {
  const facts = factsOf(realManifest()) as Facts & {
    testPorts: {
      expectedGroups: string[];
      currentGroups: string[];
      groups: Array<{
        index: number;
        name: string;
        first: number;
        last: number;
        ports: Array<{ index: number; name: string; port: number }>;
      }>;
    };
  };
  facts.testPorts.groups.push({
    index: facts.testPorts.groups.length,
    name: 'stray-group',
    first: 8700,
    last: 8710,
    ports: [{ index: 0, name: 'a', port: 9999 }],
  });

  const result = findings(facts);
  assert.deepEqual(result['TOOLR-06.1'], ['./test-ports.config.json']);
  assert.deepEqual(result['TOOLR-06.2'], ['./test-ports.config.json', './test-ports.config.json']);
});

test('VENDI-19: VENDR-01.1.cel catches overlapping local or pinned vendored copies across two entries', () => {
  // Two entries writing the same file at the same workspace path:
  // ./host-contracts-cleartext/v14/pkg already copies ./ts/cleartext-config.ts;
  // adding ./pkg/ts/cleartext-config.ts on ./host-contracts-cleartext/v14 must fail VENDR-01.1.
  const manifest = realManifest();
  const devEntry = manifest.packages['./host-contracts-cleartext/v14']!;
  devEntry.vendored = [
    ...(devEntry.vendored ?? []),
    {
      relPath: './pkg/ts',
      files: ['cleartext-config.ts'],
      source: './common-vendored/src',
      reason: 'dev-package',
    },
  ];
  const localOverlap = findings(factsOf(manifest));
  assert.ok(localOverlap['VENDR-01.1']?.includes('./host-contracts-cleartext/v14'));
  assert.ok(localOverlap['VENDR-01.1']?.includes('./host-contracts-cleartext/v14/pkg'));

  // A local copy on dev entry sitting under its published entry's pinned copy:
  const manifest2 = realManifest();
  const devEntry2 = manifest2.packages['./host-contracts-cleartext/v14']!;
  devEntry2.vendored = [
    ...(devEntry2.vendored ?? []),
    {
      relPath: './pkg/src/contracts/extra',
      files: ['a.sol'],
      source: './common-vendored/src',
      reason: 'dev-package',
    },
  ];
  const pinOverlap = findings(factsOf(manifest2));
  assert.ok(pinOverlap['VENDR-01.1']?.includes('./host-contracts-cleartext/v14/pkg'));
});
