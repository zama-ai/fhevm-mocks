import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../check-copies.mjs', import.meta.url));
const hash = (text) => createHash('sha256').update(text).digest('hex');

let root;
const write = (path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const run = (...args) => {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [join(root, 'guardrails/copy-check/check-copies.mjs'), ...args],
    {
      encoding: 'utf8',
    },
  );
  return { status, text: stdout + stderr };
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'copies-'));
  write('docs/page.md', 'page');
  write('tool/index.mjs', 'index');
  write('tool/test/a.mjs', 'a');
  mkdirSync(join(root, 'guardrails/copy-check'), { recursive: true });
  copyFileSync(SCRIPT, join(root, 'guardrails/copy-check/check-copies.mjs'));
  write(
    'guardrails/copy-check/copies.json',
    JSON.stringify({
      copies: { 'docs/page.md': hash('page'), tool: { 'index.mjs': hash('index'), 'test/a.mjs': hash('a') } },
    }),
  );
});
afterEach(() => rmSync(root, { recursive: true }));

describe('check-copies', () => {
  it('accepts copies that nobody changed, and ignores what an installer writes', () => {
    write('tool/node_modules/x/index.js', 'x');
    write('docs/other.md', 'not a copy');
    assert.deepEqual(run(), { status: 0, text: '✅ 3 copied files: nobody changed them\n' });
  });
  it('reports each file that was edited, deleted or added', () => {
    write('docs/page.md', 'changed');
    rmSync(join(root, 'tool/test/a.mjs'));
    write('tool/new.mjs', 'new');
    const { status, text } = run();
    assert.equal(status, 1);
    for (const line of ['edited:  docs/page.md', 'deleted: tool/test/a.mjs', 'added:   tool/new.mjs'])
      assert.ok(text.includes(line), line);
  });
  it('reports a whole folder that is gone', () => {
    rmSync(join(root, 'tool'), { recursive: true });
    assert.match(run().text, /deleted: tool\/index\.mjs/);
  });
  it('checks the root that it is given, even through a link', () => {
    const link = `${root}-link`;
    symlinkSync(root, link);
    try {
      writeFileSync(
        join(root, 'guardrails/copy-check/copies.json'),
        JSON.stringify({
          copies: {
            'docs/page.md': hash('page'),
            'guardrails/copy-check': { 'check-copies.mjs': hash(readFileSync(SCRIPT)) },
          },
        }),
      );
      assert.equal(run(link).status, 0);
      assert.equal(run(join(root, 'docs')).status, 1);
    } finally {
      rmSync(link);
    }
  });
  it('stops when the list is missing, broken or empty', () => {
    for (const text of ['{', '{}', '{"copies":{}}', 'null']) {
      write('guardrails/copy-check/copies.json', text);
      assert.equal(run().status, 2, text);
    }
    rmSync(join(root, 'guardrails/copy-check/copies.json'));
    assert.equal(run().status, 2);
  });
});
