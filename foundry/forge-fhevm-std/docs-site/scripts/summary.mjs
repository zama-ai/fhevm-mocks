// Reads the SUMMARY.md of a docs folder: the sections and the order of its pages, for every generator.

import { existsSync, readFileSync } from 'node:fs';

/** A link of SUMMARY.md to the reference folder of the product: each output renders the API reference there. */
export const REFERENCE_LINK = '../reference/';

const fail = (message) => {
  console.error(`❌ ${message}`);
  process.exit(1);
};

/**
 * The sections of SUMMARY.md: a `## <section>` heading, then a list of links, where a list item with no link
 * opens a group, and the items indented under it belong to it.
 *
 * An item may end with `: <description>`, as `- [Run in CI](guides/run-in-ci.md): run fork tests in their own job.`
 * or `- Testing: encrypt inputs and decrypt results.`: the index page that lists the item shows this description.
 * A line indented under an item, deeper than its `- `, continues its description: the line break stays.
 */
export function readSummary(file) {
  if (!existsSync(file)) fail(`${file} does not exist: there are no pages to render.`);
  const sections = [];
  let last;
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, index) => {
      const where = `SUMMARY.md:${index + 1}`;
      const heading = /^## (.+)$/.exec(line);
      if (heading) {
        sections.push({ text: heading[1].trim(), items: [] });
        last = undefined;
        return;
      }
      const continued = /^( +)(?!- )(\S.*)$/.exec(line);
      if (continued && last && continued[1].length > last.indent) {
        if (last.entry.description === undefined) fail(`${where}: a line continues an item that has no description.`);
        last.entry.description += `\n${continued[2].trimEnd()}`;
        return;
      }
      const item = /^( *)- (?:\[([^\]]+)\]\(([^)]+)\)(?::\s+(.+))?|(.+?)(?::\s+(.+))?)$/.exec(line);
      if (!item) {
        if (line.trim() === '') last = undefined;
        return;
      }
      const section = sections.at(-1);
      if (!section) fail(`${where}: a list item comes before the first section heading.`);
      const [, indent, text, path, pageDescription, group, groupDescription] = item;
      const description = (group === undefined ? pageDescription : groupDescription)?.trimEnd();
      const entry = group === undefined ? { text, path } : { text: group.trim(), items: [] };
      if (description !== undefined) entry.description = description;
      last = { entry, indent: indent.length };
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

/** The pages of a list of items, groups opened, in order. */
export const pagesOf = (items) => items.flatMap((item) => (item.items ? pagesOf(item.items) : [item]));
