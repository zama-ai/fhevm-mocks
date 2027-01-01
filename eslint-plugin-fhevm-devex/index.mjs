// The ESLint plugin of this workspace, `fhevm-devex`: the general rules of `typescript-rules/`, under the name that the
// `eslint-disable` lines use. A rule that only makes sense here goes in this file. eslint.base.mjs and style-config.mjs
// decide which rules apply, and at what severity.

import typescriptRules from '../typescript-rules/index.mjs';

export default {
  meta: { name: 'fhevm-devex' },
  rules: { ...typescriptRules.rules },
};
