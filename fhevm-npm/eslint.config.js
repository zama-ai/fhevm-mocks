import eslintBase from '../eslint.base.mjs';

export default [
  ...eslintBase({
    packageDir: import.meta.dirname,
    publicFiles: [],
    // Private and Node-only: the whole CLI and its tests.
    nodeFiles: ['**/*.ts'],
    returnTypeFiles: ['**/*.ts'],
    // Scratch workspaces that a killed test run leaves behind.
    ignores: ['.tmp-*/**'],
  }),
  {
    files: ['test/**/*.ts'],
    rules: {
      // The runner awaits the tests at the top level of a file.
      '@typescript-eslint/no-floating-promises': [
        'error',
        {
          allowForKnownSafeCalls: [
            { from: 'package', package: 'node:test', name: ['test', 'it', 'describe', 'suite'] },
          ],
        },
      ],
    },
  },
];
