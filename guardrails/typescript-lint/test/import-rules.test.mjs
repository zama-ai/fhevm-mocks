// Run, from the root of the repository: node --test 'guardrails/typescript-lint/test/*.test.mjs'
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import { Linter, RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';

import { noPrivateImport, noUndeclaredImport } from '../import-rules.mjs';

RuleTester.describe = describe;
RuleTester.it = it;

/** @type {any} The cases are built from parts, which the type refuses. */
const ruleTester = new RuleTester({ languageOptions: { parser: tseslint.parser } });

const privatePackage = (name) => ({ messageId: 'privatePackage', data: { name } });
const options = [{ pattern: '-dev$' }];
const DEV = '@scope/plugin-dev';

ruleTester.run('no-private-import', noPrivateImport, {
  valid: [
    "import { a } from '@scope/plugin';",
    // `-dev` ends no package name here.
    "import a from '@scope/devtools'; import b from 'web-dev-server'; import c from '@scope/sdk/tools-dev';",
    "import a from './local-dev'; import b from '../x-dev/index.js'; import c from '#x-dev'; import d from 'node:fs';",
    'const a = load(`${name}-dev`); const b = require(name); const c = import(`${name}-dev`);',
    // Not an import.
    `const name = '${DEV}';`,
    'export const a = 1; export { a as b };',
  ].map((code) => ({ code, options })),
  invalid: [
    { code: `import { a } from '${DEV}';`, options, errors: [privatePackage(DEV)] },
    { code: `import type { A } from '${DEV}/ts/types.js';`, options, errors: [privatePackage(DEV)] },
    { code: "import 'tool-dev';", options, errors: [privatePackage('tool-dev')] },
    { code: `export { a } from '${DEV}';`, options, errors: [privatePackage(DEV)] },
    { code: `export * from '${DEV}';`, options, errors: [privatePackage(DEV)] },
    { code: `const a = await import('${DEV}');`, options, errors: [privatePackage(DEV)] },
    { code: `const a = await import(\`${DEV}\`);`, options, errors: [privatePackage(DEV)] },
    { code: `type A = import('${DEV}').A;`, options, errors: [privatePackage(DEV)] },
    { code: `import a = require('${DEV}');`, options, errors: [privatePackage(DEV)] },
    { code: `const a = require('${DEV}');`, options, errors: [privatePackage(DEV)] },
    { code: `const a = require.resolve('${DEV}/package.json');`, options, errors: [privatePackage(DEV)] },
    { code: `const a = import.meta.resolve('${DEV}');`, options, errors: [privatePackage(DEV)] },
  ],
});

describe('no-private-import', () => {
  it('stops the lint without its pattern: it would refuse nothing', () => {
    const plugins = { t: { rules: { r: noPrivateImport } } };
    assert.throws(() => new Linter().verify('', { plugins, rules: { 't/r': 'error' } }), /t\/r/);
  });
});

// A payload whose sources sit under a package.json with no name, as `pkg/ts/package.json` is.
const payload = mkdtempSync(join(tmpdir(), 'no-undeclared-import-'));
after(() => rmSync(payload, { recursive: true, force: true }));
mkdirSync(join(payload, 'ts'));
writeFileSync(join(payload, 'ts', 'package.json'), '{ "type": "module" }');
writeFileSync(
  join(payload, 'package.json'),
  JSON.stringify({
    name: '@scope/library',
    dependencies: { viem: '^2.0.0', '@types/estree': '^1.0.0', '@types/a__b': '^1.0.0' },
    peerDependencies: { react: '^3.0.0' },
    optionalDependencies: { fsevents: '^2.0.0' },
    devDependencies: { chai: '^4.0.0', react: '^3.0.0' },
  }),
);
const inPayload = (code, messageId, name) => ({
  code,
  filename: join(payload, 'ts', 'a.ts'),
  ...(messageId === undefined ? {} : { errors: [{ messageId, data: { name } }] }),
});

ruleTester.run('no-undeclared-import', noUndeclaredImport, {
  valid: [
    inPayload("import { a } from 'viem/chains'; import type { B } from 'react/types'; import 'fsevents';"),
    inPayload("import a from 'fs'; import b from 'node:path'; import c from 'fs/promises';"),
    inPayload("import a from './zod.js'; import b from '#zod'; import c from '@scope/library/x';"),
    inPayload("import type { Node } from 'estree'; export type { B } from '@a/b'; type C = import('estree').C;"),
    inPayload("import a from '@/a'; import b from '~/b'; import c from 'virtual:c';"),
    // No package.json above it.
    { code: "import a from 'zod';", filename: '/nowhere/a.ts' },
    inPayload('const a = require(name); const b = await import(`zod-${name}`);'),
  ],
  invalid: [
    inPayload("import { z } from 'zod';", 'undeclared', 'zod'),
    inPayload("import type { Z } from '@scope/other/types';", 'undeclared', '@scope/other'),
    inPayload("const z = require('zod');", 'undeclared', 'zod'),
    // `@types/estree` gives no code.
    inPayload("import { Node } from 'estree';", 'undeclared', 'estree'),
    inPayload("type Z = import('zod').Z;", 'undeclared', 'zod'),
    inPayload("import { expect } from 'chai';", 'devOnly', 'chai'),
  ],
});
