import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const SOURCE_WORKSPACE = join(import.meta.dirname, '..', '..', '..');
const CLI = fileURLToPath(new URL('../fhevm-npm.ts', import.meta.url));

/**
 * Builds a minimal, completely unrelated npm monorepo (`acme-monorepo`) with:
 * - zero `fhevm-npm.config.ts` / `repo-plugins/`
 * - zero `foundry`, `generations`, `cleartext-config.json`, `deployments/`, `fhevm-chains.config.json`
 * - vendored `fhevm-npm/{schemas,rules,engine/cel}` copied from this repository
 */
function createSecondRepo(): { readonly root: string; readonly cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-second-repo-'));
  execFileSync('git', ['init', '--quiet', root]);

  // Copy vendored engine metadata (schemas, generic rules, CEL index).
  cpSync(join(SOURCE_WORKSPACE, 'fhevm-npm', 'schemas'), join(root, 'fhevm-npm', 'schemas'), { recursive: true });
  cpSync(join(SOURCE_WORKSPACE, 'fhevm-npm', 'rules'), join(root, 'fhevm-npm', 'rules'), { recursive: true });
  cpSync(join(SOURCE_WORKSPACE, 'fhevm-npm', 'engine', 'cel'), join(root, 'fhevm-npm', 'engine', 'cel'), {
    recursive: true,
  });

  // Minimal root package.json (workspace-root, private dev package).
  writeFileSync(
    join(root, 'package.json'),
    `${JSON.stringify(
      {
        name: '@acme/monorepo-dev',
        version: '0.0.0',
        private: true,
        type: 'module',
        workspaces: ['packages/core'],
      },
      null,
      2,
    )}\n`,
  );

  // Minimal workspace member package.json (private dev package).
  mkdirSync(join(root, 'packages', 'core'), { recursive: true });
  writeFileSync(
    join(root, 'packages', 'core', 'package.json'),
    `${JSON.stringify(
      {
        name: '@acme/core-dev',
        version: '0.0.0',
        private: true,
        type: 'module',
        scripts: {
          clean: 'rm -rf dist',
          fmt: 'prettier --write .',
          'fmt:check': 'prettier --check .',
          lint: 'eslint .',
          'prettier:check': 'prettier --check .',
          'prettier:write': 'prettier --write .',
        },
      },
      null,
      2,
    )}\n`,
  );

  // Minimal npm-manifest.json with ONLY core fields (no foundry, no generations, no vendoring, no cleartext).
  writeFileSync(
    join(root, 'npm-manifest.json'),
    `${JSON.stringify(
      {
        $schema: './fhevm-npm/schemas/npm-manifest.schema.json',
        packageJson: {
          published: {
            required: ['name', 'version', 'license'],
            excluded: ['private', 'devDependencies', 'scripts'],
          },
          dev: { required: [], excluded: [] },
          'shared-helper': { required: [], excluded: [] },
          'internal-consumer': { required: [], excluded: [] },
          standalone: { required: [], excluded: [] },
          'non-package': { required: [], excluded: [] },
          'workspace-root': { required: [], excluded: [] },
        },
        packages: {
          '.': {
            kind: 'workspace-root',
            name: '@acme/monorepo-dev',
            private: true,
            type: 'esm',
            browser: false,
            member: false,
            generated: [
              {
                relPath: './fhevm-npm/rules',
                by: 'vendored from zama-ai/fhevm-repo-rules-core',
              },
            ],
          },
          './packages/core': {
            kind: 'shared-helper',
            name: '@acme/core-dev',
            private: true,
            type: 'esm',
            browser: false,
            member: true,
          },
        },
      },
      null,
      2,
    )}\n`,
  );

  return {
    root,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

function runCli(
  root: string,
  args: readonly string[],
): {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
} {
  const result = spawnSync(process.execPath, [CLI, ...args, '--root', root], {
    cwd: root,
    encoding: 'utf8',
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

test('synthetic 2nd repo: check json-schemas, check cel, check names, check workspaces, and check package-json pass with zero repo plugins', () => {
  const repo = createSecondRepo();
  try {
    for (const args of [
      ['check', 'json-schemas'],
      ['check', 'cel'],
      ['check', 'names'],
      ['check', 'workspaces'],
      ['check', 'package-json'],
    ]) {
      const res = runCli(repo.root, args);
      assert.equal(res.status, 0, `${args.join(' ')} failed:\nstdout: ${res.stdout}\nstderr: ${res.stderr}`);
    }
  } finally {
    repo.cleanup();
  }
});

test('synthetic 2nd repo: check --rule TOPOR-01,03,04,05 hold and TOPOR-02 has zero findings without any fhevm-mocks config', () => {
  const repo = createSecondRepo();
  try {
    for (const ruleId of ['TOPOR-01', 'TOPOR-03', 'TOPOR-04', 'TOPOR-05']) {
      const res = runCli(repo.root, ['check', '--rule', ruleId, '--json']);
      assert.equal(res.status, 0, `check --rule ${ruleId} failed:\nstdout: ${res.stdout}\nstderr: ${res.stderr}`);
      const parsed = JSON.parse(res.stdout) as { rule: string; result: string; items: unknown[] };
      assert.equal(parsed.rule, ruleId);
      assert.equal(parsed.result, 'holds');
      assert.deepEqual(parsed.items, []);
    }

    // TOPOR-02 probes every path field present in the manifest and reports absent optional sections as undecided (zero findings).
    const topor02 = runCli(repo.root, ['check', '--rule', 'TOPOR-02', '--json']);
    assert.ok(topor02.status === 0 || topor02.status === 2, `unexpected TOPOR-02 exit ${topor02.status}`);
    const parsed02 = JSON.parse(topor02.stdout) as {
      rule: string;
      result: string;
      items: readonly { action: string }[];
    };
    assert.equal(parsed02.rule, 'TOPOR-02');
    assert.notEqual(parsed02.result, 'broken');
    assert.deepEqual(
      parsed02.items.filter((i) => i.action !== 'report' && i.action !== 'prompt'),
      [],
    );
  } finally {
    repo.cleanup();
  }
});

test('synthetic 2nd repo: reg resolves core rules from fhevm-npm/rules/ without any repo-local rules/ folder', () => {
  const repo = createSecondRepo();
  try {
    const res = spawnSync(process.execPath, [CLI, 'reg', 'TOPOR-01'], {
      cwd: repo.root,
      encoding: 'utf8',
    });
    assert.equal(res.status, 0, `reg TOPOR-01 failed:\nstdout: ${res.stdout}\nstderr: ${res.stderr}`);
    assert.match(res.stdout, /TOPOR-01/);
  } finally {
    repo.cleanup();
  }
});

test('standalone submodule: copying fhevm-npm/ alone as fhevm-repo-rules-core/ typechecks and runs CLI with zero host repo', () => {
  const sandbox = mkdtempSync(join(tmpdir(), 'standalone-fhevm-repo-rules-core-'));
  const standalone = join(sandbox, 'fhevm-repo-rules-core');
  try {
    mkdirSync(standalone, { recursive: true });
    for (const item of ['engine', 'rules', 'schemas', 'skills', 'fhevm-npm.ts', 'package.json', 'tsconfig.json']) {
      cpSync(join(SOURCE_WORKSPACE, 'fhevm-npm', item), join(standalone, item), { recursive: true });
    }
    symlinkSync(join(SOURCE_WORKSPACE, 'fhevm-npm', 'node_modules'), join(standalone, 'node_modules'));

    const tsc = join(standalone, 'node_modules', '.bin', 'tsc');
    const typecheck = spawnSync(tsc, ['-p', join(standalone, 'tsconfig.json'), '--noEmit'], {
      cwd: standalone,
      encoding: 'utf8',
    });
    assert.equal(typecheck.status, 0, `standalone tsc failed:\n${typecheck.stdout}${typecheck.stderr}`);

    const reg = spawnSync(process.execPath, [join(standalone, 'fhevm-npm.ts'), 'reg', 'TOPOR-01'], {
      cwd: standalone,
      encoding: 'utf8',
    });
    assert.equal(reg.status, 0, `standalone reg TOPOR-01 failed:\n${reg.stdout}${reg.stderr}`);
    assert.match(reg.stdout, /TOPOR-01/);

    const cmds = spawnSync(process.execPath, [join(standalone, 'fhevm-npm.ts'), 'commands', '--json'], {
      cwd: standalone,
      encoding: 'utf8',
    });
    assert.equal(cmds.status, 0, `standalone commands --json failed:\n${cmds.stdout}${cmds.stderr}`);
    const parsedCmds = JSON.parse(cmds.stdout) as { path: string; owner: string }[];
    assert.ok(parsedCmds.some((c) => c.path === 'commands'));
    assert.ok(parsedCmds.some((c) => c.path === 'check distribution exists'));
    assert.ok(parsedCmds.some((c) => c.path === 'test-engine run'));
    assert.deepEqual(
      parsedCmds.filter((c) => c.owner === 'repo-plugin'),
      [],
      'standalone submodule must expose zero repo-plugin commands',
    );
    for (const hostPath of ['check cleartext-config', 'generate cleartext-config', 'check deployments']) {
      assert.ok(
        !parsedCmds.some((c) => c.path === hostPath),
        `standalone submodule must not expose host command '${hostPath}'`,
      );
    }
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
});
