// Run: node --test eslint-plugin-fhevm-devex/*.test.mjs (from the workspace root).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';

import { ESLint, Linter } from 'eslint';

import plugin from './index.mjs';

const root = mkdtempSync(join(tmpdir(), 'code-link-'));
after(() => rmSync(root, { recursive: true }));

const write = (path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};

const LANGUAGES = {
  'a.js': {},
  'A.sol': { language: 'x/solidity-comments' },
  'a.yml': { language: 'x/hash-comments' },
};

/** The problems of a source, each as `[message id, text]`. */
function lint(source, { file = 'a.js', settings, rule = 'valid-code-link' } = {}) {
  const config = {
    files: ['**/*.{js,sol,yml}'],
    plugins: { x: plugin },
    ...LANGUAGES[file],
    settings: settings === undefined ? {} : { commentTags: settings },
    rules: {
      [`x/${rule}`]:
        rule === 'valid-code-link' ? ['error', { root, solc: '0.8.24', pathAliases: { '<vN>': 'v9' } }] : 'error',
    },
  };
  return new Linter({ cwd: root })
    .verify(source, config, { filename: join(root, file) })
    .map(({ messageId, message }) => [messageId ?? message, message]);
}

const ids = (source, options) => lint(source, options).map(([id]) => id);
const linkTo = (target) => `// Keep the order.\n// @see-code ${target}\n`;

/** The fingerprint that the rule asks for. */
function fingerprint(target) {
  const [[id, message]] = lint(linkTo(target));
  assert.equal(id, 'noFingerprint', message);
  return /[0-9a-f]{8}$/.exec(message)[0];
}

/** Whether a link to `target`, checked on `before`, is still accepted on `after`. */
function survives(path, name, before, after) {
  write(path, before);
  const link = linkTo(`${path}#${name} ${fingerprint(`${path}#${name}`)}`);
  assert.deepEqual(ids(link), []);
  write(path, after);
  const found = ids(link);
  assert.ok(found.length === 0 || found[0] === 'changed', found.join());
  return found.length === 0;
}

describe('the target of a link', () => {
  const cases = {
    TypeScript: {
      path: 'src/a.ts',
      source: 'export function f(a: number): number {\n  return a + 1;\n}\nconst g = 1;\n',
      sameCode:
        '// New.\n/** Doc. */\nexport function f(a: number): number {\n  // Why.\n  return a   + 1;\n}\nconst g = 2;\n',
      otherCode: 'export function f(a: number): number {\n  return a + 2;\n}\nconst g = 1;\n',
    },
    Solidity: {
      path: 'src/B.sol',
      name: 'B.f',
      source: 'contract B {\n  function f() external pure returns (uint256) { return 1; }\n  uint256 g;\n}\n',
      sameCode:
        '// é\ncontract B {\n  /// @dev New.\n  function f() external pure\n    returns (uint256) { /* why */ return 1; }\n  uint8 g;\n}\n',
      otherCode: 'contract B {\n  function f() external pure returns (uint256) { return 2; }\n  uint256 g;\n}\n',
    },
    Makefile: {
      path: 'Makefile',
      source: 'f: a \\\n  b\n\tnode x\n\ng:\n\tnode y\n',
      sameCode: '# New.\nf: a \\\n  b\n\tnode x\ng:\n\tnode z\n',
      otherCode: 'f: a \\\n  b\n\tnode x --fast\n\ng:\n\tnode y\n',
    },
    YAML: {
      path: 'ci.yml',
      name: 'jobs.f',
      source: 'jobs:\n  f:\n    steps:\n      - run: |\n          f: x\n  g:\n    steps: []\n',
      sameCode: 'on: push\njobs:\n  # New.\n  f:\n    steps:\n\n      - run: |\n          f: x\n  g:\n    steps: [a]\n',
      otherCode: 'jobs:\n  f:\n    steps:\n      - run: |\n          f: y\n  g:\n    steps: []\n',
    },
    shell: {
      path: 'run.sh',
      source: 'f() {\n  echo 1\n}\ng=1\n',
      sameCode: '#!/bin/sh\n# New.\nf() {\n  # Why.\n  echo 1\n}\ng=2\n',
      otherCode: 'f() {\n  echo 2\n}\ng=1\n',
    },
  };
  for (const [language, { path, name = 'f', source, sameCode, otherCode }] of Object.entries(cases)) {
    it(`${language}: a comment, the layout or the code beside it may change`, () =>
      assert.ok(survives(path, name, source, sameCode)));
    it(`${language}: its own code may not`, () => assert.ok(!survives(path, name, source, otherCode)));
  }

  it('can be any declaration, a member or a test', () => {
    write(
      'src/names.ts',
      [
        'export const LIMITS = { low: 1, high: 2 } as const;',
        'export class C { #a = 1; constructor() {} get v() { return 1; } set v(x) {} }',
        'type T = { a: string };',
        'interface I { b: string }',
        'enum E { X }',
        "describe('suite', () => { it('refuses a stranger', () => {}); it.skip('sleeps', () => {}); });",
        'export default 1;',
      ].join('\n'),
    );
    for (const name of [
      'LIMITS',
      'LIMITS.high',
      'C',
      'C.#a',
      'C.constructor',
      'C.v',
      'T.a',
      'I.b',
      'E.X',
      '"suite"',
      '"refuses a stranger"',
      'default',
    ])
      assert.match(fingerprint(`src/names.ts#${name}`), /^[0-9a-f]{8}$/);
    assert.deepEqual(ids(linkTo('src/names.ts#"sleeps"')), ['noName'], 'a test that is skipped proves nothing');
  });

  it('is found in a Solidity file that does not compile alone', () => {
    write(
      'src/D.sol',
      'import "./Missing.sol";\ncontract D is Missing {\n  error E();\n  modifier m() { _; }\n  constructor() {}\n  function h(uint256 a) public {}\n  function h(bytes calldata a, D[] memory b) public {}\n}\nfunction free() {}\n',
    );
    for (const name of ['D', 'D.E', 'D.m', 'D.constructor', 'D.h(uint256)', 'D.h(bytes,D[])', 'free'])
      assert.match(fingerprint(`src/D.sol#${name}`), /^[0-9a-f]{8}$/);
    const [[id, message]] = lint(linkTo('src/D.sol#D.h'));
    assert.equal(id, 'ambiguous');
    assert.match(message, /D\.h\(uint256\), D\.h\(bytes,D\[\]\)/);
  });

  it('takes every overload of a TypeScript function', () => {
    const source = 'function f(a: string): void;\nfunction f(a: number): void;\nfunction f(a: unknown) {}\n';
    assert.ok(!survives('src/o.ts', 'f', source, source.replace('number', 'bigint')));
  });

  it('must exist', () => {
    write('src/a.ts', 'class K { f() {} }\n');
    write('src/a.txt', 'f');
    write('src/Bad.sol', 'contract {');
    assert.deepEqual(ids(linkTo('src/gone.ts#f')), ['noFile']);
    assert.deepEqual(ids(linkTo('src#f')), ['noFile']);
    assert.deepEqual(ids(linkTo('src/a.txt#f')), ['noReader']);
    assert.deepEqual(ids(linkTo('src/Bad.sol#f')), ['unreadable']);
    assert.match(lint(linkTo('src/a.ts#f'))[0][1], /Did you mean K\.f\?/);
    for (const path of ['./src/a.ts', '../a.ts', '/a.ts', 'src/../src/a.ts'])
      assert.deepEqual(ids(linkTo(`${path}#K`)), ['notFromRoot'], path);
  });

  it('can have a short name in its path', () => {
    write('pkg/v9/a.ts', 'const k = 1;\n');
    assert.equal(fingerprint('pkg/<vN>/a.ts#k'), fingerprint('pkg/v9/a.ts#k'));
  });

  it('can be a dependency, at the installed version', () => {
    write('node_modules/@s/dep/package.json', '{ "version": "1.2.3" }');
    write('node_modules/@s/dep/lib/a.js', 'function f() {}\n');
    assert.deepEqual(ids(linkTo('@s/dep@1.2.3/lib/a.js#f')), []);
    assert.deepEqual(ids(linkTo('@s/dep@1.2.3/lib/a.js#f 01234567')), ['dependencyFingerprint']);
    assert.deepEqual(ids(linkTo('@s/dep@1.2.3/lib/a.js#gone')), ['noName']);
    assert.deepEqual(ids(linkTo('@s/dep@1.2.2/lib/a.js#f')), ['version']);
    assert.deepEqual(ids(linkTo('other@1.0.0/a.js#f')), ['notInstalled']);
  });
});

describe('a dependency of Foundry', () => {
  it('is found where Soldeer installs it, at any of the installed versions', () => {
    write('dependencies/lib-1.11.0/src/V.sol', 'interface V { struct S { uint256 a; } }\n');
    write('dependencies/lib-extra-3.0.0/src/V.sol', '');
    assert.deepEqual(ids(linkTo('lib@1.11.0/src/V.sol#V.S')), []);
    assert.match(lint(linkTo('lib@1.10.0/src/V.sol#V.S'))[0][1], /now at 1\.11\.0/);
    write('dependencies/lib-1.10.0/src/V.sol', 'interface V { struct S { uint256 a; } }\n');
    assert.deepEqual(ids(linkTo('lib@1.10.0/src/V.sol#V.S')), []);
  });
});

describe('the form of a link', () => {
  write('src/k.ts', 'const k = 1;\n');
  const good = `src/k.ts#k ${fingerprint('src/k.ts#k')}`;

  it('is accepted in every language', () => {
    assert.deepEqual(ids(linkTo(good)), []);
    assert.deepEqual(ids(`contract A {\n${linkTo(good)}}`, { file: 'A.sol' }), []);
    assert.deepEqual(ids(linkTo(good).replaceAll('//', '#'), { file: 'a.yml' }), []);
    assert.deepEqual(ids(linkTo(`${good}\n// @see-code ${good}\n// @no-code outside`)), []);
    assert.deepEqual(ids('// Write `@see-code` after it.\nconst a = "// @see-code";'), []);
  });

  it('is complete', () => {
    for (const target of ['', 'src/k.ts', 'src/k.ts#', `${good}x`, `${good} more`, `${good}, more`])
      assert.deepEqual(ids(linkTo(target)), ['form'], target);
  });

  it('comes after a reason, on its own line, in a plain comment', () => {
    for (const [file, mark] of [
      ['a.js', '//'],
      ['A.sol', '//'],
      ['a.yml', '#'],
    ]) {
      assert.deepEqual(ids(`${mark} @see-code ${good}`, { file }), ['sentence'], file);
      assert.deepEqual(ids(`${mark} Why. @see-code ${good}`, { file }), ['ownLine'], file);
    }
    assert.deepEqual(ids(`a: 1 # @see-code ${good}`, { file: 'a.yml' }), ['sentence']);
    assert.deepEqual(ids(`#@see-code ${good}`, { file: 'a.yml' }), ['sentence']);
    assert.deepEqual(ids(`/**\n * Why.\n * @see-code ${good}\n */`), ['doc']);
    assert.deepEqual(ids(`/// Why.\n/// @see-code ${good}`, { file: 'A.sol' }), ['doc']);
  });

  it('can say that no code proves the comment', () => {
    for (const reason of ['decision', 'outside']) assert.deepEqual(ids(`// Why.\n// @no-code ${reason}`), []);
    for (const reason of ['', ' because', ' decision x'])
      assert.deepEqual(ids(`// Why.\n// @no-code${reason}`), ['noCodeForm'], reason);
  });
});

describe('the names of the tags', () => {
  const settings = { codeLink: '@proof', noCode: '@unproven', untilTool: '@todo-tool' };

  it('come from the settings', () => {
    assert.deepEqual(ids('// Why.\n// @proof x', { settings }), ['form']);
    assert.deepEqual(ids('// Why.\n// @unproven x', { settings }), ['noCodeForm']);
    assert.deepEqual(ids('// Why.\n// @todo-tool x', { settings, rule: 'valid-until-tool' }), ['form']);
    assert.match(lint('// Why.\n// @proof x', { settings })[0][1], /`@proof <file>/);
  });
  it('replace the default ones', () => {
    assert.deepEqual(ids('// Why.\n// @see-code x\n// @no-code x', { settings }), []);
    assert.deepEqual(ids('// Why.\n// @until-tool x', { settings, rule: 'valid-until-tool' }), []);
  });
  it('can change one at a time', () => {
    const one = { codeLink: '@proof' };
    assert.deepEqual(ids('// Why.\n// @proof x\n// @no-code x', { settings: one }), ['form', 'noCodeForm']);
  });
  it('are protected from a wrong letter', () => {
    const wrong = (text) => lint(text, { settings, rule: 'unknown-comment-tag' }).map(([, message]) => message);
    assert.deepEqual(wrong('// @prof x'), ["'@prof' is not a tag. Write '@proof'."]);
    assert.deepEqual(wrong('// todo-tool check: x'), ["'todo-tool' is not a tag. Write '@todo-tool'."]);
    assert.deepEqual(wrong('// @proof x\n// @todo\n// proof of it'), []);
  });
  it('do not let a link into the documentation, even as a `@custom:` tag that compiles', () => {
    const options = { file: 'A.sol', settings: { noCode: '@custom:unproven' } };
    assert.deepEqual(ids('/// Why.\n/// @custom:unproven decision', options), ['doc']);
    assert.deepEqual(ids('// Why.\n// @custom:unproven decision', options), []);
  });
  it('are refused when they cannot work', () => {
    const run = (wrong) => () => lint('f();', { settings: wrong });
    assert.throws(run({ codeLink: 'see' }), /not a tag/);
    assert.throws(run({ codeLink: '@no-code' }), /same name/);
    assert.throws(run({ seeCode: '@see' }), /unknown role/);
  });
});

describe('the style configuration', () => {
  const eslint = new ESLint({ overrideConfigFile: 'eslint-plugin-fhevm-devex/style-config.mjs', warnIgnored: false });
  const wrong = { link: 'Why.\n@see-code gone.ts#f', tool: '@until-tool x: y', letter: '@see-cod x' };

  for (const [file, mark] of [
    ['foundry/forge-fhevm-std/a.ts', '//'],
    ['foundry/forge-fhevm-std/a.mjs', '//'],
    ['foundry/forge-fhevm-std/pkg/src/A.sol', '//'],
    ['.github/workflows/a.yml', '#'],
    ['scripts/a.sh', '#'],
    ['Makefile', '#'],
  ])
    it(`refuses a wrong tag in ${file}`, async () => {
      for (const [text, rule] of [
        [wrong.link, 'valid-code-link'],
        [wrong.tool, 'valid-until-tool'],
        [wrong.letter, 'unknown-comment-tag'],
      ]) {
        const source = text.replace(/^/gm, `${mark} `);
        const [result] = await eslint.lintText(`${source}\n`, { filePath: file });
        const rules = result.messages.filter(({ severity }) => severity === 2).map(({ ruleId }) => ruleId);
        assert.ok(rules.includes(`fhevm-devex/${rule}`), `${file}, ${rule}: ${JSON.stringify(result.messages)}`);
      }
    });
  it('accepts a link longer than a line', async () => {
    const link = `// Why.\n// @see-code ${'a/'.repeat(70)}b.ts#f 01234567\n`;
    const [{ messages }] = await eslint.lintText(link, { filePath: 'foundry/forge-fhevm-std/a.ts' });
    assert.deepEqual(
      messages.map(({ ruleId }) => ruleId),
      ['fhevm-devex/valid-code-link'],
    );
  });
});
