// Reads the forge-fhevm-std reference (../reference/*.json) and renders it as Markdown, for any output.
//
// The JSON files are the site-agnostic reference; `fhevm-npm sync forge-std-doc` keeps them in line with
// the sources. This module only reads them, and the compiled examples they quote from ../test/examples/,
// so it needs neither fhevm-npm nor forge. What differs between outputs is passed in as a `flavor`:
// generate-reference.mjs renders the Vocs site, generate-gitbook.mjs the GitBook export.
//
// A flavor gives:
// - `escape(markdown)`: prose of the reference into the output, after its `docs:` links are resolved;
// - `docsUrl(page)`: the address of a page of ../docs/, as `reference/flags.md`;
// - `urlOf(id)`: the address of an element of the reference, as `decrypt.decryptUint8`;
// - `groupUrl(group)`: the address of the page of a group of `singlePageGroups`;
// - `callout(kind, markdown)`: the lines of a callout, `kind` one of note, tip, warning, danger;
// - `codeBlock(language, title, code)`: the lines of a block of code with a title, as an example and its file.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolveDocsLinks } from './markdown.mjs';

const siteRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const packageRoot = resolve(siteRoot, '..');
export const referenceRoot = join(packageRoot, 'reference');
// The published package: its pkg/src/ is what a user imports as `<name>/`, through the remapping of the install.
export const packageName = JSON.parse(readFileSync(join(packageRoot, 'pkg/package.json'), 'utf8')).name;

const fail = (message) => {
  console.error(`❌ ${message}`);
  process.exit(1);
};

////////////////////////////////////////////////////////////////////////////////
// Reading the reference
////////////////////////////////////////////////////////////////////////////////

function readEntries() {
  if (!existsSync(referenceRoot)) fail(`${referenceRoot} does not exist: there is no reference to render.`);
  const entries = [];
  for (const group of readdirSync(referenceRoot, { withFileTypes: true }).filter((entry) => entry.isDirectory())) {
    for (const file of readdirSync(join(referenceRoot, group.name)).filter((name) => name.endsWith('.json')).sort()) {
      entries.push(JSON.parse(readFileSync(join(referenceRoot, group.name, file), 'utf8')));
    }
  }
  // Numbers in names compare as numbers: encryptUint8, encryptUint16, ... encryptUint256.
  return entries.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
}

export const kebab = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
export const groupOf = (id) => id.split('.')[0];
export const nameOf = (id) => id.split('.')[1];
export const lowerFirst = (name) => `${name.charAt(0).toLowerCase()}${name.slice(1)}`;
export const isType = (entry) => groupOf(entry.id) === 'types';

// The title of each group, from ../reference/groups.json: `sync forge-std-doc --check` holds the file complete.
const groupTitles = JSON.parse(readFileSync(join(referenceRoot, 'groups.json'), 'utf8'));
export function titleOf(group) {
  const title = groupTitles[group];
  if (typeof title !== 'string' || title.trim() === '') fail(`../reference/groups.json has no title for the group '${group}'.`);
  return title;
}

/**
 * The reference, read once: every entry, the types, the functions, the groups of functions of a contract in the
 * order of ../reference/groups.json (the order a reader meets them: encrypt, then decrypt), and the functions
 * attached to each type, which are listed under that type instead of in a group.
 */
export function readReference() {
  const entries = readEntries();
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const types = entries.filter(isType);
  const functions = entries.filter((entry) => !isType(entry));
  const typeByGroup = new Map(types.map((type) => [lowerFirst(type.api.name), type]));
  const attachedOf = (type) => functions.filter((fn) => groupOf(fn.id) === lowerFirst(type.api.name));
  const unordered = new Map();
  for (const fn of functions) {
    if (typeByGroup.has(groupOf(fn.id))) continue;
    unordered.set(groupOf(fn.id), [...(unordered.get(groupOf(fn.id)) ?? []), fn]);
  }
  const order = Object.keys(groupTitles);
  const groups = new Map([...unordered].sort(([a], [b]) => order.indexOf(a) - order.indexOf(b)));
  const { inherited, importedTypes } = readTestFhevm(byId);
  return { entries, byId, types, functions, typeByGroup, attachedOf, groups, order, inherited, importedTypes };
}

/**
 * What `TestFhevm` gives a test, read from the sources: the contracts it inherits, directly or not, whose members a
 * test calls with no import, and the documented types that an import of `TestFhevm.sol` brings into scope.
 */
function readTestFhevm(byId) {
  const sources = join(packageRoot, 'pkg/src');
  const parents = {};
  const walk = (folder) => {
    for (const name of readdirSync(folder)) {
      const path = join(folder, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith('.sol')) {
        for (const match of readFileSync(path, 'utf8').matchAll(/(?:abstract\s+)?contract\s+(\w+)\s+is\s+([\w\s,]+?)\s*\{/g)) {
          parents[match[1]] = match[2].split(',').map((parent) => parent.trim());
        }
      }
    }
  };
  if (existsSync(sources)) walk(sources);
  const inherited = new Set(['TestFhevm']);
  const visit = (contract) => {
    for (const parent of parents[contract] ?? []) {
      if (inherited.has(parent)) continue;
      inherited.add(parent);
      visit(parent);
    }
  };
  visit('TestFhevm');
  const testFhevm = join(sources, 'TestFhevm.sol');
  const imported = existsSync(testFhevm)
    ? [...readFileSync(testFhevm, 'utf8').matchAll(/^import\s*\{([^}]+)\}/gm)].flatMap((match) => match[1].split(',').map((name) => name.trim()))
    : [];
  const importedTypes = imported.filter((name) => byId.has(`types.${name}`)).map((name) => `types.${name}`);
  return { inherited, importedTypes };
}

////////////////////////////////////////////////////////////////////////////////
// What every output shares
////////////////////////////////////////////////////////////////////////////////

// The groups rendered as one page, one section per member, instead of one page per member: many short
// elements that a reader scans together. Each one maps to the opening of its page: Markdown paragraphs, and
// `{ path, region }` for a block of code quoted from a tested region, as the examples are. A paragraph links a
// page of ../docs/ as `docs:<page>`, which each output resolves.
const CLEARTEXT_EXAMPLES = 'test/examples/cleartextErrors';
export const singlePageGroups = new Map([
  [
    'cleartextErrors',
    [
      'The errors that a decryption, or a read of a value, reverts with on the cleartext stack, one section each. A test ' +
        'matches them through `ICleartextErrors`, which `@fhevm/forge/ICleartextErrors.sol` declares. Every error of the ' +
        'host contracts, the ones outside the public API included, is on ' +
        '[Errors of the host contracts](docs:reference/host-contract-errors.md).',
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

/**
 * The opening of the page of `TestFhevm`, the one paragraph of that page not read from the reference: what the
 * contract is. The rest of the page lists what a test gets from it, read from the reference and the sources.
 */
export const TEST_FHEVM_LEAD = [
  '`TestFhevm` is the base contract of an FHEVM test: a test contract inherits it instead of forge-std\'s `Test`, ' +
    'which `TestFhevm` inherits. Its constructor deploys the cleartext stack before Forge calls `setUp`, so a test starts ' +
    'on a ready stack. Through `TestFhevm`, a test calls the functions and reads the constants below with no other ' +
    'import, and its import of `TestFhevm.sol` also brings the types below into scope.',
];

/**
 * How a test reaches each group of the reference, which decides the layout of the API. `inheritedGroups`: the groups
 * whose functions a test inherits through `TestFhevm`, in their order, `TestFhevm`'s own group left out. `through`: for
 * each group whose functions a test calls on an inherited constant, as the functions of `IFhevm` on `fhevm`, that
 * constant. `hostOf`: for the group of such a constant, the group whose page holds it.
 */
export function apiLayout(reference) {
  const { entries, functions, inherited, order } = reference;
  const groupsByOrder = [...new Set(entries.map((entry) => groupOf(entry.id)))].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const isPlainFunction = (entry) => (entry.api.kind ?? 'function') === 'function';
  const inheritedGroups = groupsByOrder.filter(
    (group) => group !== 'testFhevm' && functions.some((fn) => groupOf(fn.id) === group && isPlainFunction(fn) && inherited.has(fn.api.contract)),
  );
  const through = new Map();
  const hostOf = new Map();
  for (const constant of functions.filter((entry) => entry.api.kind === 'constant' && inherited.has(entry.api.contract))) {
    const group = groupsByOrder.find((candidate) => functions.some((fn) => groupOf(fn.id) === candidate && fn.api.contract === constant.api.type));
    if (!group) continue;
    // The page of the group holds the constant, so its own group must hold nothing else.
    if (entries.some((entry) => groupOf(entry.id) === groupOf(constant.id) && entry.id !== constant.id)) {
      throw new Error(`the group of ${constant.id} holds other elements: the page of '${group}' can not take it alone.`);
    }
    through.set(group, constant);
    hostOf.set(groupOf(constant.id), group);
  }
  return { groupsByOrder, inheritedGroups, through, hostOf };
}

/**
 * The title of the errors of a group, in the Errors section of the reference. A group of errors only keeps its own
 * title; a group that also has functions puts its errors under the title here, on a page of their own. The titles are
 * here and not in groups.json, which holds one title per group.
 */
const ERROR_TITLES = new Map([
  ['acl', 'Access control errors'],
  ['encryptedInput', 'Encrypted input errors'],
  ['plaintexts', 'Decrypted value errors'],
]);
export const isError = (entry) => entry.api?.kind === 'error' && groupOf(entry.id) !== 'types';
/** Whether a group holds errors and other elements: its errors then go on a page of their own. */
export const hasMixedErrors = (members) => members.some(isError) && !members.every(isError);
export function errorTitleOf(group, members) {
  if (!hasMixedErrors(members)) return titleOf(group);
  const title = ERROR_TITLES.get(group);
  if (!title) fail(`the group '${group}' has errors and other elements: give its errors a title in ERROR_TITLES.`);
  return title;
}

/** The path a user imports a source by: `pkg/src/StdFhevmDecrypt.sol` → `@fhevm/forge/StdFhevmDecrypt.sol`. */
export function importPathOf(source) {
  if (!source.startsWith('pkg/src/')) throw new Error(`${source} is not under pkg/src/: a user cannot import it`);
  return `${packageName}/${source.slice('pkg/src/'.length)}`;
}

/** A Solidity type without its data location or array brackets: `TypedValue[] memory` → `TypedValue`. */
export const baseTypeOf = (type) => type.replace(/\s+(memory|calldata|storage)$/, '').replace(/(\[\d*\])+$/, '');

/** The lines between `// [!region <name>]` and `// [!endregion <name>]`, dedented. */
export function regionOf(path, region) {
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

export const reviewed = (entry) => entry.doc.reviewedApi === digestOf(entry.api);

// The same vector and value as the digest test of fhevm-npm (test/forge-std-doc.test.ts): if either copy of
// the digest changes alone, this stops the build instead of marking every page a draft, or none.
const DIGEST_VECTOR = { overloads: [{ returns: [], parameters: [{ type: 'uint8', description: 'ignored', name: 'x' }] }], name: 'fé' };
if (digestOf(DIGEST_VECTOR) !== 'sha256-McupDNtSEc/Fn8TReA0dyhEuyTzELNNZtCrf2thK7Kw=') {
  fail('The digest of this script no longer matches apiDigest of fhevm-npm: change both together.');
}

// The flags, from ../reference/flags.json: each one links to its section of the generated docs/reference/flags.md.
export const flagDefinitions = JSON.parse(readFileSync(join(referenceRoot, 'flags.json'), 'utf8'));

////////////////////////////////////////////////////////////////////////////////
// The renderer of one output
////////////////////////////////////////////////////////////////////////////////

/** The functions that render the pages of the reference, for the output that `flavor` describes. */
export function createRenderer(flavor, reference) {
  const { byId, functions } = reference;
  const { urlOf } = flavor;
  /** Reference Markdown into the output: `docs:` links become addresses, then the output escapes. */
  const md = (markdown) => flavor.escape(resolveDocsLinks(markdown, flavor.docsUrl));
  /** A table cell: one line, and no unescaped pipe. */
  const cell = (markdown) => md(markdown).replace(/\n+/g, ' ').replace(/\|/g, '\\|');

  /** A type in a table: linked to its page when the reference documents it. */
  const typeCell = (type) => {
    const documented = byId.get(`types.${baseTypeOf(type)}`);
    return documented ? `[\`${type}\`](${urlOf(documented.id)})` : `\`${type}\``;
  };

  /** The Flags section of a page: one line per flag of the element, linked to its definition. */
  function flagsSection(entry) {
    const flags = entry.doc.flags ?? [];
    if (flags.length === 0) return [];
    const page = flavor.docsUrl('reference/flags.md');
    return ['### Flags', '', ...flags.map((flag) => `- [\`${flag}\`](${page}#${flag}): ${md(flagDefinitions[flag]?.summary ?? '')}`), ''];
  }

  /**
   * One row per distinct value, in the order of the longest overload, the values it lacks first; with
   * several overloads, the overloads it belongs to. No name column when no value has a name, and `—` for
   * an unnamed value next to named ones. No Description column when no value has one.
   */
  function valueTable(header, overloads, pick) {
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
      lines.push(...flavor.codeBlock('solidity', example.path, code), '');
      if (test) {
        lines.push('```bash', `$ forge test --match-path ${example.path} --match-test '^${test}\\('`, '```', '');
      }
    }
    return lines;
  }

  /** The start of a page: its front matter, its title, and the draft note of a doc not reviewed. */
  function pageHead(entry) {
    const lines = ['---', `description: ${JSON.stringify(entry.doc.summary || entry.api.name)}`, '---', '', `## \`${entry.api.name}\``, ''];
    if (!reviewed(entry)) lines.push(...flavor.callout('note', 'Draft: this page was not reviewed against the current API yet.'), '');
    const { deprecated } = entry.doc;
    if (deprecated) {
      lines.push(
        ...flavor.callout(
          'warning',
          `Deprecated since ${deprecated.since}: use [\`${nameOf(deprecated.replacedBy)}\`](${urlOf(deprecated.replacedBy)}) instead. ` +
            'A deprecated element goes in the next minor version.',
        ),
        '',
      );
    }
    return lines;
  }

  /** A list of links to reference pages, each with the summary of its target. */
  function linkList(ids) {
    return ids.map((id) => {
      const summary = byId.get(id)?.doc.summary ?? '';
      return `- [\`${nameOf(id)}\`](${urlOf(id)})${summary ? ` - ${md(summary)}` : ''}`;
    });
  }

  /**
   * The end of every page: examples, gotchas, related pages, external links, and the source. A related page
   * in `listed`, already linked higher on the page, is left out; a Related section with nothing left is too.
   */
  function pageTail(entry, source, listed = new Set()) {
    const { doc } = entry;
    const lines = [];
    if (doc.examples.length > 0) lines.push('### Examples', '', ...examplesSection(doc.examples));

    if (doc.callouts.length > 0) {
      lines.push('### Gotchas', '');
      for (const callout of doc.callouts) lines.push(...flavor.callout(callout.kind, md(callout.markdown)), '');
    }

    const related = doc.related.filter((id) => !listed.has(id));
    if (related.length > 0) lines.push('### Related', '', ...linkList(related), '');

    if (doc.seeAlso.length > 0) {
      lines.push('### See Also', '');
      for (const link of doc.seeAlso) lines.push(`- [${md(link.title)}](${link.url})`);
      lines.push('');
    }

    lines.push(source, '');
    return lines;
  }

  function functionPage(fn, attachedTo) {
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

    if (doc.description) lines.push('### Description', '', md(doc.description), '');

    const parameters = valueTable('Parameter', api.overloads, (overload) => overload.parameters);
    if (parameters.length > 0) lines.push('### Parameters', '', ...parameters, '');

    const returns = valueTable('Return', api.overloads, (overload) => overload.returns);
    if (returns.length > 0) lines.push('### Returns', '', ...returns, '');

    lines.push(...pageTail(fn, `Source: \`${api.contract}\`, in \`${importPathOf(api.source)}\`.`));
    return `${lines.join('\n').trimEnd()}\n`;
  }

  /**
   * One struct or enum -> one page: its declaration, its public fields or values, the functions attached to
   * it, and the functions that build it or take it. A struct whose fields all start with `_` is opaque.
   */
  function typePage(type) {
    const { api, doc } = type;
    const attached = reference.attachedOf(type);
    const lines = pageHead(type);

    const body =
      api.kind === 'enum'
        ? api.members.map((member) => member.name).join(', ')
        : api.fields.length === 0
          ? '/* opaque */'
          : api.fields.map((field) => `${field.type} ${field.name};`).join(' ');
    lines.push('### Declaration', '', '```solidity', `${api.kind} ${api.name} { ${body} }`, '```', '', ...flagsSection(type));

    if (doc.description) lines.push('### Description', '', md(doc.description), '');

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
    if (builtBy.length > 0) lines.push('### Built by', '', ...linkList(builtBy), '');
    if (usedBy.length > 0) lines.push('### Used by', '', ...linkList(usedBy), '');

    // The functions above are generated from the API: Related never repeats them.
    const listed = new Set([...attached.map((fn) => fn.id), ...builtBy, ...usedBy]);
    lines.push(...pageTail(type, `Source: \`${importPathOf(api.source)}\`.`, listed));
    return `${lines.join('\n').trimEnd()}\n`;
  }

  /** One custom error -> one page: its declaration, its parameters, and its doc. */
  function errorPage(error) {
    const { api, doc } = error;
    const lines = pageHead(error);
    const list = api.parameters.map((value) => `${value.type}${value.name ? ` ${value.name}` : ''}`).join(', ');
    lines.push('### Declaration', '', '```solidity', `error ${api.name}(${list});`, '```', '', ...flagsSection(error));
    if (doc.description) lines.push('### Description', '', md(doc.description), '');
    if (api.parameters.length > 0) {
      lines.push('### Parameters', '', '| Parameter | Type | Description |', '| --- | --- | --- |');
      for (const value of api.parameters) lines.push(`| \`${value.name}\` | ${typeCell(value.type)} | ${cell(value.description)} |`);
      lines.push('');
    }
    lines.push(...pageTail(error, `Source: \`${api.contract}\`, in \`${importPathOf(api.source)}\`.`));
    return `${lines.join('\n').trimEnd()}\n`;
  }

  /** One constant -> one page: its declaration, with its value, and its doc. */
  function constantPage(constant) {
    const { api, doc } = constant;
    const lines = pageHead(constant);
    lines.push('### Declaration', '', '```solidity', `${api.type} constant ${api.name} = ${api.value};`, '```', '', ...flagsSection(constant));
    if (doc.description) lines.push('### Description', '', md(doc.description), '');
    lines.push(...pageTail(constant, `Source: \`${api.contract}\`, in \`${importPathOf(api.source)}\`.`));
    return `${lines.join('\n').trimEnd()}\n`;
  }

  /** The page of any entry, by its kind: a type, a function, an error or a constant. */
  function memberPage(entry) {
    if (isType(entry)) return typePage(entry);
    if (entry.api.kind === 'error') return errorPage(entry);
    if (entry.api.kind === 'constant') return constantPage(entry);
    return functionPage(entry, reference.typeByGroup.get(groupOf(entry.id)));
  }

  /** The opening of the page of a group of `singlePageGroups`, or nothing for another group. */
  function groupOpening(group) {
    return (singlePageGroups.get(group) ?? []).flatMap((part) =>
      typeof part === 'string' ? [md(part), ''] : [...flavor.codeBlock('solidity', part.path, regionOf(part.path, part.region)), ''],
    );
  }

  /**
   * The page of a group: one front matter and one title, the opening of the group, then the page of each member,
   * as a section.
   */
  function groupPage(group, members) {
    const sections = members.map((member) => memberPage(member).replace(/^---\n[\s\S]*?\n---\n\n/, ''));
    const lines = ['---', `description: ${JSON.stringify(titleOf(group))}`, '---', '', `# ${titleOf(group)}`, '', ...groupOpening(group)];
    return `${[...lines, ...sections].join('\n').trimEnd()}\n`;
  }

  /**
   * The overview of the reference: `intro` (lines), then one section per group of functions, then the types and
   * their functions.
   */
  function overviewPage(intro) {
    const { groups, types, attachedOf } = reference;
    const lines = ['---', 'description: "Every function of forge-fhevm-std, by group."', '---', '', '# Overview', '', ...intro];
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

  /**
   * The page of `TestFhevm`: what it is, how a test inherits it, then what a test gets from it: the functions and
   * constants of each contract it inherits, by group, the types its import brings, and the groups it does not bring,
   * with how a test reaches them. `flavor.groupPageUrl(group)` links a group as a whole.
   */
  function testFhevmPage() {
    const { inherited, importedTypes, attachedOf, types } = reference;
    const { groupsByOrder, inheritedGroups, through } = apiLayout(reference);
    const lines = ['---', 'description: "The base contract of an FHEVM test, and what it gives the test."', '---', '', '# `TestFhevm`', ''];
    for (const paragraph of TEST_FHEVM_LEAD) lines.push(md(paragraph), '');
    lines.push(
      '## Import',
      '',
      '```solidity',
      `import {TestFhevm} from "${packageName}/TestFhevm.sol";`,
      '',
      'contract MyTest is TestFhevm {',
      '    function setUp() public override {',
      '        super.setUp();',
      '    }',
      '}',
      '```',
      '',
    );

    /** A link to an element, by its name: the page lists names only, each element's own page says what it does. */
    const item = (entry) => `- [\`${entry.api.name}\`](${urlOf(entry.id)})`;
    lines.push('## Functions', '');
    for (const group of [...groupsByOrder.filter((group) => group === 'testFhevm'), ...inheritedGroups]) {
      const members = functions.filter((fn) => groupOf(fn.id) === group && (fn.api.kind ?? 'function') === 'function');
      lines.push(`### ${titleOf(group)}`, '', ...members.map(item), '');
    }

    // A constant that gives the test the functions of a group, as `fhevm`, links to the page that lists them.
    const constants = functions.filter((entry) => entry.api.kind === 'constant' && inherited.has(entry.api.contract));
    if (constants.length > 0) lines.push('## Constants', '', ...constants.map(item), '');

    if (importedTypes.length > 0) {
      lines.push('## Types', '', 'Brought into scope by the import of `TestFhevm.sol`.', '', ...importedTypes.map((id) => item(byId.get(id))), '');
    }

    // The groups that TestFhevm does not bring: the functions attached to a type, and the other libraries and interfaces.
    const reached = new Set(['testFhevm', ...inheritedGroups, ...constants.map((c) => groupOf(c.id)), ...through.keys()]);
    const others = groupsByOrder.filter((group) => group !== 'types' && !reached.has(group));
    if (others.length > 0) {
      lines.push('## Not inherited', '', 'These groups are not members of `TestFhevm`: a test reaches them another way.', '');
      for (const group of others) {
        const members = reference.entries.filter((entry) => groupOf(entry.id) === group);
        const contract = members[0].api.contract;
        const owner = types.find((type) => attachedOf(type).some((fn) => groupOf(fn.id) === group));
        const how = owner
          ? `called on a value of type [\`${owner.api.name}\`](${urlOf(owner.id)}), which \`${contract}\` extends`
          : `in \`${contract}\`, in \`${importPathOf(members[0].api.source)}\``;
        lines.push(`- [${titleOf(group)}](${flavor.groupPageUrl(group)}): ${how}.`);
      }
      lines.push('');
    }
    return `${lines.join('\n').trimEnd()}\n`;
  }

  /**
   * The page of the functions that a test calls on an inherited constant, as the functions of `IFhevm` on `fhevm`:
   * the constant, then the list of the functions, then the example of the constant.
   */
  function throughPage(group) {
    const constant = apiLayout(reference).through.get(group);
    const { api, doc } = constant;
    const members = functions.filter((fn) => groupOf(fn.id) === group && (fn.api.kind ?? 'function') === 'function');
    const lines = ['---', `description: ${JSON.stringify(doc.summary)}`, '---', '', `# \`${api.name}\``, ''];
    if (doc.description) lines.push(md(doc.description), '');
    lines.push(
      '## Declaration',
      '',
      '```solidity',
      `${api.type} constant ${api.name} = ${api.value};`,
      '```',
      '',
      `A member of \`TestFhevm\`, declared in \`${api.contract}\`. Its type, \`${api.type}\`, is declared in \`${importPathOf(members[0].api.source)}\`.`,
      '',
      '## Functions',
      '',
      ...members.map((fn) => `- [\`${api.name}.${fn.api.name}\`](${urlOf(fn.id)})`),
      '',
    );
    if (doc.examples.length > 0) lines.push(doc.examples.length === 1 ? '## Example' : '## Examples', '', ...examplesSection(doc.examples));
    return `${lines.join('\n').trimEnd()}\n`;
  }

  return { md, memberPage, groupPage, overviewPage, testFhevmPage, throughPage };
}
