import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { DOCS_DIRECTORY, DOCS_SKILLS_DIRECTORY } from './paths.ts';

/**
 * NR-103: a version on a page of a product is never written by hand. A hidden marker names the template of the code
 * block that follows the marker, and this module writes the block from the template:
 *
 *     <!-- generated: forge install fhevm-forge=zama-ai/fhevm-forge@v{{version}} -->
 *
 *     ```sh
 *     forge install fhevm-forge=zama-ai/fhevm-forge@v0.14.0
 *     ```
 *
 * The block stays in the page, so the page reads as plain Markdown; `--check` fails when a block differs from its
 * template. The variables are listed at `_variablesOf`.
 */

/** The products whose pages and published README may hold generated blocks. */
const DOC_PRODUCTS = ['foundry/forge-fhevm-std', 'hardhat/v3/plugin'] as const;

const MARKER_OPEN = /^([ \t]*)<!-- generated:(.*)$/;

type Marker = {
  /** The text of the template, without the indentation of the marker. */
  readonly template: string;
  /** The index of the last line of the marker. */
  readonly end: number;
};

/**
 * The marker that starts at `lines[index]`, or `undefined`. A marker holds its template on one line,
 * `<!-- generated: TEMPLATE -->`, or on the lines between `<!-- generated:` and a line `-->`, at the indentation of
 * the marker.
 */
function _markerAt(lines: readonly string[], index: number): Marker | undefined {
  const open = MARKER_OPEN.exec(lines[index] ?? '');
  if (open === null) return undefined;
  const indent = open[1] ?? '';
  const rest = (open[2] ?? '').trim();
  if (rest.endsWith('-->'))
    return {
      template: rest.slice(0, -'-->'.length).trim(),
      end: index,
    };
  const close = lines.findIndex((line: string, k: number) => k > index && line.trim() === '-->');
  if (close === -1) return undefined;
  const body = lines
    .slice(index + 1, close)
    .map((line: string) => (line.startsWith(indent) ? line.slice(indent.length) : line));
  return {
    template: body.join('\n'),
    end: close,
  };
}

/**
 * The index of the opening fence of the code block after a marker, and of the closing fence, or `undefined`.
 */
function _blockAfter(
  lines: readonly string[],
  markerEnd: number,
):
  | {
      readonly open: number;
      readonly close: number;
      readonly indent: string;
    }
  | undefined {
  let open = markerEnd + 1;
  while (open < lines.length && (lines[open] ?? '').trim() === '') open++;
  const fence = /^([ \t]*)(```+)(.*)$/.exec(lines[open] ?? '');
  if (fence === null) return undefined;
  const close = lines.findIndex((line: string, k: number) => k > open && line.trim() === fence[2]);
  return close === -1
    ? undefined
    : {
        open,
        close,
        indent: fence[1] ?? '',
      };
}

export type DocVersionsResult = {
  /** The pages that a write changed, or would change, relative to the workspace root, written with `/`. */
  readonly changed: readonly string[];
  readonly violations: readonly string[];
};

export function syncDocVersions(options: {
  readonly workspaceRoot: string;
  readonly check: boolean;
}): DocVersionsResult {
  const changed: string[] = [];
  const violations: string[] = [];
  for (const product of DOC_PRODUCTS) {
    const pages = _pagesOf(join(options.workspaceRoot, product));
    if (pages.length === 0) continue;
    const variables = _variablesOf(options.workspaceRoot, product);
    for (const file of pages) {
      const page = relative(options.workspaceRoot, file).split(sep).join('/');
      const before = readFileSync(file, 'utf8');
      const after = _renderPage(before, variables, (line: number, message: string) =>
        violations.push(`${page}:${line}: ${message}`),
      );
      if (after === before) continue;
      changed.push(page);
      if (options.check) {
        for (const line of _differingMarkers(before, after)) {
          violations.push(`${page}:${line}: the block differs from its template: run 'fhevm-npm sync doc-versions'`);
        }
      } else {
        writeFileSync(file, after);
      }
    }
  }
  return {
    changed,
    violations,
  };
}

/**
 * The variables of the templates of a product, each read from the file that the build or the CI reads for it:
 * - `version`: the version of the product's `pkg/package.json`;
 * - `solidity`: the floor of the `@fhevm/solidity` range of the product's `package.json`, as `0.13.4` for `^0.13.4`;
 * - `encryptedTypes`: the floor of the `encrypted-types` range of the same file, as `0.0.4`;
 * - `encryptedTypesTag`: the git tag of the encrypted-types repository that holds that npm version, as `v0.4.0`,
 *   read from `encrypted_types_ref` of `scripts/forge-consumer-test.sh`, the table that the forge install test uses;
 * - `forgeStd`: the `forge-std` version of the `[dependencies]` of the product's `foundry.toml`, as `1.11.0`;
 * - `solc`: the `solc_version` of the same file, as `0.8.24`.
 * A variable whose file holds no value is absent.
 */
function _variablesOf(workspaceRoot: string, product: string): Readonly<Record<string, string>> {
  const variables: Record<string, string> = { version: _productVersion(workspaceRoot, product) };
  const devManifest = join(workspaceRoot, product, 'package.json');
  if (existsSync(devManifest)) {
    const manifest = JSON.parse(readFileSync(devManifest, 'utf8')) as {
      readonly dependencies?: Readonly<Record<string, string>>;
      readonly devDependencies?: Readonly<Record<string, string>>;
    };
    const floorOf = (name: string): string | undefined => {
      const range = manifest.dependencies?.[name] ?? manifest.devDependencies?.[name];
      return range === undefined ? undefined : /^[~^]?(\d+\.\d+\.\d+)$/.exec(range)?.[1];
    };
    const solidity = floorOf('@fhevm/solidity');
    if (solidity !== undefined) variables.solidity = solidity;
    const encryptedTypes = floorOf('encrypted-types');
    if (encryptedTypes !== undefined) {
      variables.encryptedTypes = encryptedTypes;
      const tag = _encryptedTypesTag(workspaceRoot, encryptedTypes);
      if (tag !== undefined) variables.encryptedTypesTag = tag;
    }
  }
  const foundryToml = join(workspaceRoot, product, 'foundry.toml');
  if (existsSync(foundryToml)) {
    const toml = readFileSync(foundryToml, 'utf8');
    const forgeStd = /^forge-std = "(\d+\.\d+\.\d+)"$/m.exec(toml)?.[1];
    if (forgeStd !== undefined) variables.forgeStd = forgeStd;
    const solc = /^solc_version = "(\d+\.\d+\.\d+)"$/m.exec(toml)?.[1];
    if (solc !== undefined) variables.solc = solc;
  }
  return variables;
}

/**
 * The git tag of encrypted-types that holds an npm version, from the one table that the forge install test reads.
 */
function _encryptedTypesTag(workspaceRoot: string, npmVersion: string): string | undefined {
  const script = join(workspaceRoot, 'scripts', 'forge-consumer-test.sh');
  if (!existsSync(script)) return undefined;
  const table = /^encrypted_types_ref\(\) \{([\s\S]*?)^\}/m.exec(readFileSync(script, 'utf8'))?.[1] ?? '';
  for (const [, version, tag] of table.matchAll(/^\s*([\d.]+)\) echo (\S+) ;;$/gm)) {
    if (version === npmVersion) return tag;
  }
  return undefined;
}

function _productVersion(workspaceRoot: string, product: string): string {
  const manifest = JSON.parse(readFileSync(join(workspaceRoot, product, 'pkg', 'package.json'), 'utf8')) as {
    readonly version?: unknown;
  };
  if (typeof manifest.version !== 'string') throw new Error(`${product}/pkg/package.json has no version`);
  return manifest.version;
}

/**
 * The published README of a product, and every `.md` file of its docs folder outside `skills/`, sorted.
 */
function _pagesOf(product: string): readonly string[] {
  const docs = join(product, DOCS_DIRECTORY);
  const pages = [join(product, 'pkg', 'README.md')].filter((file: string) => existsSync(file));
  const walk = (folder: string): void => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) {
        if (!(folder === docs && entry.name === DOCS_SKILLS_DIRECTORY)) walk(path);
      } else if (entry.name.endsWith('.md')) {
        pages.push(path);
      }
    }
  };
  if (existsSync(docs)) walk(docs);
  return pages.sort();
}

/**
 * The page with each generated block written from its template. A marker is one line; the next non-empty line opens
 * the fenced block, whose body the template replaces, at the indentation of the fence.
 */
function _renderPage(
  text: string,
  variables: Readonly<Record<string, string>>,
  fail: (line: number, message: string) => void,
): string {
  const lines = text.split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const marker = _markerAt(lines, i);
    if (marker === undefined) {
      out.push(lines[i] ?? '');
      continue;
    }
    const start = i + 1;
    out.push(...lines.slice(i, marker.end + 1));
    // `as boolean`: the compiler does not see that the callback below changes it.
    let unknown = false as boolean;
    const rendered = marker.template.replace(/\{\{(\w+)\}\}/g, (whole: string, name: string) => {
      const value = variables[name];
      if (value === undefined) {
        unknown = true;
        const known = Object.keys(variables)
          .map((key: string) => `{{${key}}}`)
          .join(', ');
        fail(start, `unknown variable ${whole}: the variables are ${known}`);
        return whole;
      }
      return value;
    });
    i = marker.end;
    // A template that names an unknown variable leaves its block as the block is: one finding, not two.
    if (unknown) continue;
    const block = _blockAfter(lines, marker.end);
    if (block === undefined) {
      fail(start, 'no code block follows the marker');
      continue;
    }
    out.push(...lines.slice(marker.end + 1, block.open + 1));
    out.push(...rendered.split('\n').map((body: string) => (body === '' ? '' : `${block.indent}${body}`)));
    out.push(lines[block.close] ?? '');
    i = block.close;
  }
  return out.join('\n');
}

type VersionBlock = {
  readonly line: number;
  readonly body: string;
};

/**
 * The line numbers of the markers whose block changed between two renderings of the same page.
 */
function _differingMarkers(before: string, after: string): readonly number[] {
  const blocks = (text: string): VersionBlock[] => {
    const lines = text.split('\n');
    const found: VersionBlock[] = [];
    for (let i = 0; i < lines.length; i++) {
      const marker = _markerAt(lines, i);
      if (marker === undefined) continue;
      const block = _blockAfter(lines, marker.end);
      found.push({
        line: i + 1,
        body: block === undefined ? '' : lines.slice(block.open, block.close + 1).join('\n'),
      });
      i = marker.end;
    }
    return found;
  };
  const was = blocks(before);
  const now = blocks(after);
  return was
    .filter((block: VersionBlock, index: number) => block.body !== now[index]?.body)
    .map((block: VersionBlock) => block.line);
}
