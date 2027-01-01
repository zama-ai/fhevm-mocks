// The style of every hand-written TypeScript file, the internal CLI included, and the tags of the comments in every
// language. Syntax only: it needs no build and no type information, so it runs in seconds.
// eslint.base.mjs holds the type-aware rules of each package.
//
// `make lint-style` runs it on the whole repository, lint-style.mjs on what you name or changed.
import tseslint from 'typescript-eslint';

import commentLint from '../comment-lint/index.mjs';
import fhevmDevex from './index.mjs';
import { styleRules } from './style-rules.mjs';
import { currentGeneration, loadOwners, ROOT } from './owners.mjs';

/** Generated, vendored and frozen files are fixed at their source. */
const owned = loadOwners().flatMap(({ path }) => [path, `${path}/**`]);

/** The names of the tags in comments. To change one for a language, add `settings` to the block of its files. */
const commentTags = { codeLink: '@see-code', noCode: '@no-code', untilTool: '@until-tool' };

const commentRules = {
  'comments/valid-until-tool': 'error',
  'comments/unknown-comment-tag': 'error',
  // A comment names the current generation without its number, which changes at each rotation.
  'comments/valid-code-link': ['error', { root: ROOT, solc: '0.8.24', pathAliases: { '<vN>': currentGeneration() } }],
};

export default [
  { settings: { commentTags } },
  {
    ignores: [
      ...owned,
      '**/node_modules/**',
      '**/dependencies/**',
      '**/docs/**',
      '**/docs-site/**',
      '**/_{esm,cjs,types}/**',
      '**/_types-cjs/**',
      '**/{out,dist,cache,artifacts,types,typechain-types}/**',
      '**/*.d.ts',
      // Discontinued: the code stays as it is.
      'hardhat/v2/**',
      // Byte-identical to its original in the fhevm repository, as its header says.
      'common-vendored/src/operatorsPrices.ts',
      // The operator test suites: long, repetitive files that keep their own style.
      'hardhat/v3/e2e/test/operators/**',
    ],
  },
  {
    files: ['**/*.ts'],
    languageOptions: { parser: tseslint.parser },
    // A package's own `eslint-disable` lines answer to its own config, not to this one.
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    plugins: { comments: commentLint, 'fhevm-devex': fhevmDevex, '@typescript-eslint': tseslint.plugin },
    rules: {
      ...Object.fromEntries(Object.keys(styleRules).map((name) => [`fhevm-devex/${name}`, 'error'])),
      ...commentRules,
      // Advice: it does not fail the lint.
      'fhevm-devex/readonly-parameters': 'warn',
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'separate-type-imports' },
      ],
      // Methods, getters and setters say `public`; a constructor or a field does not have to.
      '@typescript-eslint/explicit-member-accessibility': [
        'error',
        { accessibility: 'off', overrides: { methods: 'explicit', accessors: 'explicit' } },
      ],
      'max-lines-per-function': ['error', { max: 200, skipBlankLines: true, skipComments: true }],
      'max-len': [
        'error',
        { code: 10_000, comments: 119, ignoreUrls: true, ignorePattern: `${commentTags.codeLink} ` },
      ],
    },
  },
  {
    // Plain JavaScript: only the tags of the comments. The other rules are for TypeScript.
    files: ['**/*.{js,mjs}'],
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    plugins: { comments: commentLint },
    rules: commentRules,
  },
  {
    // Solidity: the same tags. `forge lint` reads the code.
    files: ['**/*.sol'],
    plugins: { comments: commentLint },
    language: 'comments/solidity-comments',
    rules: commentRules,
  },
  {
    // YAML, shell and Makefiles: the same tags.
    files: ['**/*.{yml,yaml,sh}', '**/Makefile'],
    plugins: { comments: commentLint },
    language: 'comments/hash-comments',
    rules: commentRules,
  },
  {
    // It writes `null` into the JSON records of real deployments, where `undefined` would drop the field.
    files: ['host-contracts-cleartext/*/create2-deploy/**/*.ts'],
    rules: { 'fhevm-devex/no-null-type': 'off' },
  },
  {
    // `buildModule('Name', (m) => …)`: Hardhat Ignition does not export the type of `m` to its users.
    files: ['**/ignition/modules/**/*.ts'],
    rules: { 'fhevm-devex/typed-parameters': 'off' },
  },
];
