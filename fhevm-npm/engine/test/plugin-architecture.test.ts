import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { celFacts } from '../base/cel/facts.ts';
import { celEvaluation, readCelRules } from '../base/cel/rules.ts';
import { COMMAND_METADATA } from '../command-metadata.ts';
import { loadNpmManifest, type NpmManifest } from '../manifest.ts';
import { loadWorkspacePlugins } from '../plugins/config.ts';
import {
  BUILTIN_PLUGINS,
  activePlugins,
  mergePluginCelFacts,
  mergePluginDeciders,
  type RepoRulesPlugin,
} from '../plugins/index.ts';

const WORKSPACE_ROOT = join(import.meta.dirname, '..', '..', '..');
const TOOL_ROOT = join(WORKSPACE_ROOT, 'fhevm-npm');

function collectTsFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...collectTsFiles(full));
    else if (entry.name.endsWith('.ts')) files.push(full);
  }
  return files;
}

const REPO_PLUGIN_IMPORT = /\bfrom\s+['"][^'"]*repo-plugins\//;

test('boundary: no file anywhere inside fhevm-npm/ statically imports from repo-plugins/', () => {
  for (const file of collectTsFiles(TOOL_ROOT)) {
    const source = readFileSync(file, 'utf8');
    assert.ok(!REPO_PLUGIN_IMPORT.test(source), `${file} must not statically import from repo-plugins/`);
  }
});

test('boundary: no file inside fhevm-npm/engine/plugins/ contains any cleartext logic or reference', () => {
  for (const file of collectTsFiles(join(TOOL_ROOT, 'engine', 'plugins'))) {
    const source = readFileSync(file, 'utf8');
    assert.ok(!/cleartext/i.test(source), `${file} must not contain cleartext logic`);
  }
});

test('boundary: fhevm-npm/engine/ ships zero deployments/ or cleartext-config modules and fhevm-npm/schemas/ ships zero cleartext schemas', () => {
  for (const file of collectTsFiles(join(TOOL_ROOT, 'engine'))) {
    const base = file.split('/').at(-1) ?? '';
    assert.ok(
      !/^((check-)?deployments(-rules)?|(check-|generate-)cleartext-config)\.test\.ts$|^((check-)?deployments(-rules)?|(check-|generate-)cleartext-config)\.ts$/.test(
        base,
      ),
      `${file} belongs in repo-plugins/`,
    );
  }
  for (const entry of readdirSync(join(TOOL_ROOT, 'schemas'))) {
    assert.ok(!/cleartext/i.test(entry), `fhevm-npm/schemas/${entry} belongs in repo-plugins/`);
  }
});

test('loadWorkspacePlugins loads fhevm-npm.config.ts dynamically from the workspace root', async () => {
  const plugins = await loadWorkspacePlugins(WORKSPACE_ROOT);
  const names = plugins.map((p) => p.name);
  assert.ok(names.includes('foundry'));
  assert.ok(names.includes('generations'));
  assert.ok(names.includes('vendoring'));
  assert.ok(names.includes('documentation'));
  assert.ok(names.includes('live-chains'));
  assert.ok(names.includes('fhetest'));
  assert.ok(names.includes('fhevm-mocks'));
});

test('activePlugins disables manifest-gated built-in plugins when their manifest section is absent', () => {
  const minimalManifest: NpmManifest = {
    packageJson: { published: { required: [], excluded: [] } },
    packages: {
      '.': { kind: 'workspace-root', name: 'root', private: true, type: 'esm', browser: false, member: false },
    },
  };
  const activeNames = activePlugins(BUILTIN_PLUGINS, minimalManifest).map((p) => p.name);
  assert.ok(!activeNames.includes('foundry'));
  assert.ok(!activeNames.includes('generations'));
  assert.ok(activeNames.includes('vendoring'));
  assert.ok(activeNames.includes('documentation'));
});

test('mergePluginDeciders and mergePluginCelFacts reject duplicate rule IDs and fact key collisions', () => {
  const dummy: RepoRulesPlugin = {
    name: 'dup',
    tier: 'repo',
    deciders: { 'TOPOR-01': () => ({ violations: [], undecided: [] }) },
    celFacts: () => ({ releaseLine: '0.14' }),
  };
  assert.throws(
    () => mergePluginDeciders({ 'TOPOR-01': () => ({ violations: [], undecided: [] }) }, [dummy]),
    /duplicate rule decider 'TOPOR-01'/,
  );
  const manifest = loadNpmManifest(join(WORKSPACE_ROOT, 'npm-manifest.json'));
  assert.throws(
    () => mergePluginCelFacts(WORKSPACE_ROOT, manifest, [dummy], new Set(['releaseLine'])),
    /collides on top-level CEL fact 'releaseLine'/,
  );
});

test('celFacts with zero plugins omits repo-specific facts while all CEL rules still evaluate cleanly', async () => {
  const manifest = loadNpmManifest(join(WORKSPACE_ROOT, 'npm-manifest.json'));
  const loaded = await loadWorkspacePlugins(WORKSPACE_ROOT);
  const withPlugins = celFacts(WORKSPACE_ROOT, manifest, loaded);
  assert.ok('liveChains' in withPlugins);
  assert.ok('fhetest' in withPlugins);
  assert.ok('cleartextGenerations' in withPlugins);

  const withoutPlugins = celFacts(WORKSPACE_ROOT, manifest, []);
  assert.ok(!('liveChains' in withoutPlugins));
  assert.ok(!('fhetest' in withoutPlugins));
  assert.ok(!('cleartextGenerations' in withoutPlugins));

  // Cross-book CEL guards (`has(...)`) ensure every rule degrades cleanly without crashing.
  const rules = readCelRules(WORKSPACE_ROOT);
  const result = celEvaluation(rules, withoutPlugins);
  assert.deepEqual(result.undecided, []);
  assert.deepEqual(result.violations, []);
});

test('COMMAND_METADATA repo-plugin handlers match dynamically loaded workspace plugin registrations', async () => {
  const loaded = await loadWorkspacePlugins(WORKSPACE_ROOT);
  const registeredHandlers = new Set<string>();
  for (const plugin of loaded) {
    for (const key of Object.keys(plugin.checkCommands ?? {})) registeredHandlers.add(key);
    for (const key of Object.keys(plugin.cliCommands ?? {})) registeredHandlers.add(key);
  }

  const declaredHandlers = new Set<string>();
  for (const [path, entry] of Object.entries(COMMAND_METADATA)) {
    if (entry.owner !== 'repo-plugin') continue;
    assert.ok(entry.pluginHandler !== undefined, `${path}: missing pluginHandler`);
    declaredHandlers.add(entry.pluginHandler);
    assert.ok(
      registeredHandlers.has(entry.pluginHandler),
      `${path}: pluginHandler '${entry.pluginHandler}' is not registered by any loaded workspace plugin`,
    );
  }

  for (const handler of registeredHandlers) {
    assert.ok(
      declaredHandlers.has(handler),
      `loaded workspace plugin handler '${handler}' has no repo-plugin entry in COMMAND_METADATA`,
    );
  }
});
