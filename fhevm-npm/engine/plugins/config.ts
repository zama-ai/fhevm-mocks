import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import type { FhevmNpmConfig, RepoRulesPlugin } from './contract.ts';
import { BUILTIN_PLUGINS } from './index.ts';

export type { FhevmNpmConfig } from './contract.ts';
export { defineConfig } from './contract.ts';

export const CONFIG_FILENAMES = ['repo-rules.config.ts', 'fhevm-npm.config.ts'] as const;
export const CONFIG_FILENAME = 'fhevm-npm.config.ts';

function findConfigFile(dir: string): string | undefined {
  for (const name of CONFIG_FILENAMES) {
    const candidate = join(dir, name);
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

export const VALIDATOR_REPOSITORY = resolve(import.meta.dirname, '..', '..', '..');
const pluginCache = new Map<string, readonly RepoRulesPlugin[]>();

/**
 * Load all active plugins (built-in sibling plugins + repo-local plugins from `<workspaceRoot>/fhevm-npm.config.ts`).
 * Falls back to the validator repository's own `fhevm-npm.config.ts` (for temp-dir tests), or `BUILTIN_PLUGINS` alone
 * when neither defines a config file.
 */
export async function loadWorkspacePlugins(workspaceRoot: string): Promise<readonly RepoRulesPlugin[]> {
  const resolvedRoot = resolve(workspaceRoot);
  const cached = pluginCache.get(resolvedRoot);
  if (cached !== undefined) return cached;

  const candidate = findConfigFile(resolvedRoot);
  const fallback = resolvedRoot !== VALIDATOR_REPOSITORY ? findConfigFile(VALIDATOR_REPOSITORY) : undefined;

  let repoPlugins: readonly RepoRulesPlugin[] = [];
  if (candidate !== undefined) {
    try {
      const mod = (await import(pathToFileURL(candidate).href)) as { readonly default?: FhevmNpmConfig };
      repoPlugins = mod.default?.plugins ?? [];
    } catch (error) {
      const code = (error as { readonly code?: unknown }).code;
      if (code === 'ERR_MODULE_NOT_FOUND' && fallback !== undefined) {
        const mod = (await import(pathToFileURL(fallback).href)) as { readonly default?: FhevmNpmConfig };
        repoPlugins = mod.default?.plugins ?? [];
      } else {
        throw error;
      }
    }
  } else if (fallback !== undefined) {
    const mod = (await import(pathToFileURL(fallback).href)) as { readonly default?: FhevmNpmConfig };
    repoPlugins = mod.default?.plugins ?? [];
  }

  const loaded: readonly RepoRulesPlugin[] = [...BUILTIN_PLUGINS, ...repoPlugins];
  pluginCache.set(resolvedRoot, loaded);
  return loaded;
}

/** Synchronous cache lookup for callers that run after `loadWorkspacePlugins` (e.g. `celFacts`). */
export function getCachedWorkspacePlugins(workspaceRoot: string = VALIDATOR_REPOSITORY): readonly RepoRulesPlugin[] {
  return pluginCache.get(resolve(workspaceRoot)) ?? pluginCache.get(VALIDATOR_REPOSITORY) ?? BUILTIN_PLUGINS;
}

// Warm the cache once at module load for the validator repository so synchronous callers (`check cel`, `jsonDecidesRule`)
// see repo-local plugins declared in `fhevm-npm.config.ts` without any static import from `fhevm-npm/` into the host repo.
await loadWorkspacePlugins(VALIDATOR_REPOSITORY);
