// Renders the hand-written pages of ../docs/ as Vocs pages, in the order and the sections of ../docs/SUMMARY.md.
//
// The pages are site-agnostic Markdown: relative links to other pages, hidden HTML comments, and no Vocs syntax.
// This script is the only place that turns them into Vocs pages: it drops the comments, turns each relative link
// into a site URL, and escapes what MDX would read as JSX. It reads only SUMMARY.md and the pages it lists, never
// ../docs/skills/. The API reference is not here: generate-reference.mjs renders it under /reference/api.
// Everything it writes is build output, ignored by git.

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { mdx } from './markdown.mjs';

const siteRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const docsRoot = resolve(siteRoot, '../docs');
const pagesRoot = join(siteRoot, 'src/pages');
const apiPagesRoot = join(pagesRoot, 'reference/api');
const sidebarFile = join(siteRoot, 'src/sidebar.pages.generated.ts');

/** A link of SUMMARY.md to the reference folder of the product, which the site renders under /reference/api. */
const REFERENCE_LINK = '../reference/';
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

/**
 * The sections of SUMMARY.md: a `## <section>` heading, then a list of links, where a list item with no link
 * opens a group, and the items indented under it belong to it.
 */
function readSummary() {
  const file = join(docsRoot, 'SUMMARY.md');
  if (!existsSync(file)) fail(`${file} does not exist: there are no pages to render.`);
  const sections = [];
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, index) => {
      const where = `SUMMARY.md:${index + 1}`;
      const heading = /^## (.+)$/.exec(line);
      if (heading) {
        sections.push({ text: heading[1].trim(), items: [] });
        return;
      }
      const item = /^( *)- (?:\[([^\]]+)\]\(([^)]+)\)|(.+))$/.exec(line);
      if (!item) return;
      const section = sections.at(-1);
      if (!section) fail(`${where}: a list item comes before the first section heading.`);
      const [, indent, text, path, group] = item;
      const entry = group === undefined ? { text, path } : { text: group.trim(), items: [] };
      if (indent.length === 0) {
        section.items.push(entry);
        return;
      }
      const parent = section.items.at(-1);
      if (parent?.items === undefined) fail(`${where}: an indented item is not under a group.`);
      if (entry.items) fail(`${where}: a group inside a group.`);
      parent.items.push(entry);
    });
  return sections;
}

const pagesOf = (items) => items.flatMap((item) => (item.items ? pagesOf(item.items) : [item]));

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

/** A relative link of a page into a site URL; any other link, as a web link or an anchor, stays as it is. */
function siteLink(from, target) {
  if (/^[a-z]+:|^\/|^#/i.test(target)) return target;
  const [path, anchor] = target.split('#');
  const resolved = posix.normalize(posix.join(posix.dirname(from), path));
  const url = resolved === '../reference' || resolved === '../reference/' ? API_URL : urlOfPage(resolved);
  return anchor === undefined ? url : `${url}#${anchor}`;
}

function render(path) {
  const file = join(docsRoot, path);
  if (!existsSync(file)) fail(`SUMMARY.md lists ${path}, which does not exist.`);
  const markdown = readFileSync(file, 'utf8')
    .replace(/<!--[\s\S]*?-->\n?/g, '')
    .replace(/\]\(([^)\s]+)\)/g, (_, target) => `](${siteLink(path, target)})`);
  return mdx(markdown).replace(/\n{3,}/g, '\n\n');
}

////////////////////////////////////////////////////////////////////////////////

const sections = readSummary();
const pages = sections.flatMap((section) => pagesOf(section.items)).filter((page) => page.path !== REFERENCE_LINK);
for (const page of pages) {
  if (!page.path.endsWith('.md') || page.path.startsWith('../') || page.path.startsWith('skills/')) {
    fail(`SUMMARY.md lists ${page.path}: a page is a .md file of ../docs/, outside skills/.`);
  }
}

// Everything under src/pages is build output. The API pages belong to generate-reference.mjs: leave them.
mkdirSync(pagesRoot, { recursive: true });
for (const entry of readdirSync(pagesRoot)) {
  if (entry === 'reference') continue;
  rmSync(join(pagesRoot, entry), { recursive: true, force: true });
}
if (existsSync(join(pagesRoot, 'reference'))) {
  for (const entry of readdirSync(join(pagesRoot, 'reference'))) {
    if (join(pagesRoot, 'reference', entry) !== apiPagesRoot) rmSync(join(pagesRoot, 'reference', entry), { recursive: true, force: true });
  }
}

for (const page of pages) {
  const out = join(pagesRoot, page.path);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, render(page.path));
}

writeFileSync(
  sidebarFile,
  `// Generated by scripts/generate-pages.mjs from ../docs/SUMMARY.md. Do not edit.\nexport const sidebar = ${JSON.stringify(sidebarOf(sections), undefined, 2)} as const\n`,
);

console.log(`✅ ${pages.length} page(s) in ${sections.length} section(s), from ${join(docsRoot, 'SUMMARY.md')}.`);
