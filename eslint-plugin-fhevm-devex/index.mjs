// The ESLint plugin of this workspace, `fhevm-devex`: the general rules of `guardrails/typescript-lint/`, under the
// name that the `eslint-disable` lines use. A rule that only makes sense here goes in this file. eslint.base.mjs and
// style-config.mjs decide which rules apply, and at what severity.

import typescriptLint from '../guardrails/typescript-lint/index.mjs';

export default {
  meta: { name: 'fhevm-devex' },
  rules: { ...typescriptLint.rules },
};
