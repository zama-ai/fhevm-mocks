import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { lockfileRows, downloadedNodes, lockfilePackages } from '../base/checks/lockfile-files.ts';
import {
  decideLockr01,
  decideLockr02,
  decideLockr03,
  decideLockr04,
  decideLockr05,
} from '../base/checks/lockfiles-rules.ts';
import { makefileInstallViolations } from '../base/checks/makefile-installs.ts';
import { safechainExclusionViolations } from '../base/checks/safechain-exclusions.ts';
import { validateLockfileExtraneous } from '../base/checks/extraneous.ts';
import { loadPackages } from '../base/npm.ts';
import type { Packument } from '../base/registry-age.ts';
import { type NpmManifest, loadNpmManifest } from '../manifest.ts';
import { type CheckItem, checkRule, checkRuleReply } from '../commands/check-rule.ts';

const SOURCE = fileURLToPath(new URL('../../../', import.meta.url));
const CONSUMER_LOCK = 'hardhat/v3/plugin/test-consumer/esm/package-lock.json';
const NOW = new Date('2026-12-17T12:00:00Z');

/** The files the Lockfiles checks read: the manifest, versions.json, the Makefile, the workflows, each package.json and lockfile. */
const READ =
  /^(npm-manifest\.json|versions\.json|Makefile|\.github\/workflows\/.+\.ya?ml|(.+\/)?package(-lock)?\.json)$/;

type Tree = { readonly root: string; readonly manifest: NpmManifest; readonly cleanup: () => void };

/** A copy of the real tree's files that the checks read, in a fresh git repository; `git` false leaves git out. */
function copyTree(options: { readonly git?: boolean } = {}): Tree {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-lockfiles-'));
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
    cwd: SOURCE,
    encoding: 'utf8',
  })
    .split('\0')
    .filter((file) => READ.test(file));
  for (const file of files) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    cpSync(join(SOURCE, file), join(root, file));
  }
  if (options.git !== false) execFileSync('git', ['init', '--quiet', root]);
  return {
    root,
    manifest: loadNpmManifest(join(root, 'npm-manifest.json')),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

function edit(root: string, file: string, change: (text: string) => string): void {
  writeFileSync(join(root, file), change(readFileSync(join(root, file), 'utf8')));
}

function editJson(root: string, file: string, change: (value: Record<string, any>) => void): void {
  const value = JSON.parse(readFileSync(join(root, file), 'utf8')) as Record<string, any>;
  change(value);
  writeFileSync(join(root, file), `${JSON.stringify(value, undefined, 2)}\n`);
}

function lines(decision: {
  readonly violations: readonly { readonly subRule?: string; readonly packageKey: string }[];
}): string[] {
  return decision.violations.map((violation) => `${String(violation.subRule)} ${violation.packageKey}`);
}

test('the real tree holds every Lockfiles rule that needs no network', () => {
  const tree = copyTree();
  try {
    assert.deepEqual(decideLockr01(tree.root, tree.manifest), { violations: [], undecided: [] });
    assert.deepEqual(decideLockr02(tree.root), { violations: [], undecided: [] });
    assert.deepEqual(decideLockr03(tree.root, tree.manifest), { violations: [], undecided: [] });
    assert.deepEqual(safechainExclusionViolations(tree.root), []);
  } finally {
    tree.cleanup();
  }
});

test('list-lockfiles: each committed lockfile, its holder, its kind, and the consumer lockfiles', () => {
  const tree = copyTree();
  try {
    const rows = lockfileRows(tree.root, tree.manifest) ?? [];
    assert.ok(rows.some((row) => row.path === './package-lock.json' && row.kind === 'workspace-root' && !row.consumer));
    assert.ok(rows.some((row) => row.path === './fhevm-npm/package-lock.json' && row.kind === undefined));
    assert.ok(rows.some((row) => row.path === `./${CONSUMER_LOCK}` && row.kind === 'standalone' && row.consumer));
    assert.ok(rows.every((row) => row.path.endsWith('/package-lock.json')));
  } finally {
    tree.cleanup();
  }
});

test('LOCKD-03: a downloaded node has an http(s) resolved; a link, a file:, a git+ node or none is not', () => {
  const packages = lockfilePackages(
    JSON.stringify({
      packages: {
        '': { name: 'root' },
        'node_modules/a': { version: '1.0.0', resolved: 'https://registry.npmjs.org/a/-/a-1.0.0.tgz' },
        'node_modules/alias': { name: 'real', version: '2.0.0', resolved: 'HTTP://proxy/real/-/real-2.0.0.tgz' },
        'node_modules/link': { link: true, resolved: 'pkg' },
        'node_modules/local': { version: '1.0.0', resolved: 'file:../local' },
        'node_modules/git': { version: '1.0.0', resolved: 'git+ssh://git@github.com/x/y.git#abc' },
        'node_modules/bundled': { version: '1.0.0', inBundle: true },
      },
    }),
  );
  assert.deepEqual(
    downloadedNodes(packages ?? {}).map((node) => `${node.key} ${node.name}@${String(node.version)}`),
    ['node_modules/a a@1.0.0', 'node_modules/alias real@2.0.0'],
  );
  assert.equal(lockfilePackages('{"lockfileVersion":1,"dependencies":{}}'), undefined);
  assert.equal(lockfilePackages('not json'), undefined);
});

test('LOCKR-01.1: a consumer lockfile that git ignores is missing (check lockfiles only tests that the file exists)', () => {
  const tree = copyTree();
  try {
    writeFileSync(join(tree.root, '.gitignore'), `${CONSUMER_LOCK}\n`);
    assert.deepEqual(lines(decideLockr01(tree.root, tree.manifest)), [`LOCKR-01.1 ./${CONSUMER_LOCK}`]);
  } finally {
    tree.cleanup();
  }
});

test('LOCKR-01.2: a lockfile in the folder of a member is reported; one in a subfolder of an entry is not LOCKR-01', () => {
  const tree = copyTree();
  try {
    cpSync(join(tree.root, 'package-lock.json'), join(tree.root, 'common', 'package-lock.json'));
    mkdirSync(join(tree.root, 'common', 'sub'), { recursive: true });
    cpSync(join(tree.root, 'package-lock.json'), join(tree.root, 'common', 'sub', 'package-lock.json'));
    assert.deepEqual(lines(decideLockr01(tree.root, tree.manifest)), ['LOCKR-01.2 ./common/package-lock.json']);
  } finally {
    tree.cleanup();
  }
});

test('LOCKR-01 and LOCKR-02 are not decided when git cannot list the lockfiles', () => {
  const tree = copyTree({ git: false });
  try {
    assert.match(decideLockr01(tree.root, tree.manifest).undecided.join('\n'), /git cannot list/);
    assert.match(decideLockr02(tree.root).undecided.join('\n'), /git cannot list/);
  } finally {
    tree.cleanup();
  }
});

test('LOCKR-02.1: an extraneous node in fhevm-npm/package-lock.json, which check extraneous never reads', () => {
  const tree = copyTree();
  try {
    editJson(tree.root, 'fhevm-npm/package-lock.json', (lock) => {
      lock.packages['node_modules/ajv'].extraneous = true;
    });
    assert.deepEqual(validateLockfileExtraneous(loadPackages(tree.root, tree.manifest)), []);
    assert.deepEqual(lines(decideLockr02(tree.root)), ['LOCKR-02.1 ./fhevm-npm/package-lock.json']);
  } finally {
    tree.cleanup();
  }
});

test('LOCKR-02.2: a proxy URL in the docs site lockfile; a file named old-package-lock.json is no lockfile', () => {
  const tree = copyTree();
  try {
    const proxy = (text: string): string =>
      text.replace('https://registry.npmjs.org/', 'https://zama.firewall.socket.dev/');
    edit(tree.root, 'foundry/forge-fhevm-std/docs-site/package-lock.json', proxy);
    writeFileSync(
      join(tree.root, 'fhevm-npm', 'old-package-lock.json'),
      proxy(readFileSync(join(tree.root, 'fhevm-npm/package-lock.json'), 'utf8')),
    );
    assert.deepEqual(lines(decideLockr02(tree.root)), [
      'LOCKR-02.2 ./foundry/forge-fhevm-std/docs-site/package-lock.json',
    ]);
  } finally {
    tree.cleanup();
  }
});

test('LOCKR-02.3: a lockfile with no packages object, or no JSON', () => {
  const tree = copyTree();
  try {
    writeFileSync(join(tree.root, 'fhevm-npm/package-lock.json'), '{"lockfileVersion":1,"dependencies":{}}\n');
    writeFileSync(join(tree.root, 'foundry/forge-fhevm-std/docs-site/package-lock.json'), 'not json\n');
    assert.deepEqual(lines(decideLockr02(tree.root)).sort(), [
      'LOCKR-02.3 ./fhevm-npm/package-lock.json',
      'LOCKR-02.3 ./foundry/forge-fhevm-std/docs-site/package-lock.json',
    ]);
  } finally {
    tree.cleanup();
  }
});

test('LOCKR-03.1: a payload node resolved to no published package folder; a version line is VERSR-02.4, not LOCKR-03', () => {
  const tree = copyTree();
  try {
    editJson(tree.root, CONSUMER_LOCK, (lock) => {
      const key = Object.keys(lock.packages).find((node) => node.endsWith('node_modules/@fhevm/hardhat-plugin-v3'));
      assert.ok(key);
      lock.packages[key].resolved = 'file:../../../../../common';
    });
    const found = lines(decideLockr03(tree.root, tree.manifest));
    assert.ok(
      found.includes(`LOCKR-03.1 ./${CONSUMER_LOCK.replace('/package-lock.json', '')}/package-lock.json`),
      found.join('\n'),
    );
    assert.ok(
      found.every((line) => line.startsWith('LOCKR-03.')),
      found.join('\n'),
    );
  } finally {
    tree.cleanup();
  }
});

test('LOCKR-04.2: a required node missing from an installed tree is a finding', () => {
  const tree = copyTree();
  try {
    const packages = lockfilePackages(readFileSync(join(tree.root, 'package-lock.json'), 'utf8'))!;
    const nodeOf = (wanted: (node: Record<string, unknown>) => boolean): string =>
      Object.entries(packages).find(
        ([key, node]) =>
          /^node_modules\/[^/]+$/.test(key) && node.link !== true && node.os === undefined && wanted(node),
      )![0];
    const required = nodeOf((node) => node.optional !== true && node.devOptional !== true);
    // An installed root: every path exists but the required node, and the files are read from the copy.
    const reader = {
      read: (file: string) => {
        try {
          return readFileSync(file, 'utf8');
        } catch {
          return undefined;
        }
      },
      exists: (path: string) => path !== join(tree.root, required, 'package.json'),
    };
    const decision = decideLockr04(tree.root, tree.manifest, { platform: { os: 'darwin', cpu: 'arm64' }, reader });
    assert.deepEqual(
      decision.violations
        .filter((violation) => violation.subRule !== 'LOCKR-04.3')
        .map((v) => `${String(v.subRule)} ${v.packageKey}`),
      ['LOCKR-04.2 ./package-lock.json'],
    );
    assert.match(
      decision.violations.find((v) => v.subRule === 'LOCKR-04.2')!.message,
      new RegExp(`'${required}'.*npm ci`),
    );
  } finally {
    tree.cleanup();
  }
});

test('LOCKR-04.3: make install runs no check after its installs; the check line, or a lock-only install, satisfies it', () => {
  const tree = copyTree();
  try {
    const found = makefileInstallViolations(tree.root, tree.manifest);
    assert.deepEqual(
      found.map((violation) => `${String(violation.subRule)} ${violation.message.split(' and ')[0] ?? ''}`),
      ["LOCKR-04.3 target 'install' installs ., ./hardhat/v2, ./hardhat/v3"],
    );
    edit(tree.root, 'Makefile', (text) =>
      text.replace(
        /^(install:.*\n(?:\t.*\n)*?\tnpm --prefix \$\(DIR_HH_V3\) install\n)/m,
        '$1\t$(call run-fhevm-npm,check installed-optionals)\n',
      ),
    );
    assert.deepEqual(makefileInstallViolations(tree.root, tree.manifest), []);
    edit(tree.root, 'Makefile', (text) =>
      text.replace(
        '\t$(call run-fhevm-npm,check installed-optionals)\n',
        '\t-$(call run-fhevm-npm,check installed-optionals)\n',
      ),
    );
    assert.equal(makefileInstallViolations(tree.root, tree.manifest).length, 1, 'a check whose failure make ignores');
    edit(tree.root, 'Makefile', (text) => `${text}\nrelock:\n\tnpm install --package-lock-only\n`);
    assert.equal(makefileInstallViolations(tree.root, tree.manifest).length, 1, 'a lock-only install needs no check');
    assert.deepEqual(
      lines(decideLockr04(tree.root, tree.manifest)),
      [makefileInstallViolations(tree.root, tree.manifest)].flat().map((v) => `LOCKR-04.3 ${v.packageKey}`),
    );
  } finally {
    tree.cleanup();
  }
});

test('LOCKR-05.2: a workflow whose exemption list differs from the Makefile default', () => {
  const tree = copyTree();
  try {
    edit(tree.root, '.github/workflows/sdk-cleartext-publish-package.yml', (text) =>
      text.replace(
        "SAFE_CHAIN_NPM_MINIMUM_PACKAGE_AGE_EXCLUSIONS: '@fhevm/sdk,@fhevm/solidity'",
        "SAFE_CHAIN_NPM_MINIMUM_PACKAGE_AGE_EXCLUSIONS: '@fhevm/sdk'",
      ),
    );
    const found = safechainExclusionViolations(tree.root);
    assert.equal(found.length, 1);
    assert.match(found[0]?.packageKey ?? '', /^\.github\/workflows\/sdk-cleartext-publish-package\.yml:\d+$/);
    assert.equal(found[0]?.subRule, 'LOCKR-05.2');
  } finally {
    tree.cleanup();
  }
});

test('LOCKR-05.1: a young or malware version is a finding; an undated version, a node on another host or an unread malware list is not decided', async () => {
  const tree = copyTree();
  try {
    // One lockfile, five downloaded nodes; one is on another host.
    const lock = {
      lockfileVersion: 3,
      packages: {
        '': { name: 'fhevm-npm' },
        'node_modules/young': { version: '1.0.0', resolved: 'https://registry.npmjs.org/young/-/young-1.0.0.tgz' },
        'node_modules/bad': { version: '6.6.6', resolved: 'https://registry.npmjs.org/bad/-/bad-6.6.6.tgz' },
        'node_modules/ghost': { version: '0.0.1', resolved: 'https://registry.npmjs.org/ghost/-/ghost-0.0.1.tgz' },
        'node_modules/@fhevm/sdk': {
          version: '0.14.2',
          resolved: 'https://registry.npmjs.org/@fhevm/sdk/-/sdk-0.14.2.tgz',
        },
        'node_modules/proxied': { version: '2.0.0', resolved: 'https://proxy.example/proxied/-/proxied-2.0.0.tgz' },
      },
    };
    for (const file of execFileSync('git', ['ls-files', '--others', '--', ':(glob)**/package-lock.json'], {
      cwd: tree.root,
      encoding: 'utf8',
    })
      .split('\n')
      .filter(Boolean)) {
      rmSync(join(tree.root, file));
    }
    writeFileSync(join(tree.root, 'package-lock.json'), JSON.stringify(lock));
    const time = (name: string): Record<string, string> =>
      ({
        young: { '1.0.0': '2026-12-17T00:00:00Z' },
        bad: { '6.6.6': '2026-01-01T00:00:00Z' },
        ghost: {},
        '@fhevm/sdk': { '0.14.2': '2026-12-17T11:00:00Z' },
      })[name] ?? {};
    const fetchOne = async (name: string): Promise<Packument> => ({
      name,
      time: time(name),
      versions: [],
      deprecated: new Set(),
    });
    const decision = await decideLockr05(tree.root, {
      fetchOne,
      fetchMalware: async () => new Set(['bad@6.6.6']),
      now: NOW,
    });
    assert.deepEqual(lines(decision).sort(), ['LOCKR-05.1 ./package-lock.json', 'LOCKR-05.1 ./package-lock.json']);
    assert.match(decision.violations.map((v) => v.message).join('\n'), /young@1\.0\.0 was published/);
    assert.match(decision.violations.map((v) => v.message).join('\n'), /bad@6\.6\.6 is on Aikido's malware list/);
    assert.match(decision.undecided.join('\n'), /ghost@0\.0\.1: registry\.npmjs\.org records no publish time/);
    assert.match(
      decision.undecided.join('\n'),
      /node_modules\/proxied: resolved from https:\/\/proxy\.example\/.*LOCKR-02\.2/,
    );
    const unread = await decideLockr05(tree.root, {
      fetchOne,
      fetchMalware: async () => Promise.reject(new Error('offline')),
      now: NOW,
    });
    assert.match(unread.undecided.join('\n'), /malware list cannot be read \(offline\)/);
  } finally {
    tree.cleanup();
  }
});

// check --rule <ID> --json: the reply of the rule-book preamble, for the Lockfiles book. LOCKR-05 reads the network:
// no test here runs it through check --rule.

/** A copy of the tree with what check --rule also reads: the CEL rules and their books. */
function copyTreeForCheckRule(): Tree {
  const tree = copyTree();
  cpSync(join(SOURCE, 'fhevm-npm', 'engine', 'cel'), join(tree.root, 'fhevm-npm', 'engine', 'cel'), {
    recursive: true,
  });
  cpSync(join(SOURCE, 'rules'), join(tree.root, 'rules'), { recursive: true });
  cpSync(join(SOURCE, 'fhevm-npm', 'rules'), join(tree.root, 'fhevm-npm', 'rules'), { recursive: true });
  return tree;
}

/** The "prompt" item of a sub-rule that no script decides, as the reply gives it. */
function promptItem(subRule: string, freshSubagent: boolean): CheckItem {
  return {
    action: 'prompt',
    subRule: subRule as CheckItem['subRule'],
    text: `no script decides ${subRule}: run the prompt`,
    prompt: { file: `fhevm-npm/rules/lockfiles/checks/${subRule}.prompt.md`, freshSubagent },
  };
}

test('--json: LOCKR-02 and LOCKR-03 hold on the copy; LOCKR-01 is "undecided", its one item the prompt of LOCKR-01.3', async () => {
  const tree = copyTreeForCheckRule();
  try {
    for (const ruleId of ['LOCKR-02', 'LOCKR-03']) {
      const outcome = await checkRuleReply({ ruleId, workspaceRoot: tree.root });
      const text = JSON.stringify(outcome, undefined, 2);
      assert.ok('reply' in outcome, text);
      assert.deepEqual(outcome.reply, { rule: ruleId, result: 'holds', items: [] }, text);
    }

    const outcome = await checkRuleReply({ ruleId: 'LOCKR-01', workspaceRoot: tree.root });
    const text = JSON.stringify(outcome, undefined, 2);
    assert.ok('reply' in outcome, text);
    assert.deepEqual(
      outcome.reply,
      { rule: 'LOCKR-01', result: 'undecided', items: [promptItem('LOCKR-01.3', true)] },
      text,
    );
    assert.equal(outcome.exitCode, 2, text);
    // The prompt file exists in the validator's repository, and holds the prompt after its front matter.
    const prompt = readFileSync(join(SOURCE, 'fhevm-npm/rules/lockfiles/checks/LOCKR-01.3.prompt.md'), 'utf8');
    assert.match(prompt, /^---\nfreshSubagent: true\n---\n\n\S/);

    // Without --json, the prompt is a reason the rule is not decided.
    const lines = await checkRule({ ruleId: 'LOCKR-01', workspaceRoot: tree.root });
    assert.deepEqual(lines, {
      findings: [],
      undecided: [
        'LOCKR-01.3 is not decided by a script: run the prompt fhevm-npm/rules/lockfiles/checks/LOCKR-01.3.prompt.md',
      ],
      exitCode: 2,
    });
  } finally {
    tree.cleanup();
  }
});

test('--json: a broken LOCKR-01 is "broken": a "fix" item with its how-to, and the prompt of LOCKR-01.3', async () => {
  const tree = copyTreeForCheckRule();
  try {
    cpSync(join(tree.root, 'package-lock.json'), join(tree.root, 'common', 'package-lock.json'));

    const outcome = await checkRuleReply({ ruleId: 'LOCKR-01', workspaceRoot: tree.root });
    const text = JSON.stringify(outcome, undefined, 2);
    assert.ok('reply' in outcome, text);
    assert.equal(outcome.reply.result, 'broken', text);
    assert.equal(outcome.exitCode, 1, text);
    const [fix, prompt, ...rest] = outcome.reply.items;
    assert.equal(fix?.action, 'fix', text);
    assert.equal(fix?.subRule, 'LOCKR-01.2', text);
    assert.equal(fix?.place, './common/package-lock.json', text);
    assert.deepEqual(fix?.howtos, ['LOCKH-02'], text);
    assert.deepEqual(prompt, promptItem('LOCKR-01.3', true), text);
    assert.deepEqual(rest, [], text);
  } finally {
    tree.cleanup();
  }
});

test('--json: a proxy URL is a LOCKR-02.2 "fix" item with its how-to', async () => {
  const tree = copyTreeForCheckRule();
  try {
    edit(tree.root, 'foundry/forge-fhevm-std/docs-site/package-lock.json', (text) =>
      text.replace('https://registry.npmjs.org/', 'https://zama.firewall.socket.dev/'),
    );

    const outcome = await checkRuleReply({ ruleId: 'LOCKR-02', workspaceRoot: tree.root });
    const text = JSON.stringify(outcome, undefined, 2);
    assert.ok('reply' in outcome, text);
    assert.equal(outcome.reply.result, 'broken', text);
    assert.equal(outcome.reply.items.length, 1, text);
    assert.equal(outcome.reply.items[0]?.subRule, 'LOCKR-02.2', text);
    assert.deepEqual(outcome.reply.items[0]?.howtos, ['LOCKH-05'], text);
  } finally {
    tree.cleanup();
  }
});

test('the prompt files of the Lockfiles book: LOCKR-01.3 to a fresh subagent, LOCKR-05.3 and LOCKR-05.4 run by the agent itself', () => {
  for (const [subRule, fresh] of [
    ['LOCKR-01.3', true],
    ['LOCKR-05.3', false],
    ['LOCKR-05.4', false],
  ] as const) {
    const prompt = readFileSync(join(SOURCE, `fhevm-npm/rules/lockfiles/checks/${subRule}.prompt.md`), 'utf8');
    assert.match(prompt, new RegExp(`^---\\nfreshSubagent: ${String(fresh)}\\n---\\n\\n\\S`), subRule);
  }
});
