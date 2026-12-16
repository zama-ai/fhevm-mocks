// Renders the hand-written pages of ../docs/ as Vocs pages, in the order and the sections of ../docs/SUMMARY.md.
//
// The pages are site-agnostic Markdown: relative links to other pages, hidden HTML comments, and no Vocs syntax.
// This script is the only place that turns them into Vocs pages: it drops the comments, turns each relative link
// into a site URL, and escapes what MDX would read as JSX. It reads only SUMMARY.md and the pages it lists, never
// ../docs/skills/. The API reference is not here: generate-reference.mjs renders it under /reference/api.
// Everything it writes is build output, ignored by git.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { convertAlerts, linkName, mdx, vocsAlert } from './markdown.mjs';
import { writeTree } from './output.mjs';
import { apiLayout, kebab, readReference } from './reference-render.mjs';
import { siteUrls, TEST_FHEVM_URL } from './site-urls.mjs';
import { pagesOf, readSummary, REFERENCE_LINK } from './summary.mjs';

const siteRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const docsRoot = resolve(siteRoot, '../docs');
const pagesRoot = join(siteRoot, 'src/pages');
const sidebarFile = join(siteRoot, 'src/sidebar.pages.generated.ts');

const API_URL = '/reference/api';

const fail = (message) => {
  console.error(`❌ ${message}`);
  process.exit(1);
};

/** The URL of a page of ../docs/, from its path: `tutorial/index.md` → `/tutorial`, `index.md` → `/`. */
const urlOfPage = (path) => `/${path.replace(/\.md$/, '').replace(/(^|\/)index$/, '')}`;

////////////////////////////////////////////////////////////////////////////////
// SUMMARY.md -> sections and sidebar
////////////////////////////////////////////////////////////////////////////////

function sidebarOf(sections) {
  const itemOf = (item) => {
    if (item.items) return { text: item.text, items: item.items.map(itemOf) };
    return { text: item.text, link: item.path === REFERENCE_LINK ? API_URL : urlOfPage(item.path) };
  };
  // A section of one page is one link, as Overview or Installation: a heading over a single item adds nothing.
  return sections.map((section) =>
    section.items.length === 1 && !section.items[0].items
      ? itemOf(section.items[0])
      : { text: section.text, items: section.items.map(itemOf) },
  );
}

////////////////////////////////////////////////////////////////////////////////
// One page of ../docs/ -> one Vocs page
////////////////////////////////////////////////////////////////////////////////

const reference = readReference();
const { urlOf, groupPageUrl } = siteUrls(reference, apiLayout(reference));

/**
 * A link of a page into the reference: `../reference/<group>/` is the page of the group, or its section of the
 * overview; `../reference/<group>/<name>` is the page of a function or a type, as `../reference/decrypt/decrypt`.
 */
function referenceUrl(resolved) {
  const item = /^\.\.\/reference\/(\w+)\/(\w+)$/.exec(resolved);
  if (item) {
    if (!reference.byId.has(`${item[1]}.${item[2]}`)) fail(`a page links ${item[1]}.${item[2]}, which the reference does not have.`);
    return urlOf(`${item[1]}.${item[2]}`);
  }
  const group = /^\.\.\/reference\/(\w+)\/?$/.exec(resolved)?.[1];
  if (group === undefined) return undefined;
  if (!reference.groups.has(group) && !reference.typeByGroup.has(group)) fail(`a page links the group '${group}', which the reference does not have.`);
  // `TestFhevm` has a page of its own: the contract, and what a test gets from it.
  return group === 'testFhevm' ? TEST_FHEVM_URL : groupPageUrl(group);
}

/** A relative link of a page into a site URL; any other link, as a web link or an anchor, stays as it is. */
function siteLink(from, target) {
  if (/^[a-z]+:|^\/|^#/i.test(target)) return target;
  const [path, anchor] = target.split('#');
  const resolved = posix.normalize(posix.join(posix.dirname(from), path));
  const folder = path.endsWith('/') && !resolved.startsWith('../') ? `${resolved.replace(/\/$/, '')}/index.md` : undefined;
  if (folder !== undefined && !indexes.has(folder)) fail(`${from} links ${path}, which is not the folder of a section or a group with an index page.`);
  const url =
    resolved === '../reference' || resolved === '../reference/'
      ? API_URL
      : (referenceUrl(resolved) ?? urlOfPage(folder ?? resolved));
  return anchor === undefined ? url : `${url}#${anchor}`;
}

function render(path) {
  const file = join(docsRoot, path);
  if (!existsSync(file)) fail(`SUMMARY.md lists ${path}, which does not exist.`);
  const markdown = readFileSync(file, 'utf8')
    .replace(/<!--[\s\S]*?-->\n?/g, '')
    .replace(/\]\(([^)\s]+)\)/g, (_, target) => `](${siteLink(path, target)})`);
  // `TestFhevm` links to its reference page, once per section.
  return mdx(convertAlerts(linkName(markdown, 'TestFhevm', TEST_FHEVM_URL), vocsAlert)).replace(/\n{3,}/g, '\n\n');
}

////////////////////////////////////////////////////////////////////////////////

const sections = readSummary(join(docsRoot, 'SUMMARY.md'));

////////////////////////////////////////////////////////////////////////////////
// Index pages: the same as the GitBook export writes, at the same folders
////////////////////////////////////////////////////////////////////////////////

/** The `description` of the front matter of a page, or ''. */
function descriptionOf(page) {
  const match = /^---\n[\s\S]*?^description:\s*(.*)$[\s\S]*?\n---/m.exec(readFileSync(join(docsRoot, page), 'utf8'));
  if (!match) return '';
  const value = match[1].trim();
  return value.startsWith('"') ? JSON.parse(value) : value;
}

/**
 * The index pages, by their path under src/pages, as `guides/testing/index.md`: one for each group, and one for each
 * section but the first, a section of one page, and a section that opens on its own `index.md` page. The folder is
 * the section, then the group, in kebab case, as in generate-gitbook.mjs. Each lists its items with the description
 * that SUMMARY.md gives them, else the `description` of the front matter of the page.
 */
function indexesOf(sections) {
  const out = new Map();
  const folderOf = (text) => kebab(text.replace(/\s+/g, '-'));
  const linkOf = (item, folder) =>
    item.path === REFERENCE_LINK
      ? { url: API_URL, description: 'Every function of the API, by group.' }
      : item.items
        ? { url: `/${folder}/${folderOf(item.text)}`, description: item.description ?? '' }
        : { url: urlOfPage(item.path), description: item.description ?? descriptionOf(item.path) };
  const add = (path, title, items, folder) => {
    const lines = [`# ${title}`, ''];
    for (const item of items) {
      const { url, description } = linkOf(item, folder);
      lines.push(`- [${item.text}](${url})${description ? `: ${description.split('\n').join('\n  ')}` : ''}`);
    }
    out.set(path, mdx(`${lines.join('\n')}\n`));
  };
  sections.forEach((section, index) => {
    const folder = folderOf(section.text);
    for (const item of section.items) if (item.items) add(`${folder}/${folderOf(item.text)}/index.md`, item.text, item.items, folder);
    if (index === 0) return;
    if (section.items.length === 1 && !section.items[0].items && section.items[0].path !== REFERENCE_LINK) return;
    if (section.items[0].path?.endsWith('/index.md')) return;
    add(`${folder}/index.md`, section.text, section.items, folder);
  });
  return out;
}
const indexes = indexesOf(sections);
const pages = sections.flatMap((section) => pagesOf(section.items)).filter((page) => page.path !== REFERENCE_LINK);
for (const page of pages) {
  if (!page.path.endsWith('.md') || page.path.startsWith('../') || page.path.startsWith('skills/')) {
    fail(`SUMMARY.md lists ${page.path}: a page is a .md file of ../docs/, outside skills/.`);
  }
}
for (const page of indexes.keys()) {
  if (pages.some((p) => p.path === page)) fail(`the index page of ${page.replace(/\/index\.md$/, '/')} would overwrite the page ${page}.`);
}

// Everything under src/pages is build output. The API pages belong to generate-reference.mjs: leave them.
writeTree(
  pagesRoot,
  new Map([...indexes, ...pages.map((page) => [page.path, render(page.path)])]),
  (path) => path === 'reference/api/' || path.startsWith('reference/api/'),
);

writeFileSync(
  sidebarFile,
  `// Generated by scripts/generate-pages.mjs from ../docs/SUMMARY.md. Do not edit.\nexport const sidebar = ${JSON.stringify(sidebarOf(sections), undefined, 2)} as const\n`,
);

console.log(`✅ ${pages.length} page(s) in ${sections.length} section(s), from ${join(docsRoot, 'SUMMARY.md')}.`);
