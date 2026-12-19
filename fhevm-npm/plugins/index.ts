import type { RepoRulesPlugin } from './contract.ts';
import { documentationPlugin } from './documentation/index.ts';
import { fhetestPlugin } from './fhetest/index.ts';
import { foundryPlugin } from './foundry/index.ts';
import { generationsPlugin } from './generations/index.ts';
import { liveChainsPlugin } from './live-chains/index.ts';
import { vendoringPlugin } from './vendoring/index.ts';

export type {
  FhevmNpmConfig,
  JsonRuleBook,
  PluginRuleChecksInput,
  PluginRuleDecider,
  RepoRulesPlugin,
} from './contract.ts';
export { activePlugins, defineConfig, mergePluginCelFacts, mergePluginDeciders } from './contract.ts';

/** Built-in sibling plugins shipped alongside core (generic monorepo + pure FHEVM host-contracts & FHETest). */
export const BUILTIN_PLUGINS: readonly RepoRulesPlugin[] = [
  foundryPlugin,
  generationsPlugin,
  vendoringPlugin,
  documentationPlugin,
  liveChainsPlugin,
  fhetestPlugin,
];
