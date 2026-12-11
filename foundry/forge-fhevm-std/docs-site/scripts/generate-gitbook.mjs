// Exports the doc of the product as GitBook pages, into a GitBook space of a checkout of zama-ai/fhevm: the same
// pages as the Vocs site, from the same sources, in the order of the same SUMMARY.md.
//
//   node scripts/generate-gitbook.mjs --summary <space>/SUMMARY.md [--docs <folder>] [--root <folder>] [--section <name>]
//
// --summary  the SUMMARY.md of the GitBook space, as .../fhevm/docs/solidity-guides/SUMMARY.md. Required.
// --docs     the docs folder of the product, with its SUMMARY.md and export-map.json. Default: ../docs.
// --root     the folder of the space that holds the whole doc of the product. Default: `root` of the export map.
// --section  the `## <name>` section of the space's SUMMARY.md that lists the doc. Default: the root folder,
//            capitalized, as `Foundry`.
//
// What it writes:
// - every page of the docs folder, at the path that export-map.json gives it, with its hidden comments dropped,
//   its alerts as GitBook hints, and each link as a relative path of the space: to another page of the doc; to
//   the index page of a section or a group, linked by its folder, as `guides/testing/`; to the API reference
//   (`../reference/`), a group of it (`../reference/decrypt/`) or one of its functions or types
//   (`../reference/decrypt/decrypt`); or to a page of the space outside the doc (the `outside` table of the map);
// - the API reference (gitbook-reference.mjs), when the map has a `reference`: at the path of each group in the map, a page that lists its functions
//   and types and holds its errors and constants; in a folder of the same name, one page per function and per type;
// - an index page for each section or group of SUMMARY.md that has no page of its own, because each entry of a
//   GitBook table of contents is a page. It lists each item with the description that SUMMARY.md writes after it
//   (`- [Title](page.md): description`, `- Group: description`), line breaks kept, else the page's `description`;
// - the entries of the section `--section` of the space's SUMMARY.md, which it replaces; the other sections stay.
//
// The root folder ends up holding exactly these pages: any other file in it is deleted. Nothing outside the root
// folder and the section changes. It writes files only: review and commit them in the checkout.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { convertAlerts, gitbookAlert, linkName } from './markdown.mjs';
import { writeTree } from './output.mjs';
import { gitbookReference } from './gitbook-reference.mjs';
import { kebab, readReference } from './reference-render.mjs';
import { pagesOf, readSummary, REFERENCE_LINK } from './summary.mjs';

const siteRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const fail = (message) => {
  console.error(`❌ ${message}`);
  process.exit(1);
};

////////////////////////////////////////////////////////////////////////////////
// Arguments
////////////////////////////////////////////////////////////////////////////////

const { values: args } = parseArgs({
  options: {
    summary: { type: 'string' },
    docs: { type: 'string', default: resolve(siteRoot, '../docs') },
    root: { type: 'string' },
    section: { type: 'string' },
  },
});
if (!args.summary) fail('--summary <space>/SUMMARY.md is required: the SUMMARY.md of the GitBook space to write into.');
const spaceSummary = resolve(args.summary);
if (!existsSync(spaceSummary)) fail(`${spaceSummary} does not exist.`);
const space = dirname(spaceSummary);
const docsRoot = resolve(args.docs);
const mapFile = join(docsRoot, 'export-map.json');
if (!existsSync(mapFile)) fail(`${mapFile} does not exist: the docs folder has no export map.`);
const map = JSON.parse(readFileSync(mapFile, 'utf8'));
if (!space.endsWith(`/${map.target}`)) {
  fail(`${space} is not the space of the export map, which targets ${map.target}.`);
}
const root = args.root ?? map.root;
if (!root) fail('no root folder: pass --root, or give the export map a `root`.');
const section = args.section ?? `${root.charAt(0).toUpperCase()}${root.slice(1)}`;
/** The name of the space folder, as `solidity-guides`: the first folder of each key of the `outside` table. */
const spaceName = basename(space);

////////////////////////////////////////////////////////////////////////////////
// Paths of the space
////////////////////////////////////////////////////////////////////////////////

/** A link from the page `from` to the page `to`, both paths of the space, as a relative path. */
const relativeLink = (from, to) => posix.relative(posix.dirname(from), to) || posix.basename(to);

/** The target of a page of the docs folder, from the export map. */
function targetOfPage(page) {
  const target = map.pages[page];
  if (!target) fail(`export-map.json gives no target to ${page}.`);
  return target;
}

/** The pages of the space outside the doc, by their public URL: `https://docs.zama.org/...` → `handles.md`. */
const outsideByUrl = new Map(
  Object.entries(map.outside ?? {})
    .filter(([file]) => file.startsWith(`${spaceName}/`))
    .map(([file, url]) => [url.replace(/\/$/, ''), file.slice(spaceName.length + 1)]),
);

/** A web link to a page of the space outside the doc, as a relative path; any other web link stays. */
function outsideLink(from, target) {
  const [url, anchor] = target.split('#');
  const file = outsideByUrl.get(url.replace(/\/$/, ''));
  if (!file) return target;
  return anchor === undefined ? relativeLink(from, file) : `${relativeLink(from, file)}#${anchor}`;
}

/** Each link of a Markdown text written for the page `from`, through `rewrite(target)`, outside blocks of code. */
function rewriteLinks(markdown, rewrite) {
  return markdown
    .split(/(```[\s\S]*?```)/)
    .map((part, index) =>
      index % 2 === 1 ? part : part.replace(/\]\(([^)\s]+)\)/g, (_, target) => `](${rewrite(target)})`),
    )
    .join('');
}

/** A link of the page `from` of the docs folder, written as in the docs folder, as a link of the space. */
function pageLink(from, page, target) {
  if (/^https?:/i.test(target)) return outsideLink(from, target);
  if (/^[a-z]+:|^\/|^#/i.test(target)) return target;
  const [path, anchor] = target.split('#');
  const resolved = posix.normalize(posix.join(posix.dirname(page), path));
  const withAnchor = (to) => (anchor === undefined ? relativeLink(from, to) : `${relativeLink(from, to)}#${anchor}`);
  // `../reference/<group>/<name>` is the page of a function or a type, as `../reference/decrypt/decrypt`.
  const item = /^\.\.\/reference\/(\w+)\/(\w+)$/.exec(resolved);
  if (item) {
    const to = api.pageOf(`${item[1]}.${item[2]}`);
    if (to === undefined) fail(`${page} links ${item[1]}.${item[2]}, which has no page of its own in the reference.`);
    return withAnchor(to);
  }
  // A folder, as `guides/testing/`, is the index page that this script writes for its section or group.
  if (path.endsWith('/') && !resolved.startsWith('../')) {
    const to = `${root}/${resolved.replace(/\/$/, '')}/README.md`;
    if (!indexTargets.has(to)) fail(`${page} links ${path}, which is not the folder of a section or a group with an index page.`);
    return withAnchor(to);
  }
  // `../reference/<group>/` is the page of a group of the reference, at the path that the export map gives it.
  const group = /^\.\.\/reference\/(\w+)\/?$/.exec(resolved)?.[1];
  if (group !== undefined && !map.reference?.[group]) fail(`${page} links the group '${group}' of the reference, which the export map does not list.`);
  const toOverview = resolved === '../reference' || resolved === '../reference/';
  if (toOverview && !map.referenceOverview) fail(`${page} links the API reference, which the export map does not have.`);
  const to =
    toOverview
      ? map.referenceOverview
      : group !== undefined
        ? map.reference[group]
        : targetOfPage(resolved);
  return withAnchor(to);
}

////////////////////////////////////////////////////////////////////////////////
// Markdown for GitBook
////////////////////////////////////////////////////////////////////////////////

/** The front matter of a page, with only its `description`, which GitBook shows under the title. */
function frontMatter(markdown) {
  const match = /^---\n([\s\S]*?)\n---\n\n?/.exec(markdown);
  if (!match) return markdown;
  const description = /^description:.*$/m.exec(match[1])?.[0];
  return `${description ? `---\n${description}\n---\n\n` : ''}${markdown.slice(match[0].length)}`;
}

/** A page of the docs folder as a GitBook page at `target`. */
function renderPage(page, target) {
  const file = join(docsRoot, page);
  if (!existsSync(file)) fail(`SUMMARY.md lists ${page}, which does not exist.`);
  const markdown = frontMatter(readFileSync(file, 'utf8')).replace(/<!--[\s\S]*?-->\n?/g, '');
  // `TestFhevm` links to its reference page, once per section: after the links of the page are paths of the space.
  const rewritten = rewriteLinks(markdown, (link) => pageLink(target, page, link));
  const linked = map.reference ? linkName(rewritten, 'TestFhevm', relativeLink(target, map.reference.testFhevm)) : rewritten;
  return `${convertAlerts(linked, gitbookAlert)
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd()}\n`;
}

/** The description of a page of the docs folder, from its front matter, or nothing. */
function descriptionOf(page) {
  const match = /^---\n[\s\S]*?^description:\s*(.*)$[\s\S]*?\n---/m.exec(readFileSync(join(docsRoot, page), 'utf8'));
  if (!match) return '';
  const value = match[1].trim();
  return value.startsWith('"') ? JSON.parse(value) : value;
}

////////////////////////////////////////////////////////////////////////////////
// The API reference: gitbook-reference.mjs renders its pages, one per function and type, one per group.
////////////////////////////////////////////////////////////////////////////////

// A doc whose export map has no `reference`, as the Hardhat doc, gets no API reference.
const api = map.reference
  ? gitbookReference({ reference: readReference(), map, relativeLink, docsTarget: targetOfPage, outsideLink })
  : { files: new Map(), summary: [], groups: [], pageOf: () => undefined };
// `TestFhevm` links to its page, once per section, on every reference page but its own.
const files = new Map(
  [...api.files].map(([target, text]) => [
    target,
    target === map.reference.testFhevm ? text : linkName(text, 'TestFhevm', relativeLink(target, map.reference.testFhevm)),
  ]),
);

////////////////////////////////////////////////////////////////////////////////
// The pages, and the entries of the section of the space's SUMMARY.md
////////////////////////////////////////////////////////////////////////////////

const sections = readSummary(join(docsRoot, 'SUMMARY.md'));
const pages = sections.flatMap((s) => pagesOf(s.items)).filter((page) => page.path !== REFERENCE_LINK);
for (const page of pages) {
  if (!page.path.endsWith('.md') || page.path.startsWith('../') || page.path.startsWith('skills/')) {
    fail(`SUMMARY.md lists ${page.path}: a page is a .md file of the docs folder, outside skills/.`);
  }
}
const pageTargets = new Set(pages.map((page) => targetOfPage(page.path)));

/**
 * An index page: its title, then a link to each of its entries, with the description of each: the one that SUMMARY.md
 * gives the item, else the `description` of the front matter of the page.
 */
function indexPage(title, path, entries) {
  const lines = [`# ${title}`, ''];
  for (const entry of entries) {
    // A description written on several lines in SUMMARY.md keeps its line breaks, under the text of the item.
    const description = entry.description ? `: ${entry.description.split('\n').join('\n  ')}` : '';
    lines.push(`- [${entry.text}](${relativeLink(path, entry.target)})${description}`);
  }
  return `${lines.join('\n')}\n`;
}

/** An index page written by this script, for a section or a group with no page of its own. */
function addIndex(title, path, entries) {
  if (files.has(path) || pageTargets.has(path)) fail(`the index page of '${title}' would overwrite ${path}.`);
  files.set(path, indexPage(title, path, entries));
}

/** The entries of SUMMARY.md, as `{ text, target, description, children }`. */
function entryOf(item, folder) {
  if (item.path === REFERENCE_LINK) {
    const children = api.summary;
    return { text: item.text, target: map.referenceOverview, description: 'Every function of the API, by group.', children };
  }
  if (item.items) {
    const path = `${folder}/${kebab(item.text.replace(/\s+/g, '-'))}/README.md`;
    const children = item.items.map((child) => entryOf(child, folder));
    addIndex(item.text, path, children);
    return { text: item.text, target: path, description: item.description ?? '', children };
  }
  const description = item.description ?? descriptionOf(item.path);
  return { text: item.text, target: targetOfPage(item.path), description, children: [] };
}

const entries = sections.flatMap((s, index) => {
  const folder = `${root}/${kebab(s.text.replace(/\s+/g, '-'))}`;
  // The first section opens the doc, as Overview and Installation: its pages are entries of their own.
  if (index === 0) return s.items.map((item) => entryOf(item, folder));
  // A section of one page is that page, as Troubleshooting.
  if (s.items.length === 1 && !s.items[0].items && s.items[0].path !== REFERENCE_LINK) return [entryOf(s.items[0], folder)];
  // A section that opens on its own index page, as Tutorial, is that page, with the others under it.
  const [first, ...rest] = s.items;
  if (first.path?.endsWith('/index.md')) {
    return [{ ...entryOf(first, folder), text: s.text, children: rest.map((item) => entryOf(item, folder)) }];
  }
  // Any other section gets an index page.
  const children = s.items.map((item) => entryOf(item, folder));
  const path = `${folder}/README.md`;
  addIndex(s.text, path, children);
  return [{ text: s.text, target: path, description: '', children }];
});

// The index pages exist before the pages, so that a page can link one by its folder.
const indexTargets = new Set([...files.keys()].filter((target) => !api.files.has(target)));
for (const page of pages) files.set(targetOfPage(page.path), renderPage(page.path, targetOfPage(page.path)));

const summaryLines = (list, depth = 0) =>
  list.flatMap((entry) => [`${'  '.repeat(depth)}- [${entry.text}](${entry.target})`, ...summaryLines(entry.children, depth + 1)]);

for (const target of files.keys()) {
  if (!target.startsWith(`${root}/`) || !target.endsWith('.md') || target.includes('..')) {
    fail(`${target} is not a .md file of the folder ${root}/ of the space.`);
  }
}

////////////////////////////////////////////////////////////////////////////////
// Writing
////////////////////////////////////////////////////////////////////////////////

const summary = readFileSync(spaceSummary, 'utf8').split('\n');
const start = summary.findIndex((line) => line.trim() === `## ${section}`);
if (start === -1) fail(`${spaceSummary} has no section '## ${section}'.`);
const next = summary.findIndex((line, index) => index > start && /^## /.test(line));
const end = next === -1 ? summary.length : next;
const tail = next === -1 ? [''] : ['', ...summary.slice(end)];
const updated = [...summary.slice(0, start + 1), '', ...summaryLines(entries), ...tail].join('\n');

writeTree(
  join(space, root),
  new Map([...files].map(([target, text]) => [target.slice(root.length + 1), text])),
);
writeFileSync(spaceSummary, updated.endsWith('\n') ? updated : `${updated}\n`);

const indexes = files.size - pages.length - api.files.size;
console.log(
  `✅ ${pages.length} page(s), ${api.files.size} reference page(s) of ${api.groups.length} group(s), and ${indexes} index page(s) ` +
    `into ${join(space, root)}; section '## ${section}' of ${spaceSummary} replaced.`,
);
