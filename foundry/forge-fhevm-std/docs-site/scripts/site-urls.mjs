// The URLs of the API reference on the Vocs site, for every script that links it: generate-reference.mjs, which
// writes the pages, and generate-pages.mjs, whose pages link them.

import { groupOf, kebab, nameOf, singlePageGroups, titleOf } from './reference-render.mjs';

/** The page of `TestFhevm`: the contract, and what a test gets from it. */
export const TEST_FHEVM_URL = '/reference/api/test-fhevm';

/** The anchor that Vocs gives the `## \`Name\`` heading of a section: the name in lower case. */
export const anchorOf = (name) => name.toLowerCase();

/** The anchor that Vocs gives a heading (github-slugger): lower case, no punctuation, spaces as `-`. */
export const slugOf = (heading) =>
  heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');

/** The URLs of the reference `reference`, laid out as `layout` (`apiLayout`). */
export function siteUrls(reference, layout) {
  const groupUrl = (group) => `/reference/api/${kebab(group)}`;
  // The constant that gives a test the functions of a group, as `fhevm`, is on the page that lists them.
  const urlOf = (id) =>
    layout.hostOf.has(groupOf(id))
      ? groupUrl(layout.hostOf.get(groupOf(id)))
      : singlePageGroups.has(groupOf(id))
        ? `${groupUrl(groupOf(id))}#${anchorOf(nameOf(id))}`
        : `/reference/api/${kebab(groupOf(id))}/${kebab(nameOf(id))}`;
  // A group as a whole: its section of the overview, since only the groups of `singlePageGroups` have a page.
  // The functions attached to a type are listed on the page of the type.
  const groupPageUrl = (group) => {
    if (singlePageGroups.has(group) || layout.through.has(group)) return groupUrl(group);
    if (layout.hostOf.has(group)) return groupUrl(layout.hostOf.get(group));
    const type = reference.typeByGroup.get(group);
    return type ? urlOf(type.id) : `/reference/api#${slugOf(titleOf(group))}`;
  };
  return { groupUrl, urlOf, groupPageUrl };
}
