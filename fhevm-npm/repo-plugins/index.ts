import { BUILTIN_PLUGINS, type RepoRulesPlugin } from '../plugins/index.ts';
import { fhevmMocksPlugin } from './fhevm-mocks/index.ts';

/** Repo-local plugins registered for this repository. */
export const REPO_PLUGINS: readonly RepoRulesPlugin[] = [fhevmMocksPlugin];

/** All plugins loaded by this repository's CLI (built-in sibling plugins + repo-local plugins). */
export const ALL_PLUGINS: readonly RepoRulesPlugin[] = [...BUILTIN_PLUGINS, ...REPO_PLUGINS];
