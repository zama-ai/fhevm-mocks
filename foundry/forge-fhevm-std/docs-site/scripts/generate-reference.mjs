// Renders the forge-fhevm-std reference as Vocs pages: one JSON file of ../reference/ -> one page, or one
// section of the page of its group for the groups of `singlePageGroups`.
//
// reference-render.mjs reads the reference and renders it; this script gives it what is Vocs: MDX escapes,
// Vocs callouts, site URLs, and the sidebar. Everything it writes is build output, ignored by git.

import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { linkName, mdx, siteUrlOfPage } from './markdown.mjs';
import { writeTree } from './output.mjs';
import { siteUrls, TEST_FHEVM_URL } from './site-urls.mjs';
import {
  apiLayout,
  createRenderer,
  errorTitleOf,
  groupOf,
  isError,
  kebab,
  nameOf,
  packageName,
  readReference,
  referenceRoot,
  singlePageGroups,
  titleOf,
} from './reference-render.mjs';

const siteRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pagesRoot = join(siteRoot, 'src/pages/reference/api');
const sidebarFile = join(siteRoot, 'src/sidebar.generated.ts');

const reference = readReference();
const { functions, types, groups, attachedOf } = reference;
const layout = apiLayout(reference);
const { groupUrl, urlOf, groupPageUrl } = siteUrls(reference, layout);

/** Vocs: MDX escapes, `:::kind` callouts, and a block of code titled with `[title]` after its language. */
const vocs = {
  escape: mdx,
  docsUrl: siteUrlOfPage,
  urlOf,
  groupUrl,
  groupPageUrl,
  callout: (kind, markdown) => [`:::${kind}`, markdown, ':::'],
  codeBlock: (language, title, code) => [`\`\`\`${language} [${title}]`, code, '```'],
};

const render = createRenderer(vocs, reference);

const intro = [
  `Each group is one contract, library or interface of \`${packageName}\`, named at the top of its section. A test`,
  'inherits the contracts through `TestFhevm`, and imports the libraries and the interfaces it uses. Each function,',
  'error and constant has one page, with all its overloads, except in the groups that are one page, with one section',
  `per member: ${[...singlePageGroups.keys()].map((group) => `[${titleOf(group)}](${groupUrl(group)})`).join(', ')}.`,
];
const output = new Map([['index.mdx', render.overviewPage(intro)]]);
const add = (id, text) => output.set(`${kebab(groupOf(id))}/${kebab(nameOf(id))}.mdx`, text);
for (const fn of functions) {
  if (!singlePageGroups.has(groupOf(fn.id)) && !layout.hostOf.has(groupOf(fn.id))) add(fn.id, render.memberPage(fn));
}
for (const [group, members] of groups) {
  if (singlePageGroups.has(group)) output.set(`${kebab(group)}.mdx`, render.groupPage(group, members));
}
for (const type of types) add(type.id, render.memberPage(type));
output.set('test-fhevm/index.mdx', render.testFhevmPage());
for (const group of layout.through.keys()) output.set(`${kebab(group)}/index.mdx`, render.throughPage(group));
// `TestFhevm` links to its page, once per section, on every page but its own.
for (const [path, text] of output) {
  if (path !== 'test-fhevm/index.mdx') output.set(path, linkName(text, 'TestFhevm', TEST_FHEVM_URL));
}
writeTree(pagesRoot, output);

// The reference pages get a sidebar of their own, laid out by how a test reaches each group: an Overview, then
// TestFhevm with the groups it gives a test, then each constant with the functions a test calls on it, as `fhevm`,
// then the other groups, the types, each with the functions attached to it, and the errors. Vocs opens the section
// of the current page. The sidebar of the other pages comes from ../docs/SUMMARY.md, through generate-pages.mjs.
const link = (entry) => ({ text: entry.api.name, link: urlOf(entry.id) });
/** The entry of a group: its elements but its errors, which are under Errors. */
const groupItem = (group, members) => {
  const items = members.filter((member) => !isError(member)).map(link);
  const constant = layout.through.get(group);
  if (constant) return { text: constant.api.name, link: groupUrl(group), collapsed: true, items };
  return { text: titleOf(group), collapsed: true, items };
};
const nested = new Set(layout.inheritedGroups);
const sidebar = {
  '/reference/api': [
    {
      text: 'API reference',
      items: [
        { text: 'Overview', link: '/reference/api' },
        // The groups without their errors; a group of errors only is listed under Errors, and the group of a
        // constant that a page of functions holds, as `fhevm`, is that page.
        ...[...groups]
          .filter(([group, members]) => !members.every(isError) && !nested.has(group) && !layout.hostOf.has(group))
          .sort(([a], [b]) => Number(b === 'testFhevm') - Number(a === 'testFhevm') || Number(layout.through.has(b)) - Number(layout.through.has(a)))
          .map(([group, members]) => {
            if (group !== 'testFhevm') return groupItem(group, members);
            const own = members.filter((member) => !isError(member)).map(link);
            const inherited = layout.inheritedGroups.map((name) => groupItem(name, groups.get(name)));
            return { text: titleOf(group), link: TEST_FHEVM_URL, collapsed: true, items: [...own, ...inherited] };
          }),
        ...(types.length === 0
          ? []
          : [
              {
                text: titleOf('types'),
                collapsed: true,
                items: types.map((type) => {
                  // The errors of the functions attached to a type are under Errors.
                  const attached = attachedOf(type).filter((fn) => !isError(fn));
                  return attached.length === 0 ? link(type) : { ...link(type), collapsed: true, items: attached.map(link) };
                }),
              },
            ]),
        // The errors, by category: a group of errors only under its title, the errors of another group under theirs.
        {
          text: 'Errors',
          collapsed: true,
          items: [...groups, ...types.map((type) => [groupOf(attachedOf(type)[0]?.id ?? 'types.none'), attachedOf(type)])]
            .filter(([, members]) => members.some(isError))
            .sort(([a], [b]) => reference.order.indexOf(a) - reference.order.indexOf(b))
            .map(([group, members]) =>
              singlePageGroups.has(group)
                ? { text: errorTitleOf(group, members), link: groupUrl(group) }
                : { text: errorTitleOf(group, members), collapsed: true, items: members.filter(isError).map(link) },
            ),
        },
      ],
    },
  ],
};
writeFileSync(
  sidebarFile,
  `// Generated by scripts/generate-reference.mjs. Do not edit.\nexport const sidebar = ${JSON.stringify(sidebar, undefined, 2)} as const\n`,
);

const sections = functions.filter((fn) => singlePageGroups.has(groupOf(fn.id))).length;
const groupPages = [...groups.keys()].filter((group) => singlePageGroups.has(group)).length;
console.log(
  `✅ ${functions.length - sections} function, error and constant page(s), ${types.length} type page(s), ` +
    `${groupPages} group page(s) of ${sections} section(s) the page of TestFhevm and the page of each constant of TestFhevm with its functions, from ${referenceRoot}.`,
);
