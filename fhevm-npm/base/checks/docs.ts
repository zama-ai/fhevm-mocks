import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join, posix, relative, sep } from 'node:path';

import type { NpmManifest } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';
import { DOCS_DIRECTORY, DOCS_SKILLS_DIRECTORY } from '../paths.ts';

/** The sections of the pages of a product, in their order (NR-99). A section with no page is left out. */
export const DOC_SECTIONS = [
  'Introduction',
  'Tutorial',
  'Guides',
  'Concepts',
  'Reference',
  'Troubleshooting',
  'Migration',
] as const;

/** The table of contents of the pages, at the root of a docs folder (NR-99). */
export const DOCS_SUMMARY = 'SUMMARY.md';

/** The map of each page to its page in zama-ai/fhevm, at the root of a docs folder (NR-106). */
export const DOCS_EXPORT_MAP = 'export-map.json';

/** The public site of the protocol docs: every page of the `outside` table of a map is on this site. */
const PROTOCOL_DOCS_SITE = 'https://docs.zama.org/';

const PROBE = join(import.meta.dirname, 'docs-tool-probe.ts');
const SCAN_EXCLUSIONS = new Set(['.git', 'node_modules', 'dependencies', 'out', 'cache', 'broadcast', 'tarballs']);

export type ToolReads = { readonly file: string; readonly prettier: boolean; readonly eslint: boolean };

/** The part of the `api` block of an element of the reference that the check reads; a function has no `kind`. */
export type ReferenceApi = {
  readonly kind?: string;
  readonly contract?: string;
  readonly type?: string;
};

/** What the check asks of the outside world, injectable so the tests need neither git, Prettier nor ESLint. */
export type DocsTools = {
  /** Every folder named `docs`, relative to the workspace root, written with `/`. */
  readonly findDocsFolders: (workspaceRoot: string) => readonly string[];
  /** Every file under `docsFolder`, relative to `packageFolder`. */
  readonly listFiles: (workspaceRoot: string, packageFolder: string, docsFolder: string) => readonly string[];
  readonly isDirectory: (path: string) => boolean;
  readonly gitIgnores: (workspaceRoot: string, path: string) => boolean;
  /** Whether Prettier and ESLint, run from `packageFolder`, read each file. */
  readonly toolReads: (packageFolder: string, files: readonly string[]) => readonly ToolReads[];
  /** The text of a file, from its absolute path. */
  readonly readFile: (path: string) => string;
  /** The groups of the reference of a package, the folders of `<package>/reference/`; none without a reference. */
  readonly listReferenceGroups: (workspaceRoot: string, packageFolder: string) => readonly string[];
  /** The `api` block of each element of a group of the reference of a package. */
  readonly readReferenceGroup: (workspaceRoot: string, packageFolder: string, group: string) => readonly ReferenceApi[];
};

export type DocsInspection = {
  readonly checkedPaths: readonly string[];
  readonly violations: readonly Violation[];
};

export function inspectDocs(
  workspaceRoot: string,
  manifest: NpmManifest,
  tools: DocsTools = defaultTools,
): DocsInspection {
  const packageFolders = publishedPackageFolders(manifest);
  const checkedPaths: string[] = [];
  const violations: Violation[] = [];
  const fail = (path: string, message: string): void => {
    violations.push({ rule: 'R-09', packageKey: `./${path}`, message });
  };

  for (const docsFolder of tools.findDocsFolders(workspaceRoot)) {
    checkedPaths.push(docsFolder);
    const packageFolder = dirname(docsFolder);
    if (!packageFolders.has(packageFolder)) {
      fail(
        docsFolder,
        `a docs folder lives only at the root of a package, next to its published pkg/ (${[...packageFolders].sort().join(', ')})`,
      );
      continue;
    }
    if (!tools.isDirectory(join(workspaceRoot, docsFolder, DOCS_SKILLS_DIRECTORY))) {
      fail(docsFolder, `it has no ${DOCS_SKILLS_DIRECTORY}/ folder`);
    }
    if (tools.gitIgnores(workspaceRoot, docsFolder)) {
      fail(docsFolder, 'git ignores it, and a docs folder is committed');
    }
    const files = tools.listFiles(workspaceRoot, packageFolder, docsFolder);
    violations.push(...inspectPages(workspaceRoot, packageFolder, files, tools.readFile));
    violations.push(...inspectExportMap(workspaceRoot, packageFolder, files, tools));
    if (files.length === 0) continue;
    for (const reads of tools.toolReads(join(workspaceRoot, packageFolder), files)) {
      if (reads.prettier)
        fail(`${packageFolder}/${reads.file}`, 'Prettier reads it: add docs/ to the .prettierignore of the package');
      if (reads.eslint)
        fail(`${packageFolder}/${reads.file}`, 'ESLint reads it: docs/** must stay in the ignores of eslint.base.mjs');
    }
  }
  return { checkedPaths, violations };
}

/**
 * NR-99: the pages of a docs folder, every .md file outside skills/, are those that SUMMARY.md lists, each once,
 * under the headings of the sections of NR-99, in their order. A docs folder with no page has nothing to check.
 * `files` are relative to the package folder, as `docs/index.md`.
 */
function inspectPages(
  workspaceRoot: string,
  packageFolder: string,
  files: readonly string[],
  readFile: (path: string) => string,
): Violation[] {
  const violations: Violation[] = [];
  const fail = (path: string, message: string): void => {
    violations.push({ rule: 'NR-99', packageKey: `./${packageFolder}/${path}`, message });
  };
  const docs = `${DOCS_DIRECTORY}/`;
  const isPage = (file: string) => file.endsWith('.md') && !file.startsWith(`${docs}${DOCS_SKILLS_DIRECTORY}/`);
  const pages = files.filter((file) => file.startsWith(docs) && isPage(file)).map((file) => file.slice(docs.length));
  if (pages.length === 0) return violations;
  if (!pages.includes(DOCS_SUMMARY)) {
    fail(DOCS_DIRECTORY, `it has pages but no ${DOCS_SUMMARY}`);
    return violations;
  }

  const summary = `${DOCS_DIRECTORY}/${DOCS_SUMMARY}`;
  const listed = new Set<string>();
  let lastSection = -1;
  const seenSections = new Set<string>();
  readFile(join(workspaceRoot, packageFolder, summary))
    .split('\n')
    .forEach((line, index) => {
      const at = (message: string) => fail(summary, `${index + 1}: ${message}`);
      const heading = /^## (.+)$/.exec(line)?.[1]?.trim();
      if (heading !== undefined) {
        const order = (DOC_SECTIONS as readonly string[]).indexOf(heading);
        if (order === -1) at(`${heading} is not a section of NR-99`);
        else if (seenSections.has(heading)) at(`the section ${heading} comes twice`);
        else if (order < lastSection) {
          at(`the section ${heading} comes after ${DOC_SECTIONS[lastSection]}, against the order of NR-99`);
        }
        if (order !== -1) seenSections.add(heading);
        lastSection = Math.max(lastSection, order);
        return;
      }
      for (const [, target] of line.matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)) {
        if (target === undefined || !target.endsWith('.md') || /^[a-z]+:/i.test(target)) continue;
        const page = posix.normalize(target);
        if (seenSections.size === 0) at(`${page} is listed before the first section heading`);
        if (page.startsWith('../') || page === DOCS_SUMMARY) at(`${page} is not a page of the docs folder`);
        else if (page.startsWith(`${DOCS_SKILLS_DIRECTORY}/`)) {
          at(`${page} is not a page: ${DOCS_SKILLS_DIRECTORY}/ holds no page`);
        } else if (listed.has(page)) at(`${page} is listed twice`);
        else if (!pages.includes(page)) at(`${page} does not exist`);
        listed.add(page);
      }
    });

  for (const page of pages) {
    if (page !== DOCS_SUMMARY && !listed.has(page))
      fail(`${DOCS_DIRECTORY}/${page}`, `${DOCS_SUMMARY} does not list it`);
  }
  return violations;
}

/** The pages of a docs folder, relative to the folder: every `.md` file outside `skills/`, SUMMARY.md included. */
function pagesOf(files: readonly string[]): readonly string[] {
  const docs = `${DOCS_DIRECTORY}/`;
  return files
    .filter((file) => file.startsWith(docs) && file.endsWith('.md'))
    .map((file) => file.slice(docs.length))
    .filter((page) => !page.startsWith(`${DOCS_SKILLS_DIRECTORY}/`));
}

type ExportMap = {
  readonly target?: unknown;
  readonly root?: unknown;
  readonly pages?: unknown;
  readonly reference?: unknown;
  readonly referenceOverview?: unknown;
  readonly outside?: unknown;
};

const isStringRecord = (value: unknown): value is Readonly<Record<string, string>> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value).every((entry) => typeof entry === 'string');

/** A target is a page of the space: a relative `.md` path that stays inside the folder of the space. */
const isSpacePath = (path: string): boolean =>
  path.endsWith('.md') && !path.startsWith('/') && !posix.normalize(path).startsWith('..');

/**
 * NR-106: every page of a docs folder, SUMMARY.md aside, has one target page in zama-ai/fhevm, and so has every group
 * of the reference of the product. Every target lands under `root`, the one folder of the space that holds the whole
 * doc of the product: a link to anything else is a relative path of the target tree, computed by the export. No two sources share a target. The `outside` table names the pages that only
 * zama-ai/fhevm has, by their file in the docs of zama-ai/fhevm, with their public URL.
 */
function inspectExportMap(
  workspaceRoot: string,
  packageFolder: string,
  files: readonly string[],
  tools: DocsTools,
): Violation[] {
  const violations: Violation[] = [];
  const fail = (path: string, message: string): void => {
    violations.push({ rule: 'NR-106', packageKey: `./${packageFolder}/${path}`, message });
  };
  const pages = pagesOf(files);
  if (pages.length === 0) return violations;
  const mapFile = `${DOCS_DIRECTORY}/${DOCS_EXPORT_MAP}`;
  if (!files.includes(mapFile)) {
    fail(DOCS_DIRECTORY, `it has pages but no ${DOCS_EXPORT_MAP}`);
    return violations;
  }

  let map: ExportMap;
  try {
    map = JSON.parse(tools.readFile(join(workspaceRoot, packageFolder, mapFile))) as ExportMap;
  } catch (error) {
    fail(mapFile, `${DOCS_EXPORT_MAP} is not JSON: ${(error as Error).message}`);
    return violations;
  }
  const atMap = (message: string) => fail(mapFile, message);
  if (typeof map.target !== 'string' || map.target === '') {
    atMap('target: the folder of the space in zama-ai/fhevm, as docs/solidity-guides, is missing');
  }
  const root = typeof map.root === 'string' && /^[a-z0-9-]+$/.test(map.root) ? map.root : undefined;
  if (root === undefined) {
    atMap('root: the folder of the space that holds the whole doc of the product, as foundry, is missing');
  }
  const mapped = isStringRecord(map.pages) ? map.pages : {};
  if (!isStringRecord(map.pages)) atMap('pages: an object from each page to its target');
  const reference = map.reference === undefined ? {} : isStringRecord(map.reference) ? map.reference : {};
  if (map.reference !== undefined && !isStringRecord(map.reference))
    atMap('reference: an object from each group to its target');
  const outside = isStringRecord(map.outside) ? map.outside : {};
  if (!isStringRecord(map.outside)) atMap('outside: an object from each file of zama-ai/fhevm to its public URL');

  const sourceOf = new Map<string, string>();
  const claim = (field: string, source: string, target: string): void => {
    if (!isSpacePath(target)) {
      atMap(`${field}: ${target} is not a relative .md path inside the space`);
      return;
    }
    if (root !== undefined && !target.startsWith(`${root}/`)) {
      atMap(`${field}: ${target} is outside the root ${root}/`);
      return;
    }
    const other = sourceOf.get(target);
    if (other === undefined) sourceOf.set(target, source);
    else atMap(`${target} is the target of ${other} and ${source}`);
  };

  for (const [page, target] of Object.entries(mapped)) {
    if (!pages.includes(page) || page === DOCS_SUMMARY) atMap(`pages: ${page} is not a page of the docs folder`);
    claim('pages', page, target);
  }
  // A group of one constant shares the page of the group whose functions its type declares, as `fhevm` and the
  // functions of `IFhevm`: the page of the functions opens on the constant that a test calls them on.
  const groups = tools.listReferenceGroups(workspaceRoot, packageFolder);
  const hostOf = constantHosts(groups, (group) => tools.readReferenceGroup(workspaceRoot, packageFolder, group));
  for (const [group, target] of Object.entries(reference)) {
    const host = hostOf.get(group);
    if (host !== undefined && reference[host] === target) continue;
    claim('reference', `the group ${group}`, target);
  }
  if (typeof map.referenceOverview === 'string') claim('referenceOverview', 'the overview', map.referenceOverview);
  for (const [file, url] of Object.entries(outside)) {
    if (!/^[a-z0-9-]+\/.+\.md$/.test(file)) atMap(`outside: ${file} is not <space>/<file>.md`);
    if (!url.startsWith(PROTOCOL_DOCS_SITE)) atMap(`outside: ${url} is not a page of ${PROTOCOL_DOCS_SITE}`);
  }

  for (const page of pages) {
    if (page !== DOCS_SUMMARY && mapped[page] === undefined) {
      fail(`${DOCS_DIRECTORY}/${page}`, `${DOCS_EXPORT_MAP} gives it no target`);
    }
  }
  for (const group of groups) {
    if (reference[group] === undefined) atMap(`reference: the group ${group} has no target`);
  }
  return violations;
}

/**
 * For each group of one constant, the group whose functions the type of the constant declares, as `fhevm` for the
 * group of the constant `fhevm`, of type `IFhevm`. A group of one constant whose type declares no group has none.
 */
function constantHosts(
  groups: readonly string[],
  apisOf: (group: string) => readonly ReferenceApi[],
): ReadonlyMap<string, string> {
  const apis = new Map(groups.map((group) => [group, apisOf(group)]));
  const hosts = new Map<string, string>();
  for (const [group, list] of apis) {
    const constant = list.length === 1 && list[0]?.kind === 'constant' ? list[0] : undefined;
    if (constant?.type === undefined) continue;
    const host = groups.find(
      (other) =>
        other !== group &&
        (apis.get(other) ?? []).some(
          (api) => (api.kind ?? 'function') === 'function' && api.contract === constant.type,
        ),
    );
    if (host !== undefined) hosts.set(group, host);
  }
  return hosts;
}

/** The folders that hold a published `pkg/`, as `hardhat/v3/plugin`. */
function publishedPackageFolders(manifest: NpmManifest): ReadonlySet<string> {
  const folders = new Set<string>();
  for (const [key, entry] of Object.entries(manifest.packages)) {
    if (entry.kind !== 'published') continue;
    const path = key.replace(/^\.\//, '');
    folders.add(basename(path) === 'pkg' ? dirname(path) : path);
  }
  return folders;
}

const defaultTools: DocsTools = {
  findDocsFolders(workspaceRoot) {
    const found: string[] = [];
    const walk = (folder: string): void => {
      for (const entry of readdirSync(folder, { withFileTypes: true })) {
        if (!entry.isDirectory() || SCAN_EXCLUSIONS.has(entry.name)) continue;
        const path = join(folder, entry.name);
        if (entry.name === DOCS_DIRECTORY) found.push(relative(workspaceRoot, path).split(sep).join('/'));
        else walk(path);
      }
    };
    walk(workspaceRoot);
    return found.sort();
  },
  listFiles(workspaceRoot, packageFolder, docsFolder) {
    const files: string[] = [];
    const walk = (folder: string): void => {
      for (const entry of readdirSync(folder, { withFileTypes: true })) {
        const path = join(folder, entry.name);
        if (entry.isDirectory()) walk(path);
        else files.push(relative(join(workspaceRoot, packageFolder), path).split(sep).join('/'));
      }
    };
    walk(join(workspaceRoot, docsFolder));
    return files.sort();
  },
  isDirectory(path) {
    return existsSync(path) && statSync(path).isDirectory();
  },
  gitIgnores(workspaceRoot, path) {
    try {
      execFileSync('git', ['-C', workspaceRoot, 'check-ignore', '-q', path], { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  },
  readFile(path) {
    return readFileSync(path, 'utf8');
  },
  readReferenceGroup(workspaceRoot, packageFolder, group) {
    const folder = join(workspaceRoot, packageFolder, 'reference', group);
    return readdirSync(folder)
      .filter((file) => file.endsWith('.json'))
      .sort()
      .map(
        (file) => (JSON.parse(readFileSync(join(folder, file), 'utf8')) as { readonly api?: ReferenceApi }).api ?? {},
      );
  },
  listReferenceGroups(workspaceRoot, packageFolder) {
    const reference = join(workspaceRoot, packageFolder, 'reference');
    if (!existsSync(reference)) return [];
    return readdirSync(reference, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  },
  toolReads(packageFolder, files) {
    const run = spawnSync(process.execPath, [PROBE, ...files], { cwd: packageFolder, encoding: 'utf8' });
    if (run.status !== 0) {
      throw new Error(`check docs: the Prettier and ESLint probe failed in ${packageFolder}: ${run.stderr.trim()}`);
    }
    return JSON.parse(run.stdout) as ToolReads[];
  },
};
