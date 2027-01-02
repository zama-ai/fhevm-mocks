// Finds the code that a comment points to, `<file>#<name>`, and gives its fingerprint.
//
// It names nothing of this repository: the root, the version of solc and the short names of paths are parameters.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, basename, join, posix, sep } from 'node:path';

import ts from 'typescript';

import { shellBlocks } from './shell-targets.mjs';
import { COMMENT_OR_STRING } from './solidity-comments.mjs';

/** Calls that run a test. `it.skip` is not one: a test that never runs proves nothing. */
const TEST_CALLS = new Set(['it', 'test', 'describe', 'suite']);

/** A test or a suite that is skipped: nothing inside it runs. */
const SKIPPED_CALL = /^(?:it|test|describe|suite|context)\.(?:skip|todo)\b|^x(?:it|test|describe|context)$/;

const DEPENDENCY = /^((?:@[^/@\s]+\/)?[^/@\s]+)@([^/\s]+)\/(.+)$/;

/** The leaves of a syntax tree: spaces and comments are not among them. */
function tokensOfTypeScript(node, file) {
  const children = node.getChildren(file).filter(({ kind }) => kind !== ts.SyntaxKind.JSDoc);
  if (children.length > 0) return children.flatMap((child) => tokensOfTypeScript(child, file));
  const text = node.getText(file);
  return text === '' ? [] : [text];
}

const nameOf = (node, file) =>
  node.name === undefined
    ? undefined
    : ts.isStringLiteralLike(node.name) || ts.isNumericLiteral(node.name)
      ? node.name.text
      : node.name.getText(file);

function typeScriptDeclarations(path, source) {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const found = [];
  const add = (name, node) => found.push({ name, signature: name, tokens: tokensOfTypeScript(node, file) });
  const addMembers = (name, members) => {
    for (const member of members ?? []) {
      const own = ts.isConstructorDeclaration(member) ? 'constructor' : nameOf(member, file);
      if (own !== undefined) add(`${name}.${own}`, member);
    }
  };

  for (const statement of file.statements) {
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name)) continue;
        add(declaration.name.text, declaration);
        let value = declaration.initializer;
        while (value !== undefined && (ts.isAsExpression(value) || ts.isSatisfiesExpression(value)))
          value = value.expression;
        if (value !== undefined && ts.isObjectLiteralExpression(value))
          addMembers(declaration.name.text, value.properties);
      }
    } else if (ts.isExportAssignment(statement)) {
      add('default', statement);
    } else {
      const name = nameOf(statement, file);
      if (name === undefined) continue;
      add(name, statement);
      if (ts.isTypeAliasDeclaration(statement) && ts.isTypeLiteralNode(statement.type))
        addMembers(name, statement.type.members);
      else addMembers(name, /** @type {any} */ (statement).members);
    }
  }

  /** `it('title', { skip: true }, ...)`, as Node writes it. */
  const hasSkipOption = ({ arguments: given }) =>
    given.some(
      (argument) =>
        ts.isObjectLiteralExpression(argument) &&
        argument.properties.some(
          (property) =>
            ts.isPropertyAssignment(property) &&
            /^(?:skip|todo)$/.test(nameOf(property, file)) &&
            (property.initializer.kind === ts.SyntaxKind.TrueKeyword || ts.isStringLiteralLike(property.initializer)),
        ),
    );
  const findTests = (node) => {
    if (ts.isCallExpression(node)) {
      const called = node.expression.getText(file);
      if (SKIPPED_CALL.test(called) || (TEST_CALLS.has(called) && hasSkipOption(node))) return;
    }
    if (ts.isCallExpression(node) && TEST_CALLS.has(node.expression.getText(file))) {
      const [title] = node.arguments;
      if (title !== undefined && ts.isStringLiteralLike(title)) {
        const name = `"${title.text}"`;
        // Two tests can have one title, so each gets its place: they must not be merged as overloads are.
        found.push({ name, signature: `${name} (at ${node.getStart(file)})`, tokens: tokensOfTypeScript(node, file) });
      }
    }
    ts.forEachChild(node, findTests);
  };
  findTests(file);

  // The overloads of a function, or a getter and its setter: one name, one target.
  const bySignature = new Map();
  for (const { name, signature, tokens } of found) {
    const first = bySignature.get(signature);
    if (first === undefined) bySignature.set(signature, { name, signature, tokens });
    else first.tokens.push(...tokens);
  }
  return [...bySignature.values()];
}

const SOLIDITY_TOKEN = new RegExp(String.raw`${COMMENT_OR_STRING.source}|[\w$]+|[^\s\w$]`, 'g');

/** Loaded on demand: a repository without Solidity does not have that folder. */
const solidityDeclarations = (source, solc) =>
  createRequire(import.meta.url)('../solidity-lint/parse.mts').solidityDeclarations(source, solc);

const tokensOfSolidity = (text) => (text.match(SOLIDITY_TOKEN) ?? []).filter((token) => !/^\/[/*]/.test(token));

/** The lines of a block without its comments, its empty lines and the indentation that all of them share. */
function tokensOfLines(lines) {
  const code = lines.filter((line) => line.trim() !== '' && !/^\s*#/.test(line));
  const indent = Math.min(...code.map((line) => line.search(/\S/)));
  return code.map((line) => line.slice(indent).trimEnd());
}

function makefileDeclarations(source) {
  const lines = source.split(/\r?\n/);
  return lines.flatMap((line, index) => {
    const variable = /^(?:export\s+)?([\w.-]+)\s*(?::{0,3}|[?+!])=/.exec(line);
    const names =
      variable === null ? /^([^\s#:=][^#:=]*):(?!=)/.exec(line)?.[1]?.trim().split(/\s+/) : [variable[1] ?? ''];
    if (names === undefined) return [];
    // The names and the prerequisites can take several lines.
    let last = index;
    while (lines[last]?.endsWith('\\') && last + 1 < lines.length) last += 1;
    let end = last + 1;
    // A comment or a conditional does not close a recipe, even in the first column.
    while (end < lines.length && /^\t|^\s*$|^\s*(?:#|(?:ifn?eq|ifn?def|else|endif)\b)/.test(lines[end])) end += 1;
    const tokens = tokensOfLines(lines.slice(index, end));
    return names
      .filter((name) => !name.startsWith('.'))
      .map((name) => ({ name, signature: `${name} (line ${index + 1})`, tokens }));
  });
}

/** Each key with the keys that hold it, as `jobs.publish`. */
function yamlDeclarations(source) {
  const lines = source.split(/\r?\n/);
  const parents = [];
  let textIndent;
  return lines.flatMap((line, index) => {
    if (line.trim() === '' || /^\s*#/.test(line)) return [];
    const indent = line.search(/\S/);
    // Inside `run: |`, a line such as `echo: x` is text.
    if (textIndent !== undefined && indent > textIndent) return [];
    textIndent = /[:-]\s+[|>][-+\d]*\s*(?:#.*)?$/.test(line) ? indent : undefined;
    while (parents.length > 0 && parents.at(-1).indent >= indent) parents.pop();
    const key = /^\s*(?:"([^"]+)"|'([^']+)'|([\w.$/-][\w .$/-]*?))\s*:(?:\s|$)/.exec(line);
    if (key === null) {
      // The keys of a list item have no name of their own: nothing tells two items apart.
      parents.push({ indent, name: undefined });
      return [];
    }
    parents.push({ indent, name: key[1] ?? key[2] ?? key[3] });
    if (parents.some(({ name }) => name === undefined)) return [];
    const name = parents.map((parent) => parent.name).join('.');
    let end = index + 1;
    // A comment closes no block, and the items of a list can be in the same column as its key.
    const isInside = (text) =>
      /^\s*(?:#|$)/.test(text) ||
      text.search(/\S/) > indent ||
      (text.search(/\S/) === indent && /^\s*-(?:\s|$)/.test(text));
    while (end < lines.length && isInside(lines[end])) end += 1;
    const tokens = tokensOfLines(lines.slice(index, end));
    return [{ name, signature: `${name} (line ${index + 1})`, tokens }];
  });
}

const shellDeclarations = (source) => {
  const lines = source.split(/\r?\n/);
  return shellBlocks(lines).map(({ name, index, end }) => ({
    name,
    signature: `${name} (line ${index + 1})`,
    tokens: end === undefined ? undefined : tokensOfLines(lines.slice(index, end)),
  }));
};

function readerOf(path) {
  if (/\.[cm]?[jt]sx?$/.test(path)) return typeScriptDeclarations;
  if (extname(path) === '.sol')
    return (_path, source, { solc }) =>
      solidityDeclarations(source, solc).map(({ name, signature, text }) => ({
        name,
        signature,
        tokens: tokensOfSolidity(text),
      }));
  if (/\.ya?ml$/.test(path)) return (_path, source) => yamlDeclarations(source);
  if (/\.(?:sh|bash)$/.test(path)) return (_path, source) => shellDeclarations(source);
  if (/^(?:GNUm|M|m)akefile$|\.mk$/.test(basename(path))) return (_path, source) => makefileDeclarations(source);
  return undefined;
}

// By content, not by path: an editor keeps this process alive while the files change.
const declarationsBySource = new Map();

function declarationsOf(path, options) {
  const source = readFileSync(path, 'utf8');
  const key = `${options.solc}\0${path}\0${source}`;
  let declarations = declarationsBySource.get(key);
  if (declarations === undefined) {
    // The caller has checked that this kind of file has a reader.
    const read = /** @type {any} */ (readerOf(path));
    declarations = read(path, source, options);
    declarationsBySource.set(key, declarations);
  }
  return declarations;
}

const fingerprintOf = (tokens) => createHash('sha256').update(JSON.stringify(tokens)).digest('hex').slice(0, 8);

/**
 * The folder and the version of an installed dependency, in the closest folder that has it: `node_modules/<name>` for
 * npm, `dependencies/<name>-<version>` for Soldeer, where several versions can be side by side.
 */
function findDependency(name, version, from) {
  for (let folder = dirname(from); ; folder = dirname(folder)) {
    const npm = join(folder, 'node_modules', name);
    if (existsSync(join(npm, 'package.json'))) {
      const { version: installed } = JSON.parse(readFileSync(join(npm, 'package.json'), 'utf8'));
      // A package of the same repository, or one that is linked: its version stays when its code changes.
      return { folder: npm, installed, isLinked: !realpathSync(npm).split(sep).includes('node_modules') };
    }

    const soldeer = join(folder, 'dependencies');
    const versions = (existsSync(soldeer) ? readdirSync(soldeer) : [])
      .filter((entry) => entry.startsWith(`${name}-`) && /^\d/.test(entry.slice(name.length + 1)))
      .map((entry) => entry.slice(name.length + 1));
    if (versions.length > 0) {
      const installed = versions.includes(version) ? version : versions.join(', ');
      return { folder: join(soldeer, `${name}-${installed}`), installed };
    }
    if (dirname(folder) === folder) return undefined;
  }
}

/**
 * Finds `<path>#<name>`. Gives `{ fingerprint }`, or `{ problem, data }` with the name of a message.
 *
 * The code of a dependency has no fingerprint: its version already says that it did not change.
 */
export function resolveTarget({ path, name, from, root, solc, pathAliases }) {
  let file;
  const dependency = DEPENDENCY.exec(path);
  if (dependency !== null) {
    const [, packageName, version, inPackage = ''] = dependency;
    const found = findDependency(packageName, version, from);
    if (found === undefined) return { problem: 'notInstalled', data: { name: packageName } };
    const { folder, installed, isLinked } = found;
    if (isLinked) return { problem: 'linkedPackage', data: { name: packageName } };
    if (installed !== version) return { problem: 'version', data: { name: packageName, version, installed } };
    file = join(folder, inPackage);
  } else {
    const real = Object.entries(pathAliases).reduce((text, [alias, value]) => text.replaceAll(alias, value), path);
    if (posix.isAbsolute(real) || posix.normalize(real) !== real || real.startsWith('..'))
      return { problem: 'notFromRoot', data: { path } };
    file = join(root, real);
  }

  if (!existsSync(file) || !statSync(file).isFile()) return { problem: 'noFile', data: { path } };
  if (readerOf(file) === undefined) return { problem: 'noReader', data: { path } };

  let declarations;
  try {
    declarations = declarationsOf(file, { solc });
  } catch (error) {
    return { problem: 'unreadable', data: { path, reason: error.message } };
  }
  const exact = declarations.filter(({ signature }) => signature === name);
  const matches = exact.length > 0 ? exact : declarations.filter((declaration) => declaration.name === name);
  if (matches.length > 1)
    return { problem: 'ambiguous', data: { path, name, names: matches.map(({ signature }) => signature).join(', ') } };
  if (matches.length === 0) {
    const members = declarations.filter((declaration) => declaration.name.endsWith(`.${name}`));
    const hint = members.length === 0 ? '' : ` Did you mean ${members.map((member) => member.name).join(' or ')}?`;
    return { problem: 'noName', data: { path, name, hint } };
  }
  if (matches[0].tokens === undefined)
    return { problem: 'unreadable', data: { path, reason: `the end of '${name}' was not found.` } };
  return { fingerprint: dependency === null ? fingerprintOf(matches[0].tokens) : undefined };
}
