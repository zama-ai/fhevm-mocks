// Shared ESLint config.
import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

import { generationNumber, ruleReference } from './eslint-plugin-fhevm-devex/forbidden-texts.mjs';
import fhevmDevex from './eslint-plugin-fhevm-devex/index.mjs';

const browserRestrictedGlobals = [
  {
    name: 'process',
    message: 'process is Node.js specific and not available in browsers. Use an injected adapter instead.',
  },
  {
    name: 'Buffer',
    message: 'Buffer is Node.js specific. Use Uint8Array or TextEncoder/TextDecoder instead.',
  },
  {
    name: '__dirname',
    message: '__dirname is Node.js specific. Use import.meta.url instead.',
  },
  {
    name: '__filename',
    message: '__filename is Node.js specific. Use import.meta.url instead.',
  },
  {
    name: 'global',
    message: 'global is Node.js specific. Use globalThis for cross-platform compatibility.',
  },
];

/**
 * Build the shared rule set for one package.
 *
 * Every path is the caller's. The only shape this file assumes is the split every publishable
 * package in this workspace has: code that ships and must stay browser-safe, versus node-side
 * tooling and tests that need not.
 *
 * @param {object}   options
 * @param {string}   options.packageDir     Absolute path to the package root — always
 *                                          `import.meta.dirname` from that package's config.
 *                                          Becomes `tsconfigRootDir`.
 * @param {string[]} options.publicFiles    Published sources: type-aware rules, browser-safe globals,
 *                                          explicit return types.
 * @param {string[]} options.nodeFiles      Tooling and tests: same rules, node globals allowed.
 * @param {string[]} [options.returnTypeFiles] Files requiring explicit function return types.
 *                                          Defaults to `publicFiles`.
 * @param {string[]} [options.browserSafeFiles] Files that must avoid the Node-only globals.
 *                                          Defaults to `publicFiles`, which is right whenever
 *                                          "published" and "runs in a browser" are the same set. They
 *                                          are not always: a Hardhat plugin is published AND Node-only,
 *                                          so it passes `[]` here while keeping its payload in
 *                                          `publicFiles` for the return-type and module-boundary rules.
 *                                          Split out for the same reason `returnTypeFiles` was.
 * @param {string[]} [options.ignores]      Everything this package excludes — generated output,
 *                                          build dirs, fixtures.
 * @returns {import('typescript-eslint').ConfigArray}
 */
export default function eslintBase({
  packageDir,
  publicFiles,
  nodeFiles,
  returnTypeFiles,
  browserSafeFiles,
  ignores = [],
}) {
  if (typeof packageDir !== 'string' || packageDir.length === 0) {
    throw new TypeError(
      'eslint.base.mjs: packageDir is required — pass `import.meta.dirname` from the calling package. ' +
        'Without it tsconfigRootDir resolves to sdk/ and every type-aware rule silently stops working.',
    );
  }
  if (!Array.isArray(publicFiles) || !Array.isArray(nodeFiles)) {
    throw new TypeError(
      'eslint.base.mjs: publicFiles and nodeFiles are required arrays — this file holds no layout of ' +
        'its own, so a package that declares no globs would be linted with no files matched at all.',
    );
  }

  const targetFiles = [...publicFiles, ...nodeFiles];

  // A package may legitimately declare an empty half — `@fhevm/sdk-common-dev` is private and unpublishable,
  // so it has no `publicFiles` at all. ESLint rejects `files: []` outright ("Expected value to be a
  // non-empty array"), so those blocks are dropped rather than emitted empty. Filtering at the end keeps
  // the config below readable as one list instead of threading conditionals through it; the global
  // ignores object has no `files` key and is never touched.
  return [
    {
      // docs/ is written for the users of a package, and no tool of the workspace reads it (R-09).
      ignores: [...ignores, 'node_modules/**', 'coverage/**', 'docs/**', '**/*.js', '**/*.cjs', '**/*.mjs'],
    },

    {
      ...eslint.configs.recommended,
      files: targetFiles,
    },

    ...tseslint.configs.strictTypeChecked.map((config) => ({
      ...config,
      files: targetFiles,
    })),

    ...tseslint.configs.stylisticTypeChecked.map((config) => ({
      ...config,
      files: targetFiles,
    })),

    {
      files: targetFiles,
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: {
          projectService: true,
          tsconfigRootDir: packageDir,
        },
      },
      rules: {
        '@typescript-eslint/no-explicit-any': 'error',
        '@typescript-eslint/no-unsafe-assignment': 'error',
        '@typescript-eslint/no-unsafe-call': 'error',
        '@typescript-eslint/no-unsafe-member-access': 'error',
        '@typescript-eslint/no-unsafe-return': 'error',
        '@typescript-eslint/no-unsafe-argument': 'error',
        '@typescript-eslint/no-inferrable-types': 'off',
        '@typescript-eslint/no-unnecessary-type-parameters': 'off',
        '@typescript-eslint/restrict-template-expressions': 'off',
        '@typescript-eslint/prefer-for-of': 'off',
        '@typescript-eslint/prefer-nullish-coalescing': 'error',

        '@typescript-eslint/explicit-module-boundary-types': 'error',

        '@typescript-eslint/no-non-null-assertion': 'error',
        '@typescript-eslint/strict-boolean-expressions': [
          'error',
          {
            allowString: false,
            allowNumber: false,
            allowNullableObject: true,
            allowNullableBoolean: false,
            allowNullableString: false,
            allowNullableNumber: false,
            allowAny: false,
          },
        ],

        '@typescript-eslint/no-floating-promises': 'error',
        '@typescript-eslint/no-misused-promises': 'error',
        '@typescript-eslint/await-thenable': 'error',
        '@typescript-eslint/require-await': 'error',
        '@typescript-eslint/no-unnecessary-condition': 'error',
        '@typescript-eslint/no-unnecessary-type-assertion': 'error',
        '@typescript-eslint/no-redundant-type-constituents': 'error',

        '@typescript-eslint/no-unused-vars': [
          'error',
          {
            argsIgnorePattern: '^_',
            varsIgnorePattern: '^_',
            caughtErrorsIgnorePattern: '^_',
          },
        ],
        '@typescript-eslint/no-shadow': 'error',
        '@typescript-eslint/prefer-optional-chain': 'error',
        '@typescript-eslint/prefer-readonly': 'error',
        '@typescript-eslint/prefer-as-const': 'error',

        '@typescript-eslint/consistent-type-imports': [
          'error',
          { prefer: 'type-imports', fixStyle: 'separate-type-imports' },
        ],
        '@typescript-eslint/consistent-type-exports': ['error', { fixMixedExportsWithInlineTypeSpecifier: false }],
        '@typescript-eslint/consistent-type-definitions': 'off',
        '@typescript-eslint/array-type': ['error', { default: 'array-simple' }],
        '@typescript-eslint/consistent-indexed-object-style': ['error', 'record'],

        '@typescript-eslint/naming-convention': [
          'error',
          {
            selector: 'interface',
            format: ['PascalCase'],
          },
          {
            selector: 'typeAlias',
            format: ['PascalCase'],
          },
          {
            selector: 'enum',
            format: ['PascalCase'],
          },
          {
            selector: 'enumMember',
            format: ['UPPER_CASE', 'PascalCase'],
          },
          {
            selector: 'variable',
            modifiers: ['const'],
            format: ['camelCase', 'UPPER_CASE', 'PascalCase'],
          },
          // At the top level, `const _f = () => …` is a private function, like `function _f()` below.
          {
            selector: 'variable',
            modifiers: ['const', 'global'],
            types: ['function'],
            format: ['camelCase', 'UPPER_CASE', 'PascalCase'],
            leadingUnderscore: 'allow',
          },
          {
            selector: 'function',
            format: ['camelCase', 'PascalCase'],
            leadingUnderscore: 'allow',
          },
          {
            selector: 'parameter',
            format: ['camelCase'],
            leadingUnderscore: 'allow',
          },
          {
            selector: 'class',
            format: ['PascalCase'],
          },
        ],

        '@typescript-eslint/no-confusing-void-expression': 'error',
        '@typescript-eslint/no-meaningless-void-operator': 'error',
        '@typescript-eslint/no-mixed-enums': 'error',
        '@typescript-eslint/no-useless-empty-export': 'error',
        '@typescript-eslint/no-require-imports': 'error',
        '@typescript-eslint/prefer-enum-initializers': 'error',
        '@typescript-eslint/prefer-includes': 'error',
        '@typescript-eslint/prefer-string-starts-ends-with': 'error',
        '@typescript-eslint/switch-exhaustiveness-check': 'error',
        '@typescript-eslint/unified-signatures': 'error',

        'no-unused-vars': 'off',
        'no-shadow': 'off',
        'no-undef': 'off',
      },
    },

    {
      files: returnTypeFiles ?? publicFiles,
      rules: {
        '@typescript-eslint/explicit-function-return-type': [
          'error',
          {
            allowExpressions: true,
            allowTypedFunctionExpressions: true,
            allowHigherOrderFunctions: true,
            allowDirectConstAssertionInArrowFunctions: true,
          },
        ],
      },
    },

    {
      files: browserSafeFiles ?? publicFiles,
      rules: {
        'no-restricted-globals': ['error', ...browserRestrictedGlobals],
      },
    },

    {
      files: nodeFiles,
      rules: {
        'no-restricted-globals': 'off',
        '@typescript-eslint/explicit-module-boundary-types': 'off',
      },
    },

    // The workspace's own rules (eslint-plugin-fhevm-devex/).
    {
      files: targetFiles,
      // A line may ignore a style rule, which only eslint-plugin-fhevm-devex/style-config.mjs turns on. ESLint has no
      // such option for one rule: a useless `eslint-disable` of any other rule is not reported either.
      linterOptions: { reportUnusedDisableDirectives: 'off' },
      plugins: { 'fhevm-devex': fhevmDevex },
      // R-05: a comment names a generation by its place (<vN>), not by its number (`v13`, `v14.0`).
      settings: { forbiddenText: { generationNumber } },
      rules: {
        'fhevm-devex/forbidden-text': 'error',
      },
    },

    // Published code only: its reader has neither the private packages nor the rule books.
    {
      files: publicFiles,
      // R-01: public text never names a rule. ESLint adds this text to the one above.
      settings: { forbiddenText: { ruleReference } },
      rules: {
        // NR-41: a payload never imports a `…-dev` package.
        'fhevm-devex/no-private-import': ['error', { pattern: '-dev$' }],
        // NR-18: a payload declares every package it imports. `fhevm-npm check dependencies` checks the other files too.
        'fhevm-devex/no-undeclared-import': 'error',
      },
    },
  ].filter((config) => !Array.isArray(config.files) || config.files.length > 0);
}
