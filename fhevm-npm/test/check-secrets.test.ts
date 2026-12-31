import type { TestContext } from 'node:test';
import type { SecretHit } from '../base/checks/secret-shapes.ts';
import type { AcceptedSecret, SecretsInspection } from '../base/checks/secrets.ts';
import type { Violation } from '../base/diagnostics.ts';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { secretHitsOfFile, shownValue } from '../base/checks/secret-shapes.ts';
import { ACCEPTED_SECRETS_FILE, inspectSecrets } from '../base/checks/secrets.ts';

// Every value below is made up, and built here from parts: `check secrets` reads this file too.
const LETTERS_AND_DIGITS = 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8s9T0';
const GITHUB_TOKEN = ['ghp', LETTERS_AND_DIGITS].join('_');
const PRIVATE_KEY = `0x${'ab12'.repeat(16)}`;
const PHRASE_PARTS = 'zebra,zoo,zone,zero,youth,young,you,yellow,year,yard,wrong,write'.split(',');
const PHRASE = PHRASE_PARTS.join(' ');
const WITH_PASSWORD = ['https://me', 'hunter2@'].join(':');
const HOME = ['', 'Users', 'somebody'].join('/');

type Workspace = Readonly<Record<string, string>>;

/**
 * The hits in a text, as `<shape> | <value>`.
 */
function _hitsIn(text: string, path: string = 'pkg/src/a.ts'): readonly string[] {
  return secretHitsOfFile({
    path,
    text,
  }).map((hit: SecretHit) => `${hit.shape} | ${hit.value}`);
}

/**
 * The check on a new git repository that holds these files and accepts these values.
 */
function _inspect(t: TestContext, files: Workspace, accepted: readonly AcceptedSecret[] = []): SecretsInspection {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-secrets-'));
  t.after(() => {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  });
  execFileSync('git', ['init', '--quiet', root]);

  const all: Workspace = {
    [ACCEPTED_SECRETS_FILE]: JSON.stringify({ accepted }),
    ...files,
  };

  for (const [path, text] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }

  return inspectSecrets(root);
}

function _messages(inspection: SecretsInspection): readonly string[] {
  return inspection.violations.map((violation: Violation) => `${violation.packageKey}: ${violation.message}`);
}

function _entry(value: string, files: readonly string[]): AcceptedSecret {
  return {
    value,
    files,
    origin: 'this test',
    reason: 'made up',
  };
}

////////////////////////////////////////////////////////////////////////////////
// What a secret looks like
////////////////////////////////////////////////////////////////////////////////

test('an API token is found in a comment, in a string and in a configuration', () => {
  const tokens = [
    GITHUB_TOKEN,
    ['npm', LETTERS_AND_DIGITS.slice(0, 36)].join('_'),
    ['AKIA', 'ABCDEFGH12345678'].join(''),
    ['xoxb', '123456789012', 'abcdef'].join('-'),
    ['sk', 'ant', LETTERS_AND_DIGITS].join('-'),
  ];

  for (const token of tokens) {
    assert.deepEqual(_hitsIn(`// the token is ${token}, for now`), [`API token | ${token}`]);
    assert.deepEqual(_hitsIn(`//registry.npmjs.org/:_auth=${token}`), [`API token | ${token}`]);
  }
});

test('a key inside a URL is found: in the path, in a parameter, or as a password', () => {
  const key = LETTERS_AND_DIGITS.slice(0, 32);
  const inPath = ['https://sepolia.infura.io', 'v3', key].join('/');
  const afterHost = ['https://side.quiknode.pro', key].join('/');

  assert.deepEqual(_hitsIn(`const url = '${inPath}';`), [`key in a URL | ${inPath}`]);
  assert.deepEqual(_hitsIn(`rpc: ${afterHost}/`), [`key in a URL | ${afterHost}`]);
  assert.deepEqual(_hitsIn(`https://api.example.org/api?chain=1&apikey=${key}`), [`key in a URL | &apikey=${key}`]);
  assert.deepEqual(_hitsIn(`git clone ${WITH_PASSWORD}example.org/a.git`), [`key in a URL | ${WITH_PASSWORD}`]);
});

test('a URL without a key is not found: a placeholder, a variable, a branch, a package', () => {
  assert.deepEqual(_hitsIn('https://sepolia.infura.io/v3/<your key>'), []);
  assert.deepEqual(_hitsIn('https://sepolia.infura.io/v3/YOUR_INFURA_API_KEY_HERE'), []);
  assert.deepEqual(_hitsIn('`https://x-access-token:${PUSH_TOKEN}@github.com/a/b.git`'), []);
  assert.deepEqual(_hitsIn('https://api.etherscan.io/v2/api?chainid=1&apikey=${key}'), []);
  assert.deepEqual(_hitsIn('https://github.com/a/b/tree/release/0.14.x/hardhat/v3/fhevm-hardhat-template'), []);
});

test('a private key is found next to a word that names it, on its line or on the line before', () => {
  const found = [`private key | ${PRIVATE_KEY}`];

  assert.deepEqual(_hitsIn(`const PRIVATE_KEY = '${PRIVATE_KEY}';`), found);
  assert.deepEqual(_hitsIn(`privateKeyToAccount('${PRIVATE_KEY}')`), found);
  assert.deepEqual(_hitsIn(`new ethers.Wallet('${PRIVATE_KEY}')`), found);
  assert.deepEqual(_hitsIn(`vm.addr(${PRIVATE_KEY});`), found);
  assert.deepEqual(_hitsIn(`// The deployer key:\n// ${PRIVATE_KEY}`), found);
  assert.deepEqual(_hitsIn(`PRIVATE_KEY=${PRIVATE_KEY.slice(2)}`), [`private key | ${PRIVATE_KEY.slice(2)}`]);
});

test('64 digits that nothing calls a private key are a hash or a storage slot', () => {
  assert.deepEqual(_hitsIn(`bytes32 private constant SLOT = ${PRIVATE_KEY};`), []);
  assert.deepEqual(_hitsIn(`const txHash = '${PRIVATE_KEY}';`), []);
});

test('a private key block is found', () => {
  const block = ['-----BEGIN', 'RSA PRIVATE', 'KEY-----'].join(' ');

  assert.deepEqual(_hitsIn(`${block}\nMIIE\n`), [`private key block | ${block}`]);
});

test('a recovery phrase is found alone, and inside a sentence', () => {
  const found = [`recovery phrase | ${PHRASE}`];

  assert.deepEqual(_hitsIn(`MNEMONIC="${PHRASE}"`), found);
  assert.deepEqual(_hitsIn(`// It comes from ${PHRASE} and the index 5.`), found);
  assert.deepEqual(_hitsIn(PHRASE_PARTS.slice(1).join(' ')), [], 'eleven words are no recovery phrase');
});

test('a long sentence is not a recovery phrase', () => {
  assert.deepEqual(_hitsIn('// adds the files that upstream added and removes the files that upstream dropped'), []);
});

test('a password or a key is found when a file gives it a value, and not when a variable does', () => {
  const password = ['correct', 'horse', '42'].join('-');

  assert.deepEqual(_hitsIn(`password: '${password}'`), [`password or key given a value | ${password}`]);
  assert.deepEqual(_hitsIn(`ETHERSCAN_API_KEY=${LETTERS_AND_DIGITS}`), [
    `password or key given a value | ${LETTERS_AND_DIGITS}`,
  ]);
  assert.deepEqual(_hitsIn('ETHERSCAN_API_KEY=settings.explorers.key2'), []);
  assert.deepEqual(_hitsIn('token: ${{ secrets.NPM_TOKEN }}'), []);
  assert.deepEqual(_hitsIn('ETHERSCAN_API_KEY='), []);
});

test('a host that a public reader cannot open is found', () => {
  const page = ['www', 'notion', 'so'].join('.');
  const node = ['node7', 'corp'].join('.');
  const address = ['192', '168', '1', '20'].join('.');

  assert.deepEqual(_hitsIn(`// see https://${page}/zama/Some-page`), [`private host | ${page}`]);
  assert.deepEqual(_hitsIn(`// see ${page}/zama/Some-page`), [`private host | ${page}`]);
  assert.deepEqual(_hitsIn(`RPC=http://${node}:8545`), [`private host | ${node}`]);
  assert.deepEqual(_hitsIn(`RPC=http://${address}:8545`), [`private host | ${address}`]);
  assert.deepEqual(_hitsIn('http://127.0.0.1:8545 https://github.com import x from "./a.internal"'), []);
});

test('a folder of a person is found', () => {
  assert.deepEqual(_hitsIn(`at f (${HOME}/src/a.ts:36:11)`), [`personal folder | ${HOME}`]);
  assert.deepEqual(_hitsIn('GET /api/home/page and docs/home/page'), []);
});

test('a file whose name says that it holds a secret is found, and an example is not', () => {
  for (const path of ['.env', 'hardhat/v3/.env.local', 'certs/server.pem', 'id_ed25519'])
    assert.deepEqual(_hitsIn('', path), [`secret file | ${path}`]);

  for (const path of ['.env.example', 'pkg/src/key.ts', 'id_ed25519.pub']) assert.deepEqual(_hitsIn('', path), []);
});

test('a file of one very long line is read quickly', () => {
  const bytecode = `hex"${'60ab'.repeat(500_000)}"; ${'a.'.repeat(200_000)} ${'word '.repeat(100_000)}`;
  const start = performance.now();
  secretHitsOfFile({
    path: 'a.sol',
    text: bytecode,
  });

  assert.ok(performance.now() - start < 5_000, `it took ${(performance.now() - start).toFixed(0)}ms`);
});

test('a report shows the start of a secret and never all of it', () => {
  const texts = [
    `PRIVATE_KEY=${PRIVATE_KEY}`,
    GITHUB_TOKEN,
    PHRASE,
    ['https://sepolia.infura.io', 'v3', LETTERS_AND_DIGITS].join('/'),
    `${WITH_PASSWORD}example.org`,
    `?token=${LETTERS_AND_DIGITS}`,
    `password='${LETTERS_AND_DIGITS}'`,
  ];

  for (const text of texts) {
    const [hit] = secretHitsOfFile({
      path: 'a.txt',
      text,
    });
    assert.ok(hit, text);

    const shown = shownValue(hit);
    assert.ok(!shown.includes(hit.value), shown);
    assert.doesNotMatch(shown, /hunter2|a1B2c|ab12ab|zebra zoo/);
  }
});

////////////////////////////////////////////////////////////////////////////////
// The files, and the accepted values
////////////////////////////////////////////////////////////////////////////////

test('a secret fails the check, with its file and its line, whatever the file', (t: TestContext) => {
  const inspection = _inspect(t, {
    'pkg/src/A.sol': `// one\n// two\n// ${GITHUB_TOKEN}\n`,
    'docs/a.md': PHRASE,
    'package-lock.json': JSON.stringify({ resolved: `${HOME}/a.tgz` }),
    '.github/workflows/é.yml': `run: curl ${HOME}/b`,
  });
  const messages = _messages(inspection);

  assert.equal(messages.length, 4, messages.join('\n'));
  assert.ok(messages.some((message: string) => message.startsWith('./pkg/src/A.sol: line 3, API token')));
  assert.ok(messages.some((message: string) => message.startsWith('./docs/a.md: line 1, recovery phrase')));
  assert.ok(messages.some((message: string) => message.startsWith('./package-lock.json: line 1')));
  assert.ok(messages.some((message: string) => message.startsWith('./.github/workflows/é.yml: line 1')));
});

test('a file that git ignores is not read', (t: TestContext) => {
  assert.deepEqual(
    _messages(
      _inspect(t, {
        '.gitignore': '.env\n',
        '.env': `PRIVATE_KEY=${PRIVATE_KEY}`,
      }),
    ),
    [],
  );
});

test('an accepted value passes in its files, and fails in any other', (t: TestContext) => {
  const files = {
    'docs/a.md': PHRASE,
    'pkg/a.ts': `'${PHRASE}'`,
  };
  const inspection = _inspect(t, files, [_entry(PHRASE, ['docs/**'])]);

  assert.deepEqual(
    inspection.violations.map((violation: Violation) => violation.packageKey),
    ['./pkg/a.ts'],
  );
  assert.ok(inspection.acceptedHits.some((line: string) => line.startsWith('accepted: ./docs/a.md:1')));
});

test('two stars cover every file, one in a folder that starts with a dot included', (t: TestContext) => {
  assert.deepEqual(_messages(_inspect(t, { '.github/a.yml': PHRASE }, [_entry(PHRASE, ['**'])])), []);
});

test('an entry, or one of its globs, that covers nothing any more fails', (t: TestContext) => {
  const messages = _messages(
    _inspect(t, { 'docs/a.md': PHRASE }, [_entry(PHRASE, ['docs/**', 'pkg/**']), _entry(HOME, ['**'])]),
  );

  assert.equal(messages.length, 2, messages.join('\n'));
  assert.match(messages[0] ?? '', /no file of 'pkg\/\*\*' holds the value/);
  assert.match(messages[1] ?? '', /no file of '\*\*' holds the value '\/Users\/somebody'/);
});

test('a value with two entries fails', (t: TestContext) => {
  const messages = _messages(_inspect(t, { 'a.md': PHRASE }, [_entry(PHRASE, ['a.md']), _entry(PHRASE, ['**'])]));

  assert.equal(messages.length, 1, messages.join('\n'));
  assert.match(messages[0] ?? '', /has two entries/);
});

test('a list that cannot be read fails the check instead of accepting nothing', (t: TestContext) => {
  for (const text of ['{', '{}', 'null', JSON.stringify({ accepted: [{ value: PHRASE }] })]) {
    const inspection = _inspect(t, { [ACCEPTED_SECRETS_FILE]: text });
    assert.equal(inspection.violations.length, 1, text);
    assert.equal(inspection.violations[0]?.packageKey, `./${ACCEPTED_SECRETS_FILE}`);
  }
});
