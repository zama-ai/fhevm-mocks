// Run: node --test 'guardrails/comment-lint/test/*.test.mjs'
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';

import { Linter } from 'eslint';

import plugin from '../index.mjs';

const root = mkdtempSync(join(tmpdir(), 'code-link-'));
after(() => rmSync(root, { recursive: true }));

/** The folder that reads Solidity: a repository without Solidity does not have it. */
const NO_SOLIDITY = existsSync(new URL('../../solidity-lint/parse.mts', import.meta.url))
  ? false
  : 'no solidity-lint/ beside comment-lint/';

const write = (path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};

const LANGUAGES = {
  'a.js': {},
  'A.sol': { language: 'x/solidity-comments' },
  'a.yml': { language: 'x/hash-comments' },
};

/**
 * The problems of a source, each as `[message id, text]`.
 * @param {string} source
 * @param {{ file?: string, settings?: Record<string, string>, rule?: string }} [options]
 */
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

const messageOf = (source, options) => lint(source, options)[0]?.[1] ?? '';
const ids = (source, options) => lint(source, options).map(([id]) => id);
const linkTo = (target) => `// Keep the order.\n// @see-code ${target}\n`;

/** The fingerprint that the rule asks for. */
function fingerprint(target) {
  const [id, message = ''] = lint(linkTo(target))[0] ?? [];
  assert.equal(id, 'noFingerprint', message);
  return /[0-9a-f]{8}$/.exec(message)?.[0] ?? '';
}

/** Whether a link to `target`, checked on `old`, is still accepted on `current`. */
function survives(path, name, old, current) {
  write(path, old);
  const link = linkTo(`${path}#${name} ${fingerprint(`${path}#${name}`)}`);
  assert.deepEqual(ids(link), []);
  write(path, current);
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
    const skip = language === 'Solidity' && NO_SOLIDITY;
    it(`${language}: a comment, the layout or the code beside it may change`, { skip }, () =>
      assert.ok(survives(path, name, source, sameCode)),
    );
    it(`${language}: its own code may not`, { skip }, () => assert.ok(!survives(path, name, source, otherCode)));
  }

  // Each pair changes code that is easy to miss: a change that is not seen is the worst failure of this lint.
  const HIDDEN = {
    'YAML, a list in the column of its key': ['h.yml', 'on.branches', 'on:\n  branches:\n  - main\n', 'main', 'evil'],
    'YAML, after a comment in the first column': ['h.yml', 'f', 'f:\n  a: 1\n# c\n  b: 2\n', 'b: 2', 'b: 3'],
    'Makefile, in a conditional': [
      'h.mk',
      'f',
      'f:\n\techo a\nifeq ($(A),1)\n\techo b\nelse\n\techo c\nendif\n',
      'echo c',
      'echo d',
    ],
    'Makefile, after a comment in the first column': ['h.mk', 'f', 'f:\n\techo a\n# c\n\techo b\n', 'echo b', 'echo c'],
    'Makefile, after an empty line': ['h.mk', 'f', 'f:\n\techo a\n\n\techo b\n', 'echo b', 'echo c'],
    'shell, an array on several lines': ['h.sh', 'F', 'readonly F=(\n  a # one )\n  b\n)\n', '  b', '  c'],
    'shell, a text on several lines': ['h.sh', 'F', "export F='\na\nb\n'\n", '\nb', '\nc'],
    'shell, a command on several lines': ['h.sh', 'F', 'F="$(\n  echo a\n)"\n', 'echo a', 'echo b'],
    'shell, a line that continues': ['h.sh', 'F', 'F=a\\\nb\n', '\nb', '\nc'],
    'shell, after a here-document with a brace': [
      'h.sh',
      'f',
      'f() {\n  cat <<EOF\n{\n}\nEOF\n  echo a\n}\n',
      'echo a',
      'echo b',
    ],
    'shell, after a here-document with tabs': [
      'h.sh',
      'f',
      "f() {\n\tcat <<-'EOF'\n}\n\tEOF\n\techo a\n}\n",
      'echo a',
      'echo b',
    ],
    'shell, a function in parentheses': ['h.sh', 'f', 'f() (\n  echo a\n)\n', 'echo a', 'echo b'],
    'shell, a function on one line': ['h.sh', 'f', 'f() { echo a; }\n', 'echo a', 'echo b'],
  };
  for (const [label, [path, name, source = '', from = '', to = '']] of Object.entries(HIDDEN))
    it(`${label}: a change is seen`, () => assert.ok(!survives(path, name, source, source.replace(from, to))));

  it('ends where its own code ends', () => {
    for (const [path, name, old, current] of [
      ['e.yml', 'a.b', 'a:\n  b:\n  - x\n  c: 1\n', 'a:\n  b:\n  - x\n  c: 2\n'],
      ['e.sh', 'F', 'F=a\nG=b\n', 'F=a\nG=c\n'],
      ['e.sh', 'F', 'F=(a b)\nG=b\n', 'F=(a b)\nG=c\n'],
      ['e.sh', 'f', 'f() { echo 1; }\ng() {\n  echo 1\n}\n', 'f() { echo 1; }\ng() {\n  echo 2\n}\n'],
      ['e.mk', 'F', 'F := a\nG := b\n', 'F := a\nG := c\n'],
    ])
      assert.ok(survives(path, name, old, current), `${path} ${old}`);
  });

  it('may move to the right with its whole block', () =>
    assert.ok(survives('e.yml', 'a.b', 'a:\n  b:\n    c: 1\n', 'a:\n    b:\n      c: 1\n')));

  it('is refused when its end is not found in a shell script', () => {
    write('open.sh', 'f() {\n  echo a\n');
    assert.deepEqual(ids(linkTo('open.sh#f')), ['unreadable']);
    write('open.sh', 'F=(\n  a\n');
    assert.deepEqual(ids(linkTo('open.sh#F')), ['unreadable']);
  });

  it('has a name only where nothing makes it ambiguous', () => {
    write('m.yml', 'a:\n  b:\n    - d: 1\n  run: |\n    e: text\n');
    for (const name of ['a.b', 'a.run']) assert.match(fingerprint(`m.yml#${name}`), /^[0-9a-f]{8}$/);
    for (const name of ['d', 'a.b.d', 'e', 'a.run.e']) assert.deepEqual(ids(linkTo(`m.yml#${name}`)), ['noName'], name);
    write('n.yml', 'a:\n  -\n    d: 1\n');
    assert.deepEqual(ids(linkTo('n.yml#a.d')), ['noName'], 'nothing tells two items of a list apart');
    write('Makefile', '.PHONY: f\nf g: x\n\techo a\nV ?= 1\n');
    for (const name of ['f', 'g', 'V']) assert.match(fingerprint(`Makefile#${name}`), /^[0-9a-f]{8}$/);
    assert.deepEqual(ids(linkTo('Makefile#.PHONY')), ['noName']);
    write('v.sh', 'export A=1\nreadonly B=2\ndeclare -r C=3\nfunction d {\n  x\n}\ncat <<EOF\nE=5\nEOF\n');
    for (const name of ['A', 'B', 'C', 'd']) assert.match(fingerprint(`v.sh#${name}`), /^[0-9a-f]{8}$/);
    assert.deepEqual(ids(linkTo('v.sh#E')), ['noName'], 'a line of a text is not a variable');
  });

  it('is refused when two tests have its title', () => {
    write('twice.test.js', "it('t', () => a());\nit('t', () => b());\n");
    assert.deepEqual(ids(linkTo('twice.test.js#"t"')), ['ambiguous']);
  });

  it('is not a test inside a suite that is skipped', () => {
    for (const suite of [
      "describe.skip('o', () => { T });",
      "xdescribe('o', () => { T });",
      "describe.todo('o', () => { T });",
      "describe('o', { skip: true }, () => { T });",
      "describe('o', { skip: 'later' }, () => { T });",
    ]) {
      write('s.test.js', suite.replace('T', "it('t', () => {});"));
      assert.deepEqual(ids(linkTo('s.test.js#"t"')), ['noName'], suite);
    }
    for (const suite of [
      "describe('o', { skip: false }, () => { T });",
      "suite('o', () => { T });",
      "test('o', () => { T });",
    ]) {
      write('s.test.js', suite.replace('T', "it('t', () => {});"));
      assert.match(fingerprint('s.test.js#"t"'), /^[0-9a-f]{8}$/, suite);
    }
  });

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

  it('is found in a Solidity file that does not compile alone', { skip: NO_SOLIDITY }, () => {
    write(
      'src/D.sol',
      'import "./Missing.sol";\ncontract D is Missing {\n  error E();\n  modifier m() { _; }\n  constructor() {}\n  function h(uint256 a) public {}\n  function h(bytes calldata a, D[] memory b) public {}\n}\nfunction free() {}\n',
    );
    for (const name of ['D', 'D.E', 'D.m', 'D.constructor', 'D.h(uint256)', 'D.h(bytes,D[])', 'free'])
      assert.match(fingerprint(`src/D.sol#${name}`), /^[0-9a-f]{8}$/);
    const [id, message = ''] = lint(linkTo('src/D.sol#D.h'))[0] ?? [];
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
    if (!NO_SOLIDITY) assert.deepEqual(ids(linkTo('src/Bad.sol#f')), ['unreadable']);
    assert.match(messageOf(linkTo('src/a.ts#f')), /Did you mean K\.f\?/);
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

  it('can be a dependency that a parent folder installs', () => {
    write('node_modules/up/package.json', '{ "version": "2.0.0" }');
    write('node_modules/up/a.js', 'function f() {}\n');
    assert.deepEqual(ids(linkTo('up@2.0.0/a.js#f'), { file: 'deep/er/a.js' }), []);
  });

  it('cannot be a package of this repository by its version, which stays when its code changes', () => {
    write('packages/own/package.json', '{ "version": "1.0.0" }');
    write('packages/own/a.js', 'function f() {}\n');
    mkdirSync(join(root, 'node_modules/@me'), { recursive: true });
    symlinkSync(join(root, 'packages/own'), join(root, 'node_modules/@me/own'));
    assert.deepEqual(ids(linkTo('@me/own@1.0.0/a.js#f')), ['linkedPackage']);
  });
});

describe('a dependency of Foundry', () => {
  it('is found where Soldeer installs it, at any of the installed versions', { skip: NO_SOLIDITY }, () => {
    write('dependencies/lib-1.11.0/src/V.sol', 'interface V { struct S { uint256 a; } }\n');
    write('dependencies/lib-extra-3.0.0/src/V.sol', '');
    assert.deepEqual(ids(linkTo('lib@1.11.0/src/V.sol#V.S')), []);
    assert.match(messageOf(linkTo('lib@1.10.0/src/V.sol#V.S')), /now at 1\.11\.0/);
    write('dependencies/lib-1.10.0/src/V.sol', 'interface V { struct S { uint256 a; } }\n');
    for (const version of ['1.10.0', '1.11.0'])
      assert.deepEqual(ids(linkTo(`lib@${version}/src/V.sol#V.S`)), [], version);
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
    assert.deepEqual(ids(`a: 1 # Why. @see-code ${good}`, { file: 'a.yml' }), ['ownLine']);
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
    assert.match(messageOf('// Why.\n// @proof x', { settings }), /`@proof <file>/);
  });
  it('replace the default ones', () => {
    assert.deepEqual(ids('// Why.\n// @see-code x\n// @no-code x', { settings }), []);
    assert.deepEqual(ids('// Why.\n// @until-tool x', { settings, rule: 'valid-until-tool' }), []);
  });
  it('report a default name that no longer works, unless another tool owns it', () => {
    const wrong = (text, given = /** @type {Record<string, string>} */ (settings)) =>
      ids(text, { settings: given, rule: 'unknown-comment-tag' });
    for (const text of ['@see-code a.ts#f 01234567', '@no-code decision', '@until-tool check: x'])
      assert.deepEqual(wrong(`// ${text}`), ['renamed'], text);
    for (const text of ['@see-code review board, ticket 12', '@no-code', '@until-tool'])
      assert.deepEqual(wrong(`// ${text}`), [], text);
    assert.deepEqual(wrong('// @see-code a.ts#f', {}), []);
  });
  it('can differ by language: a link with the name of another language is reported', () => {
    const wrong = (text) => lint(text, { settings: { codeLink: '@proof' }, rule: 'unknown-comment-tag' });
    const [id, message = ''] = wrong('// Why.\n// @evidence src/a.ts#f 01234567')[0] ?? [];
    assert.equal(id, 'renamed');
    assert.match(message, /Write '@proof' here, not '@evidence'/);
    assert.deepEqual(wrong('// Why.\n// @evidence of a crime\n// @see a.ts#f'), []);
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
