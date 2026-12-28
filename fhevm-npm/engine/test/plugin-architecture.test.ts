import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { celFacts } from '../base/cel/facts.ts';
import { celEvaluation, readCelRules } from '../base/cel/rules.ts';
import { buildCliProgram, parseCli } from '../cli-options.ts';
import {
  COMMAND_METADATA,
  EXIT_ACTION,
  EXIT_CHECK,
  collectDocumentedCommands,
  mergePluginCommandMetadata,
} from '../command-metadata.ts';
import { ENFORCED_RULES, mergePluginEnforcedRules, mergePluginRequiredOptions } from '../enforced-rules.ts';
import { loadNpmManifest, type NpmManifest } from '../manifest.ts';
import { loadWorkspacePlugins } from '../plugins/config.ts';
import {
  BUILTIN_PLUGINS,
  activePlugins,
  collectPluginCommands,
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

test('core COMMAND_METADATA, ENFORCED_RULES, and zero-plugin CLI tree contain zero repo-plugin commands', () => {
  for (const [path, entry] of Object.entries(COMMAND_METADATA)) {
    assert.notEqual(
      entry.owner,
      'repo-plugin',
      `core COMMAND_METADATA['${path}'] must not declare a repo-plugin command`,
    );
  }
  const coreCliPaths = new Set(collectDocumentedCommands(buildCliProgram({}, []).program).map((c) => c.path));
  for (const hostPath of ['check cleartext-config', 'generate cleartext-config', 'check deployments']) {
    assert.ok(!(hostPath in ENFORCED_RULES), `core ENFORCED_RULES must not contain '${hostPath}'`);
    assert.ok(!coreCliPaths.has(hostPath), `core CLI tree must not contain '${hostPath}'`);
  }
});

test('plugin-owned CLI commands register dynamically and reject duplicate or colliding command paths', async () => {
  const loaded = await loadWorkspacePlugins(WORKSPACE_ROOT);
  const pluginCommands = collectPluginCommands(loaded);
  assert.deepEqual(pluginCommands.map((c) => c.commandPath).sort(), [
    'check cleartext-config',
    'check deployments',
    'generate cleartext-config',
  ]);

  const mergedMetadata = mergePluginCommandMetadata(loaded);
  for (const { commandPath, pluginName } of pluginCommands) {
    assert.equal(mergedMetadata[commandPath]?.owner, 'repo-plugin');
    assert.equal(mergedMetadata[commandPath]?.pluginHandler, pluginName);
  }

  const collidingCore: RepoRulesPlugin = {
    name: 'colliding',
    tier: 'repo',
    commands: [
      {
        path: ['check', 'names'],
        summary: 'Duplicate core command.',
        description: 'Duplicate core command.',
        effects: { writes: 'none', network: false },
        exitCodes: EXIT_CHECK,
        enforcedRules: ['NR-01'],
        run: () => {},
      },
    ],
  };
  assert.throws(
    () => mergePluginCommandMetadata([collidingCore]),
    /collides with core COMMAND_METADATA key 'check names'/,
  );
  assert.throws(() => mergePluginEnforcedRules([collidingCore]), /collides with core ENFORCED_RULES key 'check names'/);

  const emptyPath: RepoRulesPlugin = {
    name: 'empty-path',
    tier: 'repo',
    commands: [
      {
        path: [],
        summary: 'Empty.',
        description: 'Empty.',
        effects: { writes: 'none', network: false },
        exitCodes: EXIT_CHECK,
        run: () => {},
      },
    ],
  };
  assert.throws(() => collectPluginCommands([emptyPath]), /empty path/);

  assert.throws(
    () => collectPluginCommands([collidingCore, { ...collidingCore, name: 'colliding-2' }]),
    /duplicate CLI command 'check names'/,
  );

  const badSegment: RepoRulesPlugin = {
    name: 'bad-segment',
    tier: 'repo',
    commands: [
      {
        path: ['check', 'has space'],
        summary: 'Bad.',
        description: 'Bad.',
        effects: { writes: 'none', network: false },
        exitCodes: EXIT_CHECK,
        run: () => {},
      },
    ],
  };
  assert.throws(() => collectPluginCommands([badSegment]), /invalid path segment 'has space'/);

  // buildCliProgram rejects colliding with an existing core command OR nesting under an existing leaf.
  assert.throws(() => buildCliProgram({}, [collidingCore]), /collides with existing CLI command 'check names'/);
  const nestUnderLeaf: RepoRulesPlugin = {
    name: 'nest-under-leaf',
    tier: 'repo',
    commands: [
      {
        path: ['check', 'names', 'extra'],
        summary: 'Nest under leaf.',
        description: 'Nest under leaf.',
        effects: { writes: 'none', network: false },
        exitCodes: EXIT_CHECK,
        run: () => {},
      },
    ],
  };
  assert.throws(() => buildCliProgram({}, [nestUnderLeaf]), /cannot nest under existing leaf command 'names'/);

  // mergePluginRequiredOptions merges and rejects collisions with core keys.
  const collidingRequiredOpts: RepoRulesPlugin = {
    name: 'colliding-req',
    tier: 'repo',
    commands: [
      {
        path: ['sync', 'vendored'],
        summary: 'Colliding.',
        description: 'Colliding.',
        effects: { writes: 'local', network: false },
        exitCodes: EXIT_ACTION,
        requiredOptions: { 'NR-42a': { given: ['check'] } },
        run: () => {},
      },
    ],
  };
  assert.throws(
    () => mergePluginRequiredOptions([collidingRequiredOpts]),
    /collides with core REQUIRED_OPTIONS key 'sync vendored'/,
  );
  const mergedRequired = mergePluginRequiredOptions(loaded);
  assert.deepEqual(mergedRequired['check deployments']?.['NR-84'], { given: ['base'] });
});

test('synthetic plugin command under a new group preserves optional/variadic positional args and options', () => {
  const customPlugin: RepoRulesPlugin = {
    name: 'acme',
    tier: 'repo',
    commands: [
      {
        path: ['acme', 'deploy'],
        summary: 'Deploy an acme target.',
        description: 'Deploy an acme target with optional env and variadic tags.',
        arguments: [
          { name: '<target>', description: 'target name' },
          { name: '[env]', description: 'optional environment' },
          { name: '[tags...]', description: 'optional tags' },
        ],
        options: [
          { flags: '--dry-run', description: 'simulate only', defaultValue: false },
          { flags: '--region <name>', description: 'cloud region' },
        ],
        effects: { writes: 'local', network: false },
        exitCodes: EXIT_ACTION,
        run: () => {},
      },
    ],
  };

  const omitted = parseCli(['acme', 'deploy', 'api'], [customPlugin]);
  assert.equal(omitted.command, 'plugin-command');
  if (omitted.command !== 'plugin-command') throw new Error('unreachable');
  assert.equal(omitted.pluginName, 'acme');
  assert.deepEqual(omitted.args, ['api', undefined, []]);
  assert.equal(omitted.options['dryRun'], false);
  assert.equal(omitted.options['region'], undefined);

  const full = parseCli(['acme', 'deploy', 'api', 'prod', 'v1', 'v2', '--dry-run', '--region', 'eu'], [customPlugin]);
  assert.equal(full.command, 'plugin-command');
  if (full.command !== 'plugin-command') throw new Error('unreachable');
  assert.deepEqual(full.args, ['api', 'prod', ['v1', 'v2']]);
  assert.equal(full.options['dryRun'], true);
  assert.equal(full.options['region'], 'eu');
});

test('--root <other-workspace> loads workspace-local plugin commands for execution and commands introspection', () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'fhevm-npm-root-plugin-'));
  const cli = fileURLToPath(new URL('../fhevm-npm.ts', import.meta.url));
  const metadataUrl = new URL('../command-metadata.ts', import.meta.url).href;
  try {
    writeFileSync(
      join(tempRoot, 'fhevm-npm.config.ts'),
      `import { EXIT_ACTION } from ${JSON.stringify(metadataUrl)};
export default {
  plugins: [
    {
      name: 'temp-workspace-plugin',
      tier: 'repo',
      commands: [
        {
          path: ['custom', 'ping'],
          summary: 'Ping from temp workspace plugin.',
          description: 'Prints a deterministic greeting from the temp workspace.',
          effects: { writes: 'none', network: false },
          exitCodes: EXIT_ACTION,
          run: ({ workspaceRoot }) => {
            console.log('pong:' + workspaceRoot);
          },
        },
      ],
    },
  ],
};
`,
    );

    const execRes = spawnSync(process.execPath, [cli, '--root', tempRoot, 'custom', 'ping'], {
      cwd: WORKSPACE_ROOT,
      encoding: 'utf8',
    });
    assert.equal(execRes.status, 0, `custom ping failed:\n${execRes.stdout}${execRes.stderr}`);
    assert.equal(execRes.stdout.trim(), `pong:${tempRoot}`);

    const catalogRes = spawnSync(
      process.execPath,
      [cli, '--root', tempRoot, 'commands', '--owner', 'repo-plugin', '--json'],
      { cwd: WORKSPACE_ROOT, encoding: 'utf8' },
    );
    assert.equal(catalogRes.status, 0, `commands --root failed:\n${catalogRes.stdout}${catalogRes.stderr}`);
    const entries = JSON.parse(catalogRes.stdout) as { path: string; pluginHandler?: string }[];
    assert.deepEqual(
      entries.map((e) => ({ path: e.path, pluginHandler: e.pluginHandler })),
      [{ path: 'custom ping', pluginHandler: 'temp-workspace-plugin' }],
    );
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});
