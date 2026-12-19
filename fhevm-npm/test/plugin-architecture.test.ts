import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { celFacts } from '../base/cel/facts.ts';
import { celEvaluation, readCelRules } from '../base/cel/rules.ts';
import { loadNpmManifest, type NpmManifest } from '../manifest.ts';
import {
  BUILTIN_PLUGINS,
  activePlugins,
  mergePluginCelFacts,
  mergePluginDeciders,
  type RepoRulesPlugin,
} from '../plugins/index.ts';
import { ALL_PLUGINS, REPO_PLUGINS } from '../repo-plugins/index.ts';

const WORKSPACE_ROOT = join(import.meta.dirname, '..', '..');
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

test('boundary: built-in plugins never import from repo-plugins/', () => {
  for (const file of collectTsFiles(join(TOOL_ROOT, 'plugins'))) {
    const source = readFileSync(file, 'utf8');
    assert.ok(!REPO_PLUGIN_IMPORT.test(source), `${file} must not import from repo-plugins/`);
  }
});

test('boundary: base/ never imports from repo-plugins/ except the celFacts plugin registry entry point', () => {
  const allowed = join(TOOL_ROOT, 'base', 'cel', 'facts.ts');
  for (const file of collectTsFiles(join(TOOL_ROOT, 'base'))) {
    if (file === allowed) continue;
    const source = readFileSync(file, 'utf8');
    assert.ok(!REPO_PLUGIN_IMPORT.test(source), `${file} must not import from repo-plugins/`);
  }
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

test('celFacts with zero plugins omits repo-specific facts while all CEL rules still evaluate cleanly', () => {
  const manifest = loadNpmManifest(join(WORKSPACE_ROOT, 'npm-manifest.json'));
  const withPlugins = celFacts(WORKSPACE_ROOT, manifest, ALL_PLUGINS);
  assert.ok('liveChains' in withPlugins);
  assert.ok('cleartextGenerations' in withPlugins);

  const withoutPlugins = celFacts(WORKSPACE_ROOT, manifest, []);
  assert.ok(!('liveChains' in withoutPlugins));
  assert.ok(!('cleartextGenerations' in withoutPlugins));

  // Cross-book CEL guards (`has(...)`) ensure every rule degrades cleanly without crashing.
  const rules = readCelRules(WORKSPACE_ROOT);
  const result = celEvaluation(rules, withoutPlugins);
  assert.deepEqual(result.undecided, []);
  assert.deepEqual(result.violations, []);
  assert.equal(REPO_PLUGINS.length, 1);
});
