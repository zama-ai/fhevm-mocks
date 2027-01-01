// ESLint rules for TypeScript, as one plugin. It names nothing of the repository that uses it: the folder is copied from
// one to another, and the values are in the ESLint configuration. README.md lists the rules and their options.

import { noPrivateImport, noUndeclaredImport } from './import-rules.mjs';
import { styleRules } from './style-rules.mjs';
import { forbiddenText } from './text-rules.mjs';

export default {
  meta: { name: 'typescript-rules' },
  rules: {
    'forbidden-text': forbiddenText,
    'no-private-import': noPrivateImport,
    'no-undeclared-import': noUndeclaredImport,
    ...styleRules,
  },
};
