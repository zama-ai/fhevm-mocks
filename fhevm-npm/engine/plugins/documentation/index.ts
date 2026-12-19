import { decideDocsr01, decideDocsr02, decideDocsr03, decideDocsr04 } from '../../base/checks/docs-rules.ts';
import { decidePubapir01, decidePubapir02 } from '../../base/checks/public-api-rules.ts';
import type { RepoRulesPlugin } from '../contract.ts';

/** Built-in Documentation & Public API plugin: owns PUBAPI and DOCS books. */
export const documentationPlugin: RepoRulesPlugin = {
  name: 'documentation',
  tier: 'builtin',
  books: [
    { prefix: 'PUBAPI', name: 'public API' },
    { prefix: 'DOCS', name: 'docs' },
  ],
  deciders: {
    'PUBAPIR-01': (input) => decidePubapir01(input.workspaceRoot),
    'PUBAPIR-02': (input) => decidePubapir02(input.workspaceRoot),
    'DOCSR-01': (input) => decideDocsr01(input.workspaceRoot, input.manifest),
    'DOCSR-02': () => decideDocsr02(),
    'DOCSR-03': (input) => decideDocsr03(input.workspaceRoot),
    'DOCSR-04': () => decideDocsr04(),
  },
};
