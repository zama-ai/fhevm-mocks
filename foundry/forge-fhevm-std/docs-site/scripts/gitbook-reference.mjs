// Renders the reference as GitBook pages, in the layout of the zama-ai/sdk reference: one page per function and per
// type, with all its overloads, and one page per group, which lists its functions and types and holds its errors and
// constants. Used by generate-gitbook.mjs; the Vocs site keeps its own layout (generate-reference.mjs).
//
// A page of a function or a type opens on its name, its summary as the description, then one H2 per part, so the
// outline of the page (the right panel of GitBook) lists them: Import or Source, Signature or Declaration, Description,
// Parameters, Returns, Fields, Flags, Examples (one H3 per example) and Related. Arguments are compact tables, and a
// list is never written as a range: each type and each name is written out.

import { resolveDocsLinks } from './markdown.mjs';
import {
  apiLayout,
  baseTypeOf,
  createRenderer,
  errorTitleOf,
  flagDefinitions,
  groupOf,
  hasMixedErrors,
  importPathOf,
  isError,
  isType,
  kebab,
  nameOf,
  packageName,
  packageRoot,
  regionOf,
  reviewed,
  singlePageGroups,
  titleOf,
} from './reference-render.mjs';

const fail = (message) => {
  console.error(`❌ ${message}`);
  process.exit(1);
};

const HINT_STYLES = { note: 'info', tip: 'success', warning: 'warning', danger: 'danger' };
const hint = (kind, markdown) => [`{% hint style="${HINT_STYLES[kind]}" %}`, markdown, '{% endhint %}'];
const ENCRYPTED = /^e(bool|uint\d+|address)$/;
const isFunction = (entry) => !isType(entry) && (entry.api.kind ?? 'function') === 'function';
/** GitBook gives the heading `### SenderNotAllowed` the anchor `sendernotallowed`. */
const anchorOf = (name) => name.toLowerCase();

/** Words a title keeps as they are written: names and acronyms. */
const KEPT_WORDS = new Map(['Sepolia', 'Ethereum', 'FHEVM', 'HCU', 'ACL', 'KMS', 'EIP'].map((word) => [word.toLowerCase(), word]));

/** The title of a test, from its name: `test_aliceDelegatesToBobForOneDay` → "Alice delegates to bob for one day". */
function titleOfTest(name) {
  const words = name
    .replace(/^test_?/, '')
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => KEPT_WORDS.get(word.toLowerCase()) ?? word.toLowerCase());
  const title = words.join(' ');
  return `${title.charAt(0).toUpperCase()}${title.slice(1)}`;
}

/** A title after "Example: ": its first letter in lower case, unless the first word is a name or an acronym. */
function lowerFirstWord(title) {
  const first = title.split(' ')[0];
  if (KEPT_WORDS.has(first.toLowerCase()) && KEPT_WORDS.get(first.toLowerCase()) === first) return title;
  return `${title.charAt(0).toLowerCase()}${title.slice(1)}`;
}

/** The front matter of a reference page: its description, and the layout with the outline (the right panel) shown. */
function frontMatter(description) {
  const layout = ['title', 'description', 'tableOfContents', 'outline', 'pagination'].flatMap((part) => [`  ${part}:`, '    visible: true']);
  return ['---', ...(description ? [`description: ${JSON.stringify(description)}`] : []), 'layout:', ...layout, '---', ''];
}

/**
 * The reference as GitBook pages. `relativeLink(from, to)` links two paths of the space, `docsTarget(page)` gives the
 * target of a page of the docs folder, and `outsideLink(from, url)` turns the URL of a page of the space outside the
 * doc into a relative path. Returns the pages, by their path in the space, and the entries of SUMMARY.md under API.
 */
export function gitbookReference({ reference, map, relativeLink, docsTarget, outsideLink }) {
  const { byId, types, functions, groups, attachedOf, order } = reference;
  const { inherited } = reference;

  const layout = apiLayout(reference);
  // The members of each group: its functions, errors and constants, the functions attached to a type, or the types.
  // The group of a constant that the page of a group holds, as `fhevm`, has no page of its own.
  const membersOf = new Map([...groups, ['types', types]].filter(([group]) => !layout.hostOf.has(group)));
  for (const type of types) {
    const attached = attachedOf(type);
    if (attached.length > 0) membersOf.set(groupOf(attached[0].id), attached);
  }
  for (const group of membersOf.keys()) {
    if (!map.reference?.[group]) fail(`export-map.json gives no page to the group '${group}' of the reference.`);
  }
  for (const group of Object.keys(map.reference ?? {})) {
    // The group of a constant that the page of a group holds, as `fhevm`, targets that page.
    const host = layout.hostOf.get(group);
    if (host && map.reference[group] !== map.reference[host]) {
      fail(`export-map.json must give the group '${group}' the page of '${host}', ${map.reference[host]}, which holds its constant.`);
    }
    if (!host && !membersOf.has(group)) fail(`export-map.json lists the group '${group}', which the reference does not have.`);
  }
  if (!map.referenceOverview) fail('export-map.json gives no page to the overview of the reference (`referenceOverview`).');
  const referenceGroups = [...membersOf.keys()].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const groupPage = (group) => map.reference[group];

  /** The page of a function or a type: in the folder named after the page of its group, as `decrypt/decrypt.md`. */
  const ownPage = (entry) =>
    isFunction(entry) || isType(entry) ? `${groupPage(groupOf(entry.id)).replace(/\.md$/, '')}/${kebab(entry.api.name)}.md` : undefined;

  /**
   * The page of the errors of a group: the page of the group when it holds errors only, else a page of their own next
   * to it, as `acl-errors.md`. The Errors entry of SUMMARY.md lists these pages, one per category.
   */
  const errorsPage = (group) =>
    hasMixedErrors(membersOf.get(group)) ? groupPage(group).replace(/\.md$/, '-errors.md') : groupPage(group);
  /** The index of the Errors entry, next to the overview. */
  const errorsIndex = map.referenceOverview.replace(/[^/]+$/, 'errors.md');

  /** The address of an element, from the page `from`: its own page, or its section of the page of its group or errors. */
  const urlOf = (from, id) => {
    const entry = byId.get(id);
    if (!entry) fail(`the reference links ${id}, which it does not have.`);
    const page = ownPage(entry);
    if (page) return relativeLink(from, page);
    // The constant that gives a test the functions of a group, as `fhevm`, is the page that lists them.
    if (layout.hostOf.has(groupOf(id))) return relativeLink(from, groupPage(groupOf(id)));
    const holder = isError(entry) ? errorsPage(groupOf(id)) : groupPage(groupOf(id));
    return `${relativeLink(from, holder)}#${anchorOf(nameOf(id))}`;
  };

  /** The tools of one page: Markdown with its links resolved, and the cells and lists of the reference. */
  function pageTools(from) {
    const md = (markdown) =>
      resolveDocsLinks(markdown, (page) => relativeLink(from, docsTarget(page))).replace(/\]\((https?:[^)\s]+)\)/g, (_, url) => `](${outsideLink(from, url)})`);
    const link = (id) => urlOf(from, id);
    /** A type, without its data location, linked to its page when the reference documents it. */
    const typeText = (type) => {
      const short = type.replace(/\s+(memory|calldata|storage)$/, '');
      const documented = byId.get(`types.${baseTypeOf(type)}`);
      return documented ? `[\`${short}\`](${link(documented.id)})` : `\`${short}\``;
    };
    const cell = (markdown) => md(markdown).replace(/\n+/g, ' ').replace(/\|/g, '\\|');

    /**
     * Each value once, as a row of a table: Name | Type | Description. A value that the overloads take with several
     * types, as `handle` or `clear`, lists every type, and its description drops the type it names ("The `euint8`
     * handle" → "The handle"). One-letter values of the same type that follow each other, as `a`, `b`, `c`, `d`, `e`,
     * are one row that names each one, with the description of each, one after the other.
     */
    function valueTable(values) {
      const byName = new Map();
      for (const value of values) {
        const key = value.name || value.type;
        const entry = byName.get(key) ?? { name: value.name, types: [], descriptions: [] };
        if (!entry.types.includes(value.type)) entry.types.push(value.type);
        if (!entry.descriptions.includes(value.description)) entry.descriptions.push(value.description);
        byName.set(key, entry);
      }
      const rows = [];
      for (const entry of byName.values()) {
        const previous = rows.at(-1);
        const letter = /^[a-z]$/.test(entry.name);
        if (letter && previous?.letters && previous.types.join() === entry.types.join()) {
          previous.letters.push(entry);
          continue;
        }
        rows.push({ ...entry, letters: letter ? [entry] : undefined });
      }
      const lines = ['| Name | Type | Description |', '| --- | --- | --- |'];
      for (const row of rows) {
        const several = row.letters && row.letters.length > 1;
        const name = several ? row.letters.map((letter) => `\`${letter.name}\``).join(', ') : row.name ? `\`${row.name}\`` : '—';
        const description = several
          ? row.letters.map((letter) => letter.descriptions[0]).join(' ')
          : row.types.length > 1
            ? row.descriptions[0].replace(/`e(bool|uint\d+|address)` /, '')
            : row.descriptions[0];
        lines.push(`| ${name} | ${row.types.map(typeText).join(', ')} | ${cell(description)} |`);
      }
      return lines;
    }

    const flagLines = (flags) =>
      flags.map((flag) => `- [\`${flag}\`](${relativeLink(from, docsTarget('reference/flags.md'))}#${flag}): ${md(flagDefinitions[flag]?.summary ?? '')}`);
    const relatedLines = (ids, seeAlso) => [
      ...ids.map((id) => `- [\`${nameOf(id)}\`](${link(id)}): ${md(byId.get(id)?.doc.summary ?? '')}`),
      ...seeAlso.map((entry) => `- [${md(entry.title)}](${outsideLink(from, entry.url)})`),
    ];
    const listLines = (ids) => ids.map((id) => `- [\`${nameOf(id)}\`](${link(id)}): ${md(byId.get(id).doc.summary)}`);
    /** The notes that open an element: a draft not reviewed yet, and a deprecated element. */
    function notes(entry) {
      const lines = [];
      if (!reviewed(entry)) lines.push(...hint('note', 'Draft: this page was not reviewed against the current API yet.'), '');
      const { deprecated } = entry.doc;
      if (deprecated) {
        lines.push(
          ...hint(
            'warning',
            `Deprecated since ${deprecated.since}: use [\`${nameOf(deprecated.replacedBy)}\`](${link(deprecated.replacedBy)}) instead. ` +
              'A deprecated element goes in the next minor version.',
          ),
          '',
        );
      }
      return lines;
    }
    return { md, link, typeText, cell, valueTable, flagLines, relatedLines, listLines, notes };
  }

  /** A block of code, quoted from a region of a test. */
  const exampleCode = (example) => ['```solidity', regionOf(example.path, example.region), '```'];

  /**
   * The title of each example: its own, else a title read from the name of the test it quotes, as
   * `test_delegateUntilADateInThePast` → "Delegate until a date in the past", else `Case <n>`.
   */
  const exampleTitles = (examples) =>
    examples.map((example, index) => {
      if (example.title) return example.title;
      const test = /function\s+(test\w*)\s*\(/.exec(regionOf(example.path, example.region))?.[1];
      return test ? titleOfTest(test) : `Case ${index + 1}`;
    });

  /** The Solidity header of an overload, as the reference declares it. */
  function declarationOf(name, overload) {
    const list = (values) => values.map(({ name: value, type }) => `${type}${value ? ` ${value}` : ''}`).join(', ');
    const mutability = overload.stateMutability === 'nonpayable' ? '' : ` ${overload.stateMutability}`;
    const returns = overload.returns.length > 0 ? ` returns (${list(overload.returns)})` : '';
    return `function ${name}(${list(overload.parameters)}) ${overload.visibility}${mutability}${returns};`;
  }

  /** The Import section of an element of a contract that a test inherits, or the Source section of any other. */
  function importLines(entry) {
    const { api } = entry;
    const path = importPathOf(api.source);
    if (api.contract && inherited.has(api.contract)) {
      const through = api.contract === 'TestFhevm' ? '`TestFhevm`, which a test inherits' : `\`${api.contract}\`, which a test inherits through \`TestFhevm\``;
      return [
        '## Import',
        '',
        `\`${api.name}\` is a member of ${through}:`,
        '',
        '```solidity',
        `import {TestFhevm} from "${packageName}/TestFhevm.sol";`,
        '',
        'contract MyTest is TestFhevm {',
        `    // ${api.name} is in scope.`,
        '}',
        '```',
        '',
      ];
    }
    const where = api.contract ? `in \`${api.contract}\`, in \`${path}\`` : `in \`${path}\``;
    return ['## Source', '', `\`${api.name}\` is declared ${where}.`, ''];
  }

  /**
   * The Examples section of a page. One example: `## Example`, with its own title as an H3 when it has one. Several:
   * `## Examples`, one H3 each. No heading reads "Example" under "Examples".
   */
  function examplesSection(examples) {
    if (examples.length === 0) return [];
    if (examples.length === 1) {
      const [example] = examples;
      return ['## Example', '', ...(example.title ? [`### ${example.title}`, ''] : []), ...exampleCode(example), ''];
    }
    const titles = exampleTitles(examples);
    return ['## Examples', '', ...examples.flatMap((example, index) => [`### ${titles[index]}`, '', ...exampleCode(example), ''])];
  }

  /** The page of a function: all its overloads, the typed ones first, one line per encrypted type. */
  function functionPage(entry, from) {
    const tools = pageTools(from);
    const { api, doc } = entry;
    const lines = [...frontMatter(doc.summary), `# ${api.name}`, '', ...tools.notes(entry), ...importLines(entry), '## Signature', ''];

    const attachedTo = types.find((type) => attachedOf(type).includes(entry));
    if (attachedTo) {
      const rest = api.overloads[0].parameters.slice(1).map((parameter) => parameter.name).join(', ');
      const article = /^[AEIOU]/.test(attachedTo.api.name) ? 'an' : 'a';
      const receiver = `${attachedTo.api.name.charAt(0).toLowerCase()}${attachedTo.api.name.slice(1)}`;
      lines.push(
        `Attached to [\`${attachedTo.api.name}\`](${tools.link(attachedTo.id)}): call \`${api.name}\` on ${article} \`${attachedTo.api.name}\`, as in \`${receiver}.${api.name}(${rest})\`.`,
        '',
      );
    }
    const typed = api.overloads.filter((overload) => overload.parameters.some((parameter) => ENCRYPTED.test(parameter.type)));
    const others = api.overloads.filter((overload) => !typed.includes(overload));
    for (const list of [typed, others]) {
      if (list.length > 0) lines.push('```solidity', ...list.map((overload) => declarationOf(api.name, overload)), '```', '');
    }

    if (doc.description || doc.callouts.length > 0) {
      lines.push('## Description', '');
      if (doc.description) lines.push(tools.md(doc.description), '');
      for (const callout of doc.callouts) lines.push(...hint(callout.kind, tools.md(callout.markdown)), '');
    }
    const parameters = api.overloads.flatMap((overload) => overload.parameters);
    if (parameters.length > 0) lines.push('## Parameters', '', ...tools.valueTable(parameters), '');
    const returns = api.overloads.flatMap((overload) => overload.returns);
    if (returns.length > 0) lines.push('## Returns', '', ...tools.valueTable(returns), '');
    if ((doc.flags ?? []).length > 0) lines.push('## Flags', '', ...tools.flagLines(doc.flags), '');
    lines.push(...examplesSection(doc.examples));
    const related = doc.related.filter((id) => id !== entry.id);
    if (related.length + doc.seeAlso.length > 0) lines.push('## Related', '', ...tools.relatedLines(related, doc.seeAlso), '');
    return lines;
  }

  /** The page of a struct or an enum: its declaration, its fields or values, and the functions around it. */
  function typePage(entry, from) {
    const tools = pageTools(from);
    const { api, doc } = entry;
    const attached = attachedOf(entry);
    const body =
      api.kind === 'enum'
        ? api.members.map((member) => member.name).join(', ')
        : api.fields.length === 0
          ? '/* opaque */'
          : api.fields.map((field) => `${field.type} ${field.name};`).join(' ');
    const lines = [
      ...frontMatter(doc.summary),
      `# ${api.name}`,
      '',
      ...tools.notes(entry),
      ...importLines(entry),
      '## Declaration',
      '',
      '```solidity',
      `${api.kind} ${api.name} { ${body} }`,
      '```',
      '',
    ];
    if (doc.description || doc.callouts.length > 0) {
      lines.push('## Description', '');
      if (doc.description) lines.push(tools.md(doc.description), '');
      for (const callout of doc.callouts) lines.push(...hint(callout.kind, tools.md(callout.markdown)), '');
    }
    if (api.fields.length > 0) lines.push('## Fields', '', ...tools.valueTable(api.fields), '');
    if (api.members.length > 0) {
      lines.push('## Values', '', '| Value | Description |', '| --- | --- |', ...api.members.map((m) => `| \`${m.name}\` | ${tools.cell(m.description)} |`), '');
    }
    if (attached.length > 0) {
      lines.push('## Members', '', '| Name | Summary |', '| --- | --- |');
      for (const fn of attached) lines.push(`| [\`${fn.api.name}\`](${tools.link(fn.id)}) | ${tools.cell(fn.doc.summary)} |`);
      lines.push('');
    }
    const takes = (values) => values.some((value) => baseTypeOf(value.type) === api.name);
    const others = functions.filter((fn) => !attached.includes(fn) && Array.isArray(fn.api.overloads));
    const builtBy = others.filter((fn) => fn.api.overloads.some((o) => takes(o.returns))).map((fn) => fn.id);
    const usedBy = others.filter((fn) => fn.api.overloads.some((o) => takes(o.parameters))).map((fn) => fn.id);
    if (builtBy.length > 0) lines.push('## Built by', '', ...tools.listLines(builtBy), '');
    if (usedBy.length > 0) lines.push('## Used by', '', ...tools.listLines(usedBy), '');
    if ((doc.flags ?? []).length > 0) lines.push('## Flags', '', ...tools.flagLines(doc.flags), '');
    lines.push(...examplesSection(doc.examples));
    const listed = new Set([entry.id, ...attached.map((fn) => fn.id), ...builtBy, ...usedBy]);
    const related = doc.related.filter((id) => !listed.has(id));
    if (related.length + doc.seeAlso.length > 0) lines.push('## Related', '', ...tools.relatedLines(related, doc.seeAlso), '');
    return lines;
  }

  /** An error or a constant, as an H3 section of the page of its group: its parts under bold labels. */
  function elementSection(entry, tools) {
    const { api, doc } = entry;
    const lines = [`### ${api.name}`, '', tools.md(doc.summary), '', ...tools.notes(entry), '```solidity'];
    if (api.kind === 'error') {
      lines.push(`error ${api.name}(${api.parameters.map((value) => `${value.type}${value.name ? ` ${value.name}` : ''}`).join(', ')});`);
    } else {
      lines.push(`${api.type} constant ${api.name} = ${api.value};`);
    }
    lines.push('```', '');
    if (doc.description) lines.push(tools.md(doc.description), '');
    for (const callout of doc.callouts) lines.push(...hint(callout.kind, tools.md(callout.markdown)), '');
    if ((api.parameters ?? []).length > 0) lines.push('**Parameters**', '', ...tools.valueTable(api.parameters), '');
    if ((doc.flags ?? []).length > 0) lines.push('**Flags**', '', ...tools.flagLines(doc.flags), '');
    // One example is `Example`; several are `Example: <title>` each.
    const titles = doc.examples.length === 1 ? ['Example'] : exampleTitles(doc.examples).map((title) => `Example: ${lowerFirstWord(title)}`);
    doc.examples.forEach((example, index) => lines.push(`**${titles[index]}**`, '', ...exampleCode(example), ''));
    const related = doc.related.filter((id) => id !== entry.id);
    if (related.length + doc.seeAlso.length > 0) lines.push('**Related**', '', ...tools.relatedLines(related, doc.seeAlso), '');
    return lines;
  }

  /**
   * The page of a group: its opening, a table of its functions and types, each linked to its page, then its errors
   * and its constants, one H3 section each, a divider between two.
   */
  function groupPageText(group, members, from, title = titleOf(group)) {
    const tools = pageTools(from);
    const contract = members.find((member) => member.api.contract)?.api.contract;
    const lines = [...frontMatter(undefined), `# ${title}`, ''];
    if (contract && !isType(members[0])) lines.push(`Declared in \`${contract}\`, in \`${importPathOf(members[0].api.source)}\`.`, '');
    for (const part of singlePageGroups.get(group) ?? []) {
      lines.push(...(typeof part === 'string' ? [tools.md(part)] : ['```solidity', regionOf(part.path, part.region), '```']), '');
    }
    const table = (heading, list) => {
      if (list.length === 0) return;
      lines.push(`## ${heading}`, '', '| Name | Summary |', '| --- | --- |');
      for (const member of list) lines.push(`| [\`${member.api.name}\`](${tools.link(member.id)}) | ${tools.cell(member.doc.summary)} |`);
      lines.push('');
    };
    table('Functions', members.filter(isFunction));
    table('Types', members.filter(isType));
    // The errors of a group that has other elements are on a page of their own.
    if (title === titleOf(group) && hasMixedErrors(members)) {
      lines.push(`Its errors are on [${errorTitleOf(group, members)}](${relativeLink(from, errorsPage(group))}).`, '');
      members = members.filter((member) => !isError(member));
    }
    for (const [heading, kind] of [
      ['Errors', 'error'],
      ['Constants', 'constant'],
    ]) {
      const list = members.filter((member) => !isType(member) && member.api.kind === kind);
      if (list.length === 0) continue;
      lines.push(`## ${heading}`, '');
      list.forEach((member, index) => lines.push(...(index > 0 ? ['***', ''] : []), ...elementSection(member, tools)));
    }
    return lines;
  }

  const text = (lines) => `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
  const files = new Map();
  const summary = [];
  /** The shared renderer, with the addresses of these pages as seen from the page `from`. */
  const sharedRenderer = (from) =>
    createRenderer(
      {
        escape: (markdown) => markdown,
        docsUrl: (page) => relativeLink(from, docsTarget(page)),
        urlOf: (id) => urlOf(from, id),
        groupUrl: (group) => relativeLink(from, groupPage(group)),
        groupPageUrl: (group) => relativeLink(from, groupPage(group)),
        callout: (kind, markdown) => hint(kind, markdown),
        codeBlock: (language, title, code) => [`\`\`\`${language}`, code, '```'],
      },
      reference,
    );
  /** A page of the shared renderer, as `render` gives it, with the front matter of a reference page. */
  const sharedText = (from, render) => {
    const page = render(sharedRenderer(from));
    const description = /^description: (.*)$/m.exec(page)?.[1];
    return text([...frontMatter(description ? JSON.parse(description) : undefined), page.replace(/^---\n[\s\S]*?\n---\n\n/, '')]);
  };

  const entries = new Map();
  for (const group of referenceGroups) {
    const members = membersOf.get(group);
    const target = groupPage(group);
    // The group of TestFhevm is the page of the contract: what it is, and what a test gets from it. The group of the
    // functions that a test calls on a constant, as `fhevm`, is the page of that constant.
    const constant = layout.through.get(group);
    const page =
      group === 'testFhevm'
        ? sharedText(target, (render) => render.testFhevmPage())
        : constant
          ? sharedText(target, (render) => render.throughPage(group))
          : text(groupPageText(group, members, target));
    files.set(target, page);
    const children = [];
    for (const member of members) {
      const page = ownPage(member);
      if (!page) continue;
      if (files.has(page)) fail(`two elements of the reference would share the page ${page}.`);
      files.set(page, text(isType(member) ? typePage(member, page) : functionPage(member, page)));
      children.push({ text: member.api.name, target: page, children: [] });
    }
    // A group of errors only is listed under Errors, not here.
    if (!members.every(isError)) entries.set(group, { text: constant ? constant.api.name : titleOf(group), target, children });
  }
  // TestFhevm first, with the groups it gives a test under it, then the constants of TestFhevm with the functions a
  // test calls on them, as `fhevm`, then the other groups.
  const testFhevmEntry = entries.get('testFhevm');
  const groupOfEntry = (entry) => [...entries].find(([, candidate]) => candidate === entry)?.[0];
  for (const group of layout.inheritedGroups) {
    if (!entries.has(group)) continue;
    testFhevmEntry?.children.push(entries.get(group));
    entries.delete(group);
  }
  const first = (group) => (group === 'testFhevm' ? 0 : layout.through.has(group) ? 1 : 2);
  summary.push(...[...entries.keys()].sort((a, b) => first(a) - first(b)).map((group) => entries.get(group)));

  // The Errors entry: one page per category, the errors of a group that has other elements on a page of their own.
  const errorCategories = referenceGroups.filter((group) => membersOf.get(group).some(isError));
  for (const group of errorCategories) {
    const members = membersOf.get(group);
    if (!hasMixedErrors(members)) continue;
    const page = errorsPage(group);
    if (files.has(page)) fail(`the errors of '${group}' would overwrite ${page}.`);
    files.set(page, text(groupPageText(group, members.filter(isError), page, errorTitleOf(group, members))));
  }
  {
    const lines = [...frontMatter('The errors that the API reverts with, by category.'), '# Errors', '', '| Category | Declared in | Errors |', '| --- | --- | --- |'];
    for (const group of errorCategories) {
      const members = membersOf.get(group);
      const errors = members.filter(isError);
      lines.push(
        `| [${errorTitleOf(group, members)}](${relativeLink(errorsIndex, errorsPage(group))}) | \`${errors[0].api.contract}\` | ${errors.length} |`,
      );
    }
    if (files.has(errorsIndex)) fail(`the Errors index would overwrite ${errorsIndex}.`);
    files.set(errorsIndex, text(lines));
    summary.push({
      text: 'Errors',
      target: errorsIndex,
      children: errorCategories.map((group) => ({ text: errorTitleOf(group, membersOf.get(group)), target: errorsPage(group), children: [] })),
    });
  }

  // The overview: the parts of the API as SUMMARY.md lists them, each a short list of links.
  const overview = map.referenceOverview;
  {
    const tools = pageTools(overview);
    const item = (entry) => `- [${entry.text}](${relativeLink(overview, entry.target)})`;
    const lines = [...frontMatter(`The API of ${packageName}, by how a test reaches it.`), '# Overview', ''];
    const groupEntries = (entry) => entry.children.filter((child) => child.children.length > 0);
    if (testFhevmEntry) {
      lines.push('## TestFhevm', '', `A test inherits [\`TestFhevm\`](${relativeLink(overview, testFhevmEntry.target)}), which inherits forge-std's \`Test\`, and calls these functions with no import:`, '');
      lines.push(...groupEntries(testFhevmEntry).map(item), '');
    }
    for (const [group, constant] of layout.through) {
      const name = `\`${constant.api.name}\``;
      const summaryText = tools.md(constant.doc.summary).replace(name, `[${name}](${relativeLink(overview, groupPage(group))})`);
      lines.push(`## ${name}`, '', summaryText, '');
    }
    const others = summary.filter((entry) => entry !== testFhevmEntry && !layout.through.has(groupOfEntry(entry)) && !['Types', 'Errors'].includes(entry.text));
    if (others.length > 0) {
      lines.push('## Other groups', '', 'Not members of `TestFhevm`: a test reaches them another way.', '', ...others.map(item), '');
    }
    lines.push('## Types and errors', '', ...summary.filter((entry) => ['Types', 'Errors'].includes(entry.text)).map(item), '');
    files.set(overview, text(lines));
  }
  /** The page of a function or a type, by its id, as `decrypt.decrypt`; undefined for any other id. */
  const pageOf = (id) => (byId.has(id) ? ownPage(byId.get(id)) : undefined);
  return { files, summary, groups: referenceGroups, pageOf };
}
