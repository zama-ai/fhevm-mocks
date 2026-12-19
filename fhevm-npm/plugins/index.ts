import type { RepoRulesPlugin } from './contract.ts';
import { documentationPlugin } from './documentation/index.ts';
import { foundryPlugin } from './foundry/index.ts';
import { generationsPlugin } from './generations/index.ts';
import { vendoringPlugin } from './vendoring/index.ts';

export type { JsonRuleBook, PluginRuleChecksInput, PluginRuleDecider, RepoRulesPlugin } from './contract.ts';
export { activePlugins, mergePluginCelFacts, mergePluginDeciders } from './contract.ts';

/** Tier 1 built-in sibling plugins shipped alongside core. */
export const BUILTIN_PLUGINS: readonly RepoRulesPlugin[] = [
  foundryPlugin,
  generationsPlugin,
  vendoringPlugin,
  documentationPlugin,
];
