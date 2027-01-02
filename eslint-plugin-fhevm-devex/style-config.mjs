// The style of every hand-written TypeScript file, the internal CLI included, and the tags of the comments in every
// language. Syntax only: it needs no build and no type information, so it runs in seconds.
// eslint.base.mjs holds the type-aware rules of each package.
//
// `make lint-style` runs it on the whole repository, lint-style.mjs on what you name or changed.
import tseslint from 'typescript-eslint';

import commentLint, { files } from '../guardrails/comment-lint/index.mjs';
import fhevmDevex from './index.mjs';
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
    files: files.typescript,
    languageOptions: { parser: tseslint.parser },
    // A package's own `eslint-disable` lines answer to its own config, not to this one.
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    plugins: { comments: commentLint, 'fhevm-devex': fhevmDevex, '@typescript-eslint': tseslint.plugin },
    rules: {
      ...commentRules,
      'fhevm-devex/import-block': 'error',
      'fhevm-devex/type-imports-first': 'error',
      'fhevm-devex/separate-type-imports': 'error',
      'fhevm-devex/typed-parameters': 'error',
      'fhevm-devex/typed-variables': 'error',
      'fhevm-devex/object-argument': ['error', { max: 3 }],
      'fhevm-devex/no-null-type': 'error',
      'fhevm-devex/exported-function-types': 'error',
      'fhevm-devex/private-function-prefix': 'error',
      // `fhevm-npm sync-hh-v2-constants` reads the comments with this text.
      'fhevm-devex/function-doc-jsdoc': ['error', { markers: ['hh-v2-constants'] }],
      'fhevm-devex/function-doc-lines': 'error',
      'fhevm-devex/field-per-line': 'error',
      'fhevm-devex/separator-lines': 'error',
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
    files: files.javascript,
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    plugins: { comments: commentLint },
    rules: commentRules,
  },
  {
    // Solidity: the same tags. `forge lint` reads the code.
    files: files.solidity,
    plugins: { comments: commentLint },
    language: 'comments/solidity-comments',
    rules: commentRules,
  },
  {
    // YAML, shell, Makefiles and the other files where a comment starts with `#`: the same tags.
    files: files.hash,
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
