// The output of scripts/generate-reference.mjs: run it once, then read what it wrote.
//
// Run with `npm test` in docs-site/. node:test only, so the site needs no test dependency.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const siteRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const referenceRoot = resolve(siteRoot, '../reference');
const pagesRoot = join(siteRoot, 'src/pages/reference/api');
const sidebarFile = join(siteRoot, 'src/sidebar.generated.ts');
/** The page of the contract `TestFhevm`, and what a test gets from it. */
const TEST_FHEVM_PAGE = 'test-fhevm/index.mdx';

/** Every file under `folder`, by its path relative to `folder`, written with `/`. */
function filesUnder(folder) {
  const out = [];
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) walk(path);
      else out.push(relative(folder, path).split(sep).join('/'));
    }
  };
  walk(folder);
  return out.sort();
}

/** The ids of the reference files of a group, in the order of the generator: by id, numbers as numbers. */
function idsOfGroup(group) {
  return readdirSync(join(referenceRoot, group))
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(readFileSync(join(referenceRoot, group, name), 'utf8')).id)
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

/** The anchor that Vocs gives a heading (github-slugger): lower case, no punctuation, spaces as `-`. */
const slugOf = (heading) =>
  heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');

/** The anchors of the headings of a page, outside its code blocks. */
function anchorsOf(text) {
  const anchors = new Set();
  let inCode = false;
  for (const line of text.split('\n')) {
    if (line.startsWith('```')) inCode = !inCode;
    const heading = !inCode && /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) anchors.add(slugOf(heading[1]));
  }
  return anchors;
}

/** The page file of a site URL `/reference/api/<path>`, or undefined when the site has none. */
function pageOf(url) {
  const path = url.replace(/^\/reference\/api\/?/, '');
  const candidates = path === '' ? ['index.mdx'] : [`${path}.mdx`, `${path}/index.mdx`];
  return candidates.map((candidate) => join(pagesRoot, candidate)).find(existsSync);
}

const CLEARTEXT_PAGE = 'cleartext-errors.mdx';

describe('generate-reference', () => {
  let stdout = '';
  before(() => {
    stdout = execFileSync(process.execPath, [join(siteRoot, 'scripts/generate-reference.mjs')], { encoding: 'utf8' });
  });

  test('the closing message counts the pages that the script wrote', () => {
    const memberPages = filesUnder(pagesRoot).filter((path) => path.includes('/') && !path.startsWith('types/') && path !== TEST_FHEVM_PAGE);
    const typePages = filesUnder(pagesRoot).filter((path) => path.startsWith('types/'));
    const groupPages = filesUnder(pagesRoot).filter((path) => !path.includes('/') && path !== 'index.mdx');
    assert.deepEqual(groupPages, [CLEARTEXT_PAGE]);
    assert.match(
      stdout,
      new RegExp(
        `${memberPages.length} function, error and constant page\\(s\\), ${typePages.length} type page\\(s\\), ` +
          `${groupPages.length} group page\\(s\\) of ${idsOfGroup('cleartextErrors').length} section\\(s\\) the page of TestFhevm and the page of each constant of TestFhevm with its functions`,
      ),
    );
  });

  test('the overview says which groups are one page, and no longer that every group is an abstract contract', () => {
    const overview = readFileSync(join(pagesRoot, 'index.mdx'), 'utf8');
    assert.doesNotMatch(overview, /Each group is one abstract contract/);
    assert.doesNotMatch(overview, /each function has\s+one page/);
    assert.match(overview, /contract, library or interface/);
    assert.match(overview, /\[Cleartext stack errors\]\(\/reference\/api\/cleartext-errors\)/);
  });

  test('the cleartext errors are one page, with no page of their own', () => {
    assert.ok(existsSync(join(pagesRoot, CLEARTEXT_PAGE)), `${CLEARTEXT_PAGE} is missing`);
    assert.ok(!existsSync(join(pagesRoot, 'cleartext-errors')), 'the folder cleartext-errors/ still exists');
  });

  test('the cleartext page has one section per error, in the order of the reference', () => {
    const text = readFileSync(join(pagesRoot, CLEARTEXT_PAGE), 'utf8');
    const sections = [...text.matchAll(/^## `([^`]+)`$/gm)].map((match) => match[1]);
    const expected = idsOfGroup('cleartextErrors').map((id) => id.split('.')[1]);
    assert.equal(expected.length, 18);
    assert.deepEqual(sections, expected);
  });

  test('no example of the reference calls a private helper: a reader sees every line it runs', () => {
    const calls = [];
    for (const path of filesUnder(pagesRoot)) {
      const text = readFileSync(join(pagesRoot, path), 'utf8');
      for (const [, code] of text.matchAll(/```solidity[^\n]*\n([\s\S]*?)```/g)) {
        for (const [, name] of code.matchAll(/(?<![\w.])(_[A-Za-z]\w*)\(/g)) calls.push(`${path}: ${name}`);
      }
    }
    assert.deepEqual([...new Set(calls)].sort(), []);
  });

  test('the cleartext page says once what every example assumes', () => {
    const text = readFileSync(join(pagesRoot, CLEARTEXT_PAGE), 'utf8');
    const intro = text.slice(0, text.indexOf('\n## `'));
    for (const name of ['vault', 'aliceKey', 'bobKey', 'decryptExternally', 'decryptPublicExternally']) {
      assert.match(intro, new RegExp(`\\b${name}\\b`), `the intro does not explain ${name}`);
    }
  });

  test('the cleartext page has one title and one front matter', () => {
    const text = readFileSync(join(pagesRoot, CLEARTEXT_PAGE), 'utf8');
    assert.equal([...text.matchAll(/^# /gm)].length, 1, 'one level-1 title');
    assert.equal([...text.matchAll(/^---$/gm)].length, 2, 'one front matter, at the top');
    assert.ok(text.startsWith('---\n'));
  });

  test('the TestFhevm page links every function and constant of the contracts that TestFhevm inherits', () => {
    const page = readFileSync(join(pagesRoot, TEST_FHEVM_PAGE), 'utf8');
    const inherited = ['TestFhevm', 'StdFhevmEncrypt', 'StdFhevmDecrypt', 'StdFhevmDecryptPublic', 'StdFhevmCheatsSafe', 'StdFhevmChains', 'StdFhevmBase'];
    const missing = [];
    for (const group of readdirSync(referenceRoot, { withFileTypes: true }).filter((entry) => entry.isDirectory())) {
      for (const name of readdirSync(join(referenceRoot, group.name)).filter((file) => file.endsWith('.json'))) {
        const { api } = JSON.parse(readFileSync(join(referenceRoot, group.name, name), 'utf8'));
        const kind = api.kind ?? 'function';
        if (!inherited.includes(api.contract) || (kind !== 'function' && kind !== 'constant')) continue;
        if (!page.includes(`[\`${api.name}\`](`)) missing.push(`${group.name}.${api.name}`);
      }
    }
    assert.deepEqual(missing, []);
  });

  test('every reference link of the output reaches a page, and a heading when it has an anchor', () => {
    const sources = [
      ...filesUnder(pagesRoot).map((path) => [path, readFileSync(join(pagesRoot, path), 'utf8')]),
      ['sidebar', readFileSync(sidebarFile, 'utf8')],
    ];
    const broken = [];
    for (const [source, text] of sources) {
      for (const [, url, anchor] of text.matchAll(/(\/reference\/api(?:\/[a-z0-9_-]+)*)(?:#([a-z0-9_-]+))?/g)) {
        const page = pageOf(url);
        if (page === undefined) broken.push(`${source}: ${url} has no page`);
        else if (anchor !== undefined && !anchorsOf(readFileSync(page, 'utf8')).has(anchor)) {
          broken.push(`${source}: ${url}#${anchor} has no heading`);
        }
      }
    }
    assert.deepEqual(broken, []);
  });

  test('a link to a cleartext error points to its section of the one page', () => {
    const overview = readFileSync(join(pagesRoot, 'index.mdx'), 'utf8');
    assert.match(overview, /\]\(\/reference\/api\/cleartext-errors#cleartexterroremptycthandles\)/);
    assert.doesNotMatch(overview, /\/reference\/api\/cleartext-errors\//);
  });

  test('the sidebar lists the cleartext errors as one link, under Errors', () => {
    const sidebar = readFileSync(sidebarFile, 'utf8');
    const json = JSON.parse(sidebar.slice(sidebar.indexOf('=') + 1).replace(/\s+as const\s*$/, ''));
    const errors = json['/reference/api'][0].items.find((item) => item.text === 'Errors');
    const entry = errors.items.find((item) => item.text === 'Cleartext stack errors');
    assert.deepEqual(entry, { text: 'Cleartext stack errors', link: '/reference/api/cleartext-errors' });
  });

  test('a deprecated element opens on a banner that links to its replacement, before its signature', () => {
    const text = readFileSync(join(pagesRoot, 'cheats-safe/get-coprocessor-config.mdx'), 'utf8');
    const banner = text.indexOf(
      ':::warning\nDeprecated since 0.14.1: use [`getFhevmCoprocessorConfigOf`](/reference/api/cheats-safe/get-fhevm-coprocessor-config-of) instead.',
    );
    assert.ok(banner !== -1, 'the deprecation banner is missing');
    assert.ok(banner < text.indexOf('### Signature'), 'the banner comes after the signature');
    const replacement = readFileSync(join(pagesRoot, 'cheats-safe/get-fhevm-coprocessor-config-of.mdx'), 'utf8');
    assert.doesNotMatch(replacement, /Deprecated since/);
  });

  test('the other error groups keep one page per error', () => {
    const pages = readdirSync(join(pagesRoot, 'hcu-limit')).filter((name) => name.endsWith('.mdx'));
    assert.equal(pages.length, idsOfGroup('hcuLimit').length);
    assert.ok(!existsSync(join(pagesRoot, 'hcu-limit.mdx')));
  });
});
