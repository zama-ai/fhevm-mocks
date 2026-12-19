import type { NpmManifest } from '../manifest.ts';
import type { UpstreamReaders } from '../base/bump-vendored.ts';
import type { DeploymentsGit } from '../base/checks/deployments.ts';
import type { LiveChainsReaders } from '../base/checks/live-chains-rules.ts';
import type { RuleDecision } from '../base/checks/vendoring-rules.ts';
import type { Packer } from '../base/publish-pack.ts';
import type { GitSyncOptions } from '../base/two-way.ts';

/** A JSON-backed rule book registered for `check --rule <ID> --json`. */
export type JsonRuleBook = {
  readonly prefix: string;
  readonly name: string;
};

/** Input passed to every rule decider (core or plugin). */
export type PluginRuleChecksInput = {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
  readonly upstream?: UpstreamReaders | undefined;
  readonly pack?: Packer | undefined;
  readonly gitSync?: Pick<GitSyncOptions, 'readers' | 'sources'> | undefined;
  readonly liveChains?: LiveChainsReaders | undefined;
  readonly base?: string | undefined;
  readonly deploymentsGit?: DeploymentsGit | undefined;
};

export type PluginRuleDecider = (input: PluginRuleChecksInput) => RuleDecision | Promise<RuleDecision>;

/**
 * Uniform extension contract implemented by both built-in sibling plugins (`fhevm-npm/plugins/*`)
 * and external repo-local plugins (`fhevm-npm/repo-plugins/*`).
 */
export type RepoRulesPlugin = {
  /** Unique plugin identifier (e.g. "foundry", "generations", "fhevm-mocks"). */
  readonly name: string;
  /** Built-in plugins ship with the core repo; repo plugins live only in a consuming repository. */
  readonly tier: 'builtin' | 'repo';
  /** Optional manifest predicate; when false, the plugin's CEL facts stay inert for that manifest. */
  readonly enabled?: (manifest: NpmManifest) => boolean;
  /** Rule books owned by this plugin. */
  readonly books?: readonly JsonRuleBook[];
  /** Rule deciders owned by this plugin, keyed by RuleId (e.g. "GENER-01"). */
  readonly deciders?: Readonly<Record<string, PluginRuleDecider>>;
  /** Extra top-level keys merged into `celFacts` (e.g. `liveChains`, `cleartextGenerations`). */
  readonly celFacts?: (workspaceRoot: string, manifest: NpmManifest) => Readonly<Record<string, unknown>>;
};

/** Root configuration exported by `<workspaceRoot>/fhevm-npm.config.ts` (Hardhat v3 style). */
export type FhevmNpmConfig = {
  readonly plugins?: readonly RepoRulesPlugin[];
};

/** Identity helper giving `<workspaceRoot>/fhevm-npm.config.ts` full TypeScript type checking. */
export function defineConfig(config: FhevmNpmConfig): FhevmNpmConfig {
  return config;
}

/** Plugins active for a given manifest. */
export function activePlugins(plugins: readonly RepoRulesPlugin[], manifest: NpmManifest): readonly RepoRulesPlugin[] {
  return plugins.filter((plugin) => plugin.enabled?.(manifest) ?? true);
}

/** Merge core and plugin rule deciders, rejecting duplicate rule IDs. */
export function mergePluginDeciders(
  coreDeciders: Readonly<Record<string, PluginRuleDecider>>,
  plugins: readonly RepoRulesPlugin[],
): Readonly<Record<string, PluginRuleDecider>> {
  const merged: Record<string, PluginRuleDecider> = { ...coreDeciders };
  for (const plugin of plugins) {
    for (const [ruleId, decider] of Object.entries(plugin.deciders ?? {})) {
      if (Object.hasOwn(merged, ruleId)) {
        throw new Error(`plugin '${plugin.name}' registers duplicate rule decider '${ruleId}'`);
      }
      merged[ruleId] = decider;
    }
  }
  return merged;
}

/** Merge extra top-level CEL facts from active plugins, rejecting key collisions with core or other plugins. */
export function mergePluginCelFacts(
  workspaceRoot: string,
  manifest: NpmManifest,
  plugins: readonly RepoRulesPlugin[],
  reservedKeys: ReadonlySet<string>,
): Readonly<Record<string, unknown>> {
  const merged: Record<string, unknown> = {};
  for (const plugin of activePlugins(plugins, manifest)) {
    const extra = plugin.celFacts?.(workspaceRoot, manifest);
    if (extra === undefined) continue;
    for (const [key, value] of Object.entries(extra)) {
      if (value === undefined) continue;
      if (reservedKeys.has(key) || key in manifest || Object.hasOwn(merged, key)) {
        throw new Error(`plugin '${plugin.name}' collides on top-level CEL fact '${key}'`);
      }
      merged[key] = value;
    }
  }
  return merged;
}
