// Renders the forge-fhevm-std reference as Vocs pages: one JSON file of ../reference/ -> one page, or one
// section of the page of its group for the groups of `singlePageGroups`.
//
// The JSON files are the site-agnostic reference; `fhevm-npm sync forge-std-doc` keeps them in line with
// the sources. This script only reads them, and the compiled examples they quote from ../test/examples/,
// so it needs neither fhevm-npm nor forge. With generate-pages.mjs, it is the only place that knows about
// MDX, Vocs callouts, URLs and the sidebar. Everything it writes is build output, ignored by git.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { mdx as escapeMdx, resolveDocsLinks, siteUrlOfPage } from './markdown.mjs';
import { writeTree } from './output.mjs';

const siteRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const packageRoot = resolve(siteRoot, '..');
const referenceRoot = join(packageRoot, 'reference');
const pagesRoot = join(siteRoot, 'src/pages/reference/api');
// The published package: its pkg/src/ is what a user imports as `<name>/`, through the remapping of the install.
const packageName = JSON.parse(readFileSync(join(packageRoot, 'pkg/package.json'), 'utf8')).name;
const sidebarFile = join(siteRoot, 'src/sidebar.generated.ts');

////////////////////////////////////////////////////////////////////////////////
// Reading the reference
////////////////////////////////////////////////////////////////////////////////

function readReference() {
  if (!existsSync(referenceRoot)) {
    console.error(`❌ ${referenceRoot} does not exist: there is no reference to render.`);
    process.exit(1);
  }
  const functions = [];
  for (const group of readdirSync(referenceRoot, { withFileTypes: true }).filter((entry) => entry.isDirectory())) {
    for (const file of readdirSync(join(referenceRoot, group.name)).filter((name) => name.endsWith('.json')).sort()) {
      functions.push(JSON.parse(readFileSync(join(referenceRoot, group.name, file), 'utf8')));
    }
  }
  // Numbers in names compare as numbers: encryptUint8, encryptUint16, ... encryptUint256.
  return functions.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
}

const kebab = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
const groupOf = (id) => id.split('.')[0];
const nameOf = (id) => id.split('.')[1];
// The groups rendered as one page, one section per member, instead of one page per member: many short
// elements that a reader scans together. Each one maps to the opening of its page: Markdown paragraphs, and
// `{ path, region }` for a block of code quoted from a tested region, as the examples are.
const CLEARTEXT_EXAMPLES = 'test/examples/cleartextErrors';
const singlePageGroups = new Map([
  [
    'cleartextErrors',
    [
      'The errors that a decryption, or a read of a value, reverts with on the cleartext stack, one section each. A test ' +
        'matches them through `ICleartextErrors`, which `@fhevm/forge/ICleartextErrors.sol` declares. Every error of the ' +
        'host contracts, the ones outside the public API included, is on ' +
        `[Errors of the host contracts](${siteUrlOfPage('reference/host-contract-errors.md')}).`,
      '## What the examples assume',
      'Each example is a test of a contract that inherits `TestFhevm`. Its `setUp` deploys `vault`, a contract that ' +
        'stores encrypted values, and `otherVault`, a second one. It creates two accounts, with ' +
        '`(alice, aliceKey) = makeAddrAndKey("alice")` and `(bob, bobKey) = makeAddrAndKey("bob")`, then stores in ' +
        '`vault` an `euint8` and an `euint256` that only `alice` and `vault` may read. `vault.eUint8()` returns the `euint8`.',
      '`decrypt` and `decryptPublic` run inside the test, and `vm.expectRevert` catches only an external call. So the ' +
        'test calls them through `this`, with a function of its own for each:',
      { path: `${CLEARTEXT_EXAMPLES}/UserDecryptionErrors.t.sol`, region: 'decryptExternally' },
      { path: `${CLEARTEXT_EXAMPLES}/PublicDecryptionErrors.t.sol`, region: 'decryptPublicExternally' },
      'A request built from raw handles goes through an overload of each that takes a `bytes32[]`. Each example reads ' +
        '`vault.eUint8()` before `vm.expectRevert`: the read is a call too, and `vm.expectRevert` applies to the next call.',
    ],
  ],
]);
/** The anchor that Vocs gives the `## \`Name\`` heading of a section: the name in lower case. */
const anchorOf = (name) => name.toLowerCase();
const urlOf = (id) =>
  singlePageGroups.has(groupOf(id))
    ? `/reference/api/${kebab(groupOf(id))}#${anchorOf(nameOf(id))}`
    : `/reference/api/${kebab(groupOf(id))}/${kebab(nameOf(id))}`;
/** Reference Markdown into MDX: `docs:` links become site URLs, then MDX escapes. */
const mdx = (markdown) => escapeMdx(resolveDocsLinks(markdown, siteUrlOfPage));

// The title of each group, from ../reference/groups.json: `sync forge-std-doc --check` holds the file complete.
const groupTitles = JSON.parse(readFileSync(join(referenceRoot, 'groups.json'), 'utf8'));
const titleOf = (group) => {
  const title = groupTitles[group];
  if (typeof title !== 'string' || title.trim() === '') {
    console.error(`❌ ../reference/groups.json has no title for the group '${group}'.`);
    process.exit(1);
  }
  return title;
};
// The flags, from ../reference/flags.json: each one links to its section of the generated docs/reference/flags.md.
const flagDefinitions = JSON.parse(readFileSync(join(referenceRoot, 'flags.json'), 'utf8'));
/** The Flags section of a page: one line per flag of the element, linked to its definition. */
function flagsSection(entry) {
  const flags = entry.doc.flags ?? [];
  if (flags.length === 0) return [];
  const page = siteUrlOfPage('reference/flags.md');
  return [
    '### Flags',
    '',
    ...flags.map((flag) => `- [\`${flag}\`](${page}#${flag}): ${mdx(flagDefinitions[flag]?.summary ?? '')}`),
    '',
  ];
}

const lowerFirst = (name) => `${name.charAt(0).toLowerCase()}${name.slice(1)}`;
const isType = (entry) => groupOf(entry.id) === 'types';
/** The path a user imports a source by: `pkg/src/StdFhevmDecrypt.sol` → `@fhevm/forge/StdFhevmDecrypt.sol`. */
function importPathOf(source) {
  if (!source.startsWith('pkg/src/')) throw new Error(`${source} is not under pkg/src/: a user cannot import it`);
  return `${packageName}/${source.slice('pkg/src/'.length)}`;
}

/** A Solidity type without its data location or array brackets: `TypedValue[] memory` → `TypedValue`. */
const baseTypeOf = (type) => type.replace(/\s+(memory|calldata|storage)$/, '').replace(/(\[\d*\])+$/, '');

/** The lines between `// [!region <name>]` and `// [!endregion <name>]`, dedented. */
function regionOf(path, region) {
  const lines = readFileSync(join(packageRoot, path), 'utf8').split('\n');
  const start = lines.findIndex((line) => line.trim() === `// [!region ${region}]`);
  const end = lines.findIndex((line, index) => index > start && line.trim() === `// [!endregion ${region}]`);
  if (start === -1 || end === -1) throw new Error(`${path} has no region '${region}'`);
  const body = lines.slice(start + 1, end);
  const indent = Math.min(...body.filter((l) => l.trim() !== '').map((l) => l.length - l.trimStart().length));
  return body.map((line) => line.slice(indent)).join('\n').trim();
}

/**
 * Whether the doc was reviewed against the api it sits next to. The same digest as `fhevm-npm sync
 * forge-std-doc` records in `doc.reviewedApi`: SHA-256 of the api without any `description`, as JSON
 * with its keys sorted by code point. Copied here so that the site needs no fhevm-npm.
 */
function digestOf(api) {
  const canonical = (value) => {
    if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
    if (typeof value === 'object' && value !== null) {
      const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
      return `{${entries.map(([key, inner]) => `${JSON.stringify(key)}:${canonical(inner)}`).join(',')}}`;
    }
    return JSON.stringify(value) ?? 'null';
  };
  const withoutDescriptions = (value) => {
    if (Array.isArray(value)) return value.map(withoutDescriptions);
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== 'description')
        .map(([key, inner]) => [key, withoutDescriptions(inner)]),
    );
  };
  return `sha256-${createHash('sha256').update(canonical(withoutDescriptions(api))).digest('base64')}`;
}

const reviewed = (entry) => entry.doc.reviewedApi === digestOf(entry.api);

// The same vector and value as the digest test of fhevm-npm (test/forge-std-doc.test.ts): if either copy of
// the digest changes alone, this stops the build instead of marking every page a draft, or none.
const DIGEST_VECTOR = { overloads: [{ returns: [], parameters: [{ type: 'uint8', description: 'ignored', name: 'x' }] }], name: 'fé' };
if (digestOf(DIGEST_VECTOR) !== 'sha256-McupDNtSEc/Fn8TReA0dyhEuyTzELNNZtCrf2thK7Kw=') {
  console.error('❌ The digest of this script no longer matches apiDigest of fhevm-npm: change both together.');
  process.exit(1);
}

////////////////////////////////////////////////////////////////////////////////
// Markdown -> MDX
////////////////////////////////////////////////////////////////////////////////


/** A table cell: one line, and no unescaped pipe. */
const cell = (markdown) => mdx(markdown).replace(/\n+/g, ' ').replace(/\|/g, '\\|');

////////////////////////////////////////////////////////////////////////////////
// One function -> one page
////////////////////////////////////////////////////////////////////////////////

/**
 * One row per distinct value, in the order of the longest overload, the values it lacks first; with
 * several overloads, the overloads it belongs to. No name column when no value has a name, and `—` for
 * an unnamed value next to named ones. No Description column when no value has one.
 */
function valueTable(header, overloads, pick, typeCell = (type) => `\`${type}\``) {
  const rows = new Map();
  overloads.forEach((overload, index) => {
    pick(overload).forEach((value) => {
      const key = `${value.name}\u0000${value.type}\u0000${value.description}`;
      const row = rows.get(key) ?? { ...value, overloads: [] };
      row.overloads.push(index + 1);
      rows.set(key, row);
    });
  });
  if (rows.size === 0) return [];

  const several = overloads.length > 1;
  const described = [...rows.values()].some((row) => row.description !== '');
  // No name column when no value has a name, as for most single return values.
  const named = [...rows.values()].some((row) => row.name !== '');
  const lines = [
    `|${named ? ` ${header} |` : ''} Type |${described ? ' Description |' : ''}${several ? ' Overloads |' : ''}`,
    `|${named ? ' --- |' : ''} --- |${described ? ' --- |' : ''}${several ? ' --- |' : ''}`,
  ];
  const longest = overloads.map(pick).reduce((a, b) => (b.length > a.length ? b : a), []);
  const rank = (row) => {
    const index = longest.findIndex((value) => value.name === row.name && value.type === row.type);
    return index === -1 ? -1 : index;
  };
  const ordered = [...rows.values()].sort((a, b) => rank(a) - rank(b) || a.overloads[0] - b.overloads[0]);
  for (const row of ordered) {
    const name = row.name === '' ? '—' : `\`${row.name}\``;
    const which = row.overloads.length === overloads.length ? 'all' : row.overloads.join(', ');
    lines.push(
      `|${named ? ` ${name} |` : ''} ${typeCell(row.type)} |${described ? ` ${cell(row.description)} |` : ''}${several ? ` ${which} |` : ''}`,
    );
  }
  return lines;
}

/** The Solidity header of an overload, as the reference declares it. */
function declarationOf(name, overload) {
  const list = (values) => values.map(({ name: value, type }) => `${type}${value ? ` ${value}` : ''}`).join(', ');
  const mutability = overload.stateMutability === 'nonpayable' ? '' : ` ${overload.stateMutability}`;
  const returns = overload.returns.length > 0 ? ` returns (${list(overload.returns)})` : '';
  return `function ${name}(${list(overload.parameters)}) ${overload.visibility}${mutability}${returns}`;
}

function signatureBlock(name, overloads) {
  const several = overloads.length > 1;
  const lines = ['```solidity'];
  overloads.forEach((overload, index) => {
    if (several) lines.push(`// (${index + 1})`);
    lines.push(`${declarationOf(name, overload)};`);
  });
  lines.push('```');
  return lines;
}

function examplesSection(examples) {
  const lines = [];
  for (const example of examples) {
    const code = regionOf(example.path, example.region);
    const test = /function\s+(test\w*)\s*\(/.exec(code)?.[1];
    if (example.title) lines.push(`#### ${example.title}`, '');
    lines.push(`\`\`\`solidity [${example.path}]`, code, '```', '');
    if (test) {
      lines.push('```bash', `$ forge test --match-path ${example.path} --match-test '^${test}\\('`, '```', '');
    }
  }
  return lines;
}

/** The start of a page: its front matter, its title, and the draft note of a doc not reviewed. */
function pageHead(entry) {
  const lines = ['---', `description: ${JSON.stringify(entry.doc.summary || entry.api.name)}`, '---', '', `## \`${entry.api.name}\``, ''];
  if (!reviewed(entry)) {
    lines.push(':::note', 'Draft: this page was not reviewed against the current API yet.', ':::', '');
  }
  const { deprecated } = entry.doc;
  if (deprecated) {
    lines.push(
      ':::warning',
      `Deprecated since ${deprecated.since}: use [\`${nameOf(deprecated.replacedBy)}\`](${urlOf(deprecated.replacedBy)}) instead. ` +
        'A deprecated element goes in the next minor version.',
      ':::',
      '',
    );
  }
  return lines;
}

/** A list of links to reference pages, each with the summary of its target. */
function linkList(ids, byId) {
  return ids.map((id) => {
    const summary = byId.get(id)?.doc.summary ?? '';
    return `- [\`${nameOf(id)}\`](${urlOf(id)})${summary ? ` - ${mdx(summary)}` : ''}`;
  });
}

/**
 * The end of every page: examples, gotchas, related pages, external links, and the source. A related page
 * in `listed`, already linked higher on the page, is left out; a Related section with nothing left is too.
 */
function pageTail(entry, byId, source, listed = new Set()) {
  const { doc } = entry;
  const lines = [];
  if (doc.examples.length > 0) lines.push('### Examples', '', ...examplesSection(doc.examples));

  if (doc.callouts.length > 0) {
    lines.push('### Gotchas', '');
    for (const callout of doc.callouts) lines.push(`:::${callout.kind}`, mdx(callout.markdown), ':::', '');
  }

  const related = doc.related.filter((id) => !listed.has(id));
  if (related.length > 0) lines.push('### Related', '', ...linkList(related, byId), '');

  if (doc.seeAlso.length > 0) {
    lines.push('### See Also', '');
    for (const link of doc.seeAlso) lines.push(`- [${mdx(link.title)}](${link.url})`);
    lines.push('');
  }

  lines.push(source, '');
  return lines;
}

function page(fn, byId, typeCell, attachedTo) {
  const { api, doc } = fn;
  const lines = pageHead(fn);

  lines.push('### Signature', '', ...signatureBlock(api.name, api.overloads), '', ...flagsSection(fn));
  if (attachedTo) {
    const rest = api.overloads[0].parameters.slice(1).map((parameter) => parameter.name).join(', ');
    lines.push(
      `Attached to [\`${attachedTo.api.name}\`](${urlOf(attachedTo.id)}): call \`${api.name}\` on ${/^[AEIOU]/.test(attachedTo.api.name) ? 'an' : 'a'} \`${attachedTo.api.name}\`, as in \`${lowerFirst(attachedTo.api.name)}.${api.name}(${rest})\`.`,
      '',
    );
  }

  if (doc.description) lines.push('### Description', '', mdx(doc.description), '');

  const parameters = valueTable('Parameter', api.overloads, (overload) => overload.parameters, typeCell);
  if (parameters.length > 0) lines.push('### Parameters', '', ...parameters, '');

  const returns = valueTable('Return', api.overloads, (overload) => overload.returns, typeCell);
  if (returns.length > 0) lines.push('### Returns', '', ...returns, '');

  lines.push(...pageTail(fn, byId, `Source: \`${api.contract}\`, in \`${importPathOf(api.source)}\`.`));
  return `${lines.join('\n').trimEnd()}\n`;
}

/**
 * One struct or enum -> one page: its declaration, its public fields or values, the functions attached to
 * it, and the functions that build it or take it. A struct whose fields all start with `_` is opaque.
 */
function typePage(type, byId, functions, attached) {
  const { api, doc } = type;
  const lines = pageHead(type);

  const body =
    api.kind === 'enum'
      ? api.members.map((member) => member.name).join(', ')
      : api.fields.length === 0
        ? '/* opaque */'
        : api.fields.map((field) => `${field.type} ${field.name};`).join(' ');
  lines.push('### Declaration', '', '```solidity', `${api.kind} ${api.name} { ${body} }`, '```', '', ...flagsSection(type));

  if (doc.description) lines.push('### Description', '', mdx(doc.description), '');

  const table = (header, rows) => [`| ${header.join(' | ')} |`, `|${' --- |'.repeat(header.length)}`, ...rows];
  if (api.fields.length > 0) {
    lines.push('### Fields', '', ...table(['Field', 'Type', 'Description'], api.fields.map((f) => `| \`${f.name}\` | \`${f.type}\` | ${cell(f.description)} |`)), '');
  }
  if (api.members.length > 0) {
    lines.push('### Values', '', ...table(['Value', 'Description'], api.members.map((m) => `| \`${m.name}\` | ${cell(m.description)} |`)), '');
  }

  if (attached.length > 0) {
    lines.push('### Members', '', ...table(['Name', 'Summary'], attached.map((fn) => `| [\`${fn.api.name}\`](${urlOf(fn.id)}) | ${cell(fn.doc.summary)} |`)), '');
  }

  const takes = (values) => values.some((value) => baseTypeOf(value.type) === api.name);
  const others = functions.filter((fn) => !attached.includes(fn) && Array.isArray(fn.api.overloads));
  const builtBy = others.filter((fn) => fn.api.overloads.some((o) => takes(o.returns))).map((fn) => fn.id);
  const usedBy = others.filter((fn) => fn.api.overloads.some((o) => takes(o.parameters))).map((fn) => fn.id);
  if (builtBy.length > 0) lines.push('### Built by', '', ...linkList(builtBy, byId), '');
  if (usedBy.length > 0) lines.push('### Used by', '', ...linkList(usedBy, byId), '');

  // The functions above are generated from the API: Related never repeats them.
  const listed = new Set([...attached.map((fn) => fn.id), ...builtBy, ...usedBy]);
  lines.push(...pageTail(type, byId, `Source: \`${importPathOf(api.source)}\`.`, listed));
  return `${lines.join('\n').trimEnd()}\n`;
}

/** One custom error -> one page: its declaration, its parameters, and its doc. */
function errorPage(error, byId, typeCell) {
  const { api, doc } = error;
  const lines = pageHead(error);
  const list = api.parameters.map((value) => `${value.type}${value.name ? ` ${value.name}` : ''}`).join(', ');
  lines.push('### Declaration', '', '```solidity', `error ${api.name}(${list});`, '```', '', ...flagsSection(error));
  if (doc.description) lines.push('### Description', '', mdx(doc.description), '');
  if (api.parameters.length > 0) {
    lines.push('### Parameters', '', '| Parameter | Type | Description |', '| --- | --- | --- |');
    for (const value of api.parameters) lines.push(`| \`${value.name}\` | ${typeCell(value.type)} | ${cell(value.description)} |`);
    lines.push('');
  }
  lines.push(...pageTail(error, byId, `Source: \`${api.contract}\`, in \`${importPathOf(api.source)}\`.`));
  return `${lines.join('\n').trimEnd()}\n`;
}

/** One constant -> one page: its declaration, with its value, and its doc. */
function constantPage(constant, byId) {
  const { api, doc } = constant;
  const lines = pageHead(constant);
  lines.push('### Declaration', '', '```solidity', `${api.type} constant ${api.name} = ${api.value};`, '```', '', ...flagsSection(constant));
  if (doc.description) lines.push('### Description', '', mdx(doc.description), '');
  lines.push(...pageTail(constant, byId, `Source: \`${api.contract}\`, in \`${importPathOf(api.source)}\`.`));
  return `${lines.join('\n').trimEnd()}\n`;
}

/** The page of a member of a group, by the kind of its api: a function, an error or a constant. */
function memberPage(entry, byId, typeCell, attachedTo) {
  if (entry.api.kind === 'error') return errorPage(entry, byId, typeCell);
  if (entry.api.kind === 'constant') return constantPage(entry, byId);
  return page(entry, byId, typeCell, attachedTo);
}

/** The page of a group of `singlePageGroups`: one front matter and one title, then the page of each member, as a section. */
function groupPage(group, members, byId, typeCell) {
  const sections = members.map((member) => memberPage(member, byId, typeCell).replace(/^---\n[\s\S]*?\n---\n\n/, ''));
  const opening = singlePageGroups.get(group).flatMap((part) =>
    typeof part === 'string'
      ? [mdx(part), '']
      : [`\`\`\`solidity [${part.path}]`, regionOf(part.path, part.region), '```', ''],
  );
  const lines = ['---', `description: ${JSON.stringify(titleOf(group))}`, '---', '', `# ${titleOf(group)}`, '', ...opening];
  return `${[...lines, ...sections].join('\n').trimEnd()}\n`;
}

/** The overview of the reference: one section per group of functions, then the types and their functions. */
function overviewPage(groups, types, attachedOf) {
  const lines = [
    '---',
    'description: "Every function of forge-fhevm-std, by group."',
    '---',
    '',
    '# Overview',
    '',
    `Each group is one contract, library or interface of \`${packageName}\`, named at the top of its section. A test`,
    'inherits the contracts through `TestFhevm`, and imports the libraries and the interfaces it uses. Each function,',
    'error and constant has one page, with all its overloads, except in the groups that are one page, with one section',
    `per member: ${[...singlePageGroups.keys()].map((group) => `[${titleOf(group)}](/reference/api/${kebab(group)})`).join(', ')}.`,
  ];
  const row = (entry) => `| [\`${entry.api.name}\`](${urlOf(entry.id)}) | ${cell(entry.doc.summary)} |`;
  const kindOf = (entry) => entry.api.kind ?? 'function';
  for (const [group, members] of groups) {
    const contract = members[0]?.api.contract ?? group;
    lines.push('', `## ${titleOf(group)}`, '', `The functions, errors and constants of \`${contract}\`.`, '', '| Name | Kind | Summary |', '| --- | --- | --- |');
    for (const member of members) lines.push(`| [\`${member.api.name}\`](${urlOf(member.id)}) | ${kindOf(member)} | ${cell(member.doc.summary)} |`);
  }
  if (types.length > 0) {
    lines.push('', `## ${titleOf('types')}`, '', 'The structs and enums that the functions take and return.', '', '| Type | Summary |', '| --- | --- |');
    for (const type of types) lines.push(row(type));
    for (const type of types) {
      const attached = attachedOf(type);
      if (attached.length === 0) continue;
      lines.push('', `### Functions of \`${type.api.name}\``, '', '| Function | Summary |', '| --- | --- |');
      for (const fn of attached) lines.push(row(fn));
    }
  }
  return `${lines.join('\n')}\n`;
}

////////////////////////////////////////////////////////////////////////////////

const entries = readReference();
const byId = new Map(entries.map((entry) => [entry.id, entry]));
const types = entries.filter(isType);
const functions = entries.filter((entry) => !isType(entry));
const typeByGroup = new Map(types.map((type) => [lowerFirst(type.api.name), type]));
const attachedOf = (type) => functions.filter((fn) => groupOf(fn.id) === lowerFirst(type.api.name));

// Groups of functions of a contract; the functions attached to a type are listed under that type.
const unordered = new Map();
for (const fn of functions) {
  if (typeByGroup.has(groupOf(fn.id))) continue;
  unordered.set(groupOf(fn.id), [...(unordered.get(groupOf(fn.id)) ?? []), fn]);
}
// The groups in the order of ../reference/groups.json, which is the order a reader meets them: encrypt, then decrypt.
const order = Object.keys(groupTitles);
const groups = new Map([...unordered].sort(([a], [b]) => order.indexOf(a) - order.indexOf(b)));

/** A type in a table: linked to its page when the reference documents it. */
const typeCell = (type) => {
  const documented = byId.get(`types.${baseTypeOf(type)}`);
  return documented ? `[\`${type}\`](${urlOf(documented.id)})` : `\`${type}\``;
};

const output = new Map([['index.mdx', overviewPage(groups, types, attachedOf)]]);
const add = (id, text) => output.set(`${kebab(groupOf(id))}/${kebab(nameOf(id))}.mdx`, text);
for (const fn of functions) {
  if (!singlePageGroups.has(groupOf(fn.id))) add(fn.id, memberPage(fn, byId, typeCell, typeByGroup.get(groupOf(fn.id))));
}
for (const [group, members] of groups) {
  if (singlePageGroups.has(group)) output.set(`${kebab(group)}.mdx`, groupPage(group, members, byId, typeCell));
}
for (const type of types) add(type.id, typePage(type, byId, functions, attachedOf(type)));
writeTree(pagesRoot, output);

// The layout of the Foundry book's cheatcode reference: the reference pages get a sidebar of their own,
// an Overview, then one collapsed section per group that lists its functions, and the types, each with
// the functions attached to it. Vocs opens the section of the current page. The sidebar of the other pages
// comes from ../docs/SUMMARY.md, through generate-pages.mjs.
const link = (entry) => ({ text: entry.api.name, link: urlOf(entry.id) });
const sidebar = {
  '/reference/api': [
    {
      text: 'API reference',
      items: [
        { text: 'Overview', link: '/reference/api' },
        ...[...groups].map(([group, members]) =>
          singlePageGroups.has(group)
            ? { text: titleOf(group), link: `/reference/api/${kebab(group)}` }
            : { text: titleOf(group), collapsed: true, items: members.map(link) },
        ),
        ...(types.length === 0
          ? []
          : [
              {
                text: titleOf('types'),
                collapsed: true,
                items: types.map((type) => {
                  const attached = attachedOf(type);
                  return attached.length === 0 ? link(type) : { ...link(type), collapsed: true, items: attached.map(link) };
                }),
              },
            ]),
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
  `✅ ${functions.length - sections} function, error and constant page(s), ${types.length} type page(s) ` +
    `and ${groupPages} group page(s) of ${sections} section(s), from ${referenceRoot}.`,
);
