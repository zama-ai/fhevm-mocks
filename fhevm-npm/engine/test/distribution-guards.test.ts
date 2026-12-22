import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  type GuardsInspection,
  WORKFLOWS_DIR,
  inspectDistributionGuards,
  inspectPublishVerification,
} from '../base/checks/distribution-guards.ts';
import { canPublish } from '../base/distribution-guard.ts';
import { loadNpmManifest } from '../manifest.ts';

// DISTR-06: every job that writes to npmjs.com is preceded by the publish guard, on the payload its chain packs, and
// no workflow that publishes writes the release branch as a literal. Each mutant edits a copy of the real workflows.

const WORKSPACE_ROOT = join(import.meta.dirname, '..', '..', '..');
const MANIFEST = loadNpmManifest(join(WORKSPACE_ROOT, 'npm-manifest.json'));
const PACKAGE = 'sdk-cleartext-publish-package.yml';
const GUARD_RUN = './fhevm-npm-cli distribution can-publish "${PAYLOAD}" --to npm --ref "${REF}"';
const SOLDEER = 'sdk-cleartext-publish-forge-soldeer.yml';
const SOLDEER_GUARD_RUN = './fhevm-npm-cli distribution can-publish "./${PAYLOAD}" --to soldeer --ref "${REF}"';

/** Judges a copy of the real workflows, `edit` applied to the text of each file it names. */
function inspectCopy(edits: Readonly<Record<string, (text: string) => string>> = {}): GuardsInspection {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-guards-'));
  try {
    cpSync(join(WORKSPACE_ROOT, WORKFLOWS_DIR), join(workspace, WORKFLOWS_DIR), { recursive: true });
    for (const [file, edit] of Object.entries(edits)) {
      const path = join(workspace, WORKFLOWS_DIR, file);
      let text = '';
      try {
        text = readFileSync(path, 'utf8');
      } catch {
        // a new file
      }
      writeFileSync(path, edit(text));
    }
    return inspectDistributionGuards(workspace, MANIFEST);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

function lines(result: GuardsInspection): readonly string[] {
  return result.violations.map((violation) => `${violation.packageKey}: ${violation.message}`);
}

function replaceOnce(text: string, from: string, to: string): string {
  assert.equal(text.split(from).length, 2, `'${from}' is not in the workflow exactly once`);
  return text.replace(from, to);
}

test('DISTR-06 holds on the real workflows: the job that writes to npmjs.com and the one that pushes to Soldeer are guarded', () => {
  const result = inspectCopy();
  assert.deepEqual(lines(result), []);
  assert.deepEqual(result.undecided, []);
  assert.deepEqual(result.guarded, [
    `${WORKFLOWS_DIR}/${SOLDEER}: job publish pushes to soldeer.xyz (step "Push to Soldeer"), guarded by "Refuse a payload the manifest does not publish to Soldeer"`,
    `${WORKFLOWS_DIR}/${PACKAGE}: job publish writes to npmjs.com (step "Publish to npm"), guarded by "Refuse a payload the manifest does not publish to npm"`,
  ]);
});

test('DISTR-06.1: the Soldeer workflow of 2c0fc919, with no guard, is a finding; the guard refuses a payload Soldeer does not get', () => {
  const before = execFileSync('git', ['show', `2c0fc919:${WORKFLOWS_DIR}/${SOLDEER}`], {
    cwd: WORKSPACE_ROOT,
    encoding: 'utf8',
  });
  assert.deepEqual(lines(inspectCopy({ [SOLDEER]: () => before })), [
    `${WORKFLOWS_DIR}/${SOLDEER}: DISTR-06.1: job publish pushes to soldeer.xyz (step "Push to Soldeer") with no distribution can-publish --to soldeer before it, in that job or a job it needs`,
  ]);
  assert.deepEqual(canPublish({ manifest: MANIFEST, key: './hardhat/v3/fhevm-hardhat-template/pkg', to: 'soldeer' }), [
    './hardhat/v3/fhevm-hardhat-template/pkg has no soldeer destination: its distribution does not name soldeer (DISTD-01)',
  ]);
});

test('DISTR-06: a forge soldeer push --dry-run is not a write', () => {
  const workflow = [
    'name: rehearse',
    'on: workflow_dispatch',
    'jobs:',
    '  zip:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - name: Build the zip',
    '        run: forge soldeer push "${NAME}~${VERSION}" ./pkg --dry-run --skip-warnings',
    '',
  ].join('\n');
  assert.deepEqual(lines(inspectCopy({ 'rehearse.yml': () => workflow })), []);
  const real = workflow.replace(' --dry-run', '');
  assert.deepEqual(lines(inspectCopy({ 'rehearse.yml': () => real })), [
    `${WORKFLOWS_DIR}/rehearse.yml: DISTR-06.1: job zip pushes to soldeer.xyz (step "Build the zip") with no distribution can-publish --to soldeer before it, in that job or a job it needs`,
  ]);
});

const SOLDEER_MUTANTS: readonly {
  readonly name: string;
  readonly subRule: string;
  readonly fragment: string;
  readonly edit: (text: string) => string;
}[] = [
  {
    name: 'a guard on npm before the Soldeer push',
    subRule: 'DISTR-06.1',
    fragment: 'with no distribution can-publish --to soldeer before it',
    edit: (text) => replaceOnce(text, SOLDEER_GUARD_RUN, SOLDEER_GUARD_RUN.replace('--to soldeer', '--to npm')),
  },
  {
    name: 'a Soldeer guard without --ref',
    subRule: 'DISTR-06.2',
    fragment: 'has no --ref',
    edit: (text) => replaceOnce(text, SOLDEER_GUARD_RUN, SOLDEER_GUARD_RUN.replace(' --ref "${REF}"', '')),
  },
  {
    name: 'a Soldeer guard job that reads a secret',
    subRule: 'DISTR-06.1',
    fragment: 'runs in job guard, which holds a credential (reads secrets.)',
    edit: (text) =>
      replaceOnce(
        text,
        `          REF: \${{ github.ref }}\n        run: ${SOLDEER_GUARD_RUN}`,
        `          REF: \${{ github.ref }}\n          TOKEN: \${{ secrets.SOLDEER_TOKEN }}\n        run: ${SOLDEER_GUARD_RUN}`,
      ),
  },
  {
    name: 'a Soldeer guard whose failure does not stop the job',
    subRule: 'DISTR-06.1',
    fragment: 'does not stop the job',
    edit: (text) => replaceOnce(text, SOLDEER_GUARD_RUN, `${SOLDEER_GUARD_RUN} || true`),
  },
];

for (const mutant of SOLDEER_MUTANTS) {
  test(`${mutant.subRule}: ${mutant.name} is a finding`, () => {
    const result = inspectCopy({ [SOLDEER]: mutant.edit });
    assert.ok(
      lines(result).some((line) => line.includes(`: ${mutant.subRule}: `) && line.includes(mutant.fragment)),
      JSON.stringify(result, undefined, 2),
    );
  });
}

test('the Hardhat 2 plugin workflow, restored, publishes through the guarded workflow, whose guard refuses it', () => {
  const restored = execFileSync(
    'git',
    ['show', '34e432eb^:.github/workflows/sdk-cleartext-publish-hardhat-plugin-v2.yml'],
    { cwd: WORKSPACE_ROOT, encoding: 'utf8' },
  );
  const result = inspectCopy({ 'sdk-cleartext-publish-hardhat-plugin-v2.yml': () => restored });
  assert.deepEqual(lines(result), []);
  assert.notDeepEqual(canPublish({ manifest: MANIFEST, key: './hardhat/v2/plugin/pkg', to: 'npm' }), []);
});

test('DISTR-06.1: the guard in the job that packs, as dbf20a1f had it, is a finding: it needs a job of its own', () => {
  const before = execFileSync('git', ['show', `dbf20a1f:${WORKFLOWS_DIR}/${PACKAGE}`], {
    cwd: WORKSPACE_ROOT,
    encoding: 'utf8',
  });
  assert.deepEqual(lines(inspectCopy({ [PACKAGE]: () => before })), [
    `${WORKFLOWS_DIR}/${PACKAGE}: DISTR-06.1: job publish writes to npmjs.com (step "Publish to npm"); its guard (step "Refuse a payload the manifest does not publish to npm") runs in job build, which also packs or writes to npmjs.com: the guard needs a job of its own`,
  ]);
});

const MUTANTS: readonly {
  readonly name: string;
  readonly subRule: string;
  readonly fragment?: string;
  readonly edit: (text: string) => string;
}[] = [
  {
    name: 'no guard before the publish',
    subRule: 'DISTR-06.1',
    edit: (text) => replaceOnce(text, GUARD_RUN, 'echo no guard'),
  },
  {
    name: 'a guard on another payload than publish pack',
    subRule: 'DISTR-06.1',
    edit: (text) =>
      replaceOnce(
        text,
        GUARD_RUN,
        './fhevm-npm-cli distribution can-publish ./foundry/forge-fhevm-std/pkg --to npm --ref "${REF}"',
      ),
  },
  {
    name: 'a guard whose failure does not stop the job',
    subRule: 'DISTR-06.1',
    edit: (text) => replaceOnce(text, GUARD_RUN, `${GUARD_RUN} || true`),
  },
  {
    name: 'a guard without --ref',
    subRule: 'DISTR-06.2',
    edit: (text) => replaceOnce(text, GUARD_RUN, './fhevm-npm-cli distribution can-publish "${PAYLOAD}" --to npm'),
  },
  {
    name: 'a guard job that holds id-token: write',
    subRule: 'DISTR-06.1',
    fragment: 'runs in job guard, which holds a credential (id-token: write)',
    edit: (text) =>
      replaceOnce(
        text,
        '  guard:\n    name: sdk-publish-payload/guard\n    runs-on: ubuntu-latest\n    permissions:\n',
        "  guard:\n    name: sdk-publish-payload/guard\n    runs-on: ubuntu-latest\n    permissions:\n      id-token: 'write'\n",
      ),
  },
  {
    name: 'a guard job that reads a secret',
    subRule: 'DISTR-06.1',
    fragment: 'runs in job guard, which holds a credential (reads secrets.)',
    edit: (text) =>
      replaceOnce(
        text,
        '          REF: ${{ github.ref }}\n        run: ./fhevm-npm-cli distribution can-publish',
        '          REF: ${{ github.ref }}\n          TOKEN: ${{ secrets.NPM_TOKEN }}\n        run: ./fhevm-npm-cli distribution can-publish',
      ),
  },
  {
    name: 'a packing job that does not need the guard job',
    subRule: 'DISTR-06.1',
    fragment: 'job build packs without needing job guard',
    edit: (text) =>
      replaceOnce(
        text.replaceAll('needs.guard.outputs.payload', 'inputs.payload'),
        '    name: sdk-publish-payload/build\n    needs: guard\n',
        '    name: sdk-publish-payload/build\n',
      ),
  },
  {
    name: 'the release branch written as a literal, as ALLOWED_REF was',
    subRule: 'DISTR-06.2',
    edit: (text) =>
      replaceOnce(
        text,
        '          REF: ${{ github.ref }}\n        run: |\n',
        '          REF: ${{ github.ref }}\n          ALLOWED_REF: refs/heads/release/0.14.x\n        run: |\n',
      ),
  },
];

for (const mutant of MUTANTS) {
  test(`${mutant.subRule}: ${mutant.name} is a finding`, () => {
    const result = inspectCopy({ [PACKAGE]: mutant.edit });
    assert.ok(
      lines(result).some((line) => line.includes(`: ${mutant.subRule}: `) && line.includes(mutant.fragment ?? '')),
      JSON.stringify(result, undefined, 2),
    );
  });
}

test('DISTR-06.1: a new workflow that runs npm publish with no guard is a finding; a comment is not a publish', () => {
  const workflow = [
    'name: rogue',
    'on: workflow_dispatch',
    'jobs:',
    '  ship:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - name: Publish',
    '        run: |',
    '          # npm publish in a comment counts for nothing',
    '          npm publish ./tarball.tgz',
    '',
  ].join('\n');
  const result = inspectCopy({ 'rogue.yml': () => workflow });
  assert.deepEqual(lines(result), [
    `${WORKFLOWS_DIR}/rogue.yml: DISTR-06.1: job ship writes to npmjs.com (step "Publish") with no distribution can-publish --to npm before it, in that job or a job it needs`,
  ]);
  const comment = workflow.replace('          npm publish ./tarball.tgz\n', '          echo nothing\n');
  assert.deepEqual(lines(inspectCopy({ 'rogue.yml': () => comment })), []);
});

test('a workflow the reader cannot read leaves DISTR-06 not decided, never passed', () => {
  const result = inspectCopy({ 'anchors.yml': () => 'jobs:\n  a: &anchor\n    runs-on: x\n' });
  assert.match(result.undecided[0] ?? '', /anchors\.yml cannot be read/);
});

test('DISTR-06.1: literal guard and publish pack payloads match after manifest-key normalization (S2)', () => {
  const workflow = [
    'jobs:',
    '  guard:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - name: Guard',
    '        run: ./fhevm-npm-cli distribution can-publish foundry/forge-fhevm-std/pkg --to npm --ref "$GITHUB_REF"',
    '  pack:',
    '    needs: [guard]',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - name: Pack',
    '        run: ./fhevm-npm-cli publish pack ./foundry/forge-fhevm-std/pkg',
    '  publish:',
    '    needs: [guard, pack]',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - name: Publish',
    '        run: npm publish ./tarball.tgz',
    '',
  ].join('\n');
  assert.deepEqual(lines(inspectCopy({ 'norm.yml': () => workflow })), []);
});

// DISTR-09.3: every job that writes to npmjs.com is needed by a job with no credential that compares npm's copy with
// the tarball its build packed.

function verificationOfCopy(edits: Readonly<Record<string, (text: string) => string>> = {}): readonly string[] {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-verify-'));
  try {
    cpSync(join(WORKSPACE_ROOT, WORKFLOWS_DIR), join(workspace, WORKFLOWS_DIR), { recursive: true });
    for (const [file, edit] of Object.entries(edits)) {
      const path = join(workspace, WORKFLOWS_DIR, file);
      writeFileSync(path, edit(readFileSync(path, 'utf8')));
    }
    return inspectPublishVerification(workspace).violations.map((violation) => violation.message);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

const VERIFY_RUN = './fhevm-npm-cli check distribution npm "${PAYLOAD}" --release "${VERSION}" --render "${TARBALL}"';

test('DISTR-09.3 holds on the real workflows: the publish job is verified by the verify job', () => {
  assert.deepEqual(verificationOfCopy(), []);
});

test('DISTR-09.3: the layout of 9158936b, with no verify job, is a finding', () => {
  const before = execFileSync('git', ['show', `9158936b:${WORKFLOWS_DIR}/${PACKAGE}`], {
    cwd: WORKSPACE_ROOT,
    encoding: 'utf8',
  });
  assert.deepEqual(verificationOfCopy({ [PACKAGE]: () => before }), [
    'DISTR-09.3: job publish writes to npmjs.com (step "Publish to npm"), and no job that needs it runs check distribution npm --release --render on what it published',
  ]);
});

test('DISTR-09.3: a verify job that holds a credential, or checks another payload, is a finding', () => {
  const credential = verificationOfCopy({
    [PACKAGE]: (text) =>
      replaceOnce(
        text,
        '          TARBALL: ${{ runner.temp }}/tarball/${{ needs.build.outputs.tarball }}\n        run: ./fhevm-npm-cli check distribution npm',
        '          TARBALL: ${{ runner.temp }}/tarball/${{ needs.build.outputs.tarball }}\n          TOKEN: ${{ secrets.NPM_TOKEN }}\n        run: ./fhevm-npm-cli check distribution npm',
      ),
  });
  assert.match(
    credential[0] ?? '',
    /DISTR-09\.3: .*its verification \(job verify\) holds a credential \(reads secrets\.\)/,
  );
  const other = verificationOfCopy({
    [PACKAGE]: (text) =>
      replaceOnce(text, VERIFY_RUN, VERIFY_RUN.replace('"${PAYLOAD}"', './foundry/forge-fhevm-std/pkg')),
  });
  assert.match(other[0] ?? '', /DISTR-09\.3: .*checks another payload than publish pack/);
});
