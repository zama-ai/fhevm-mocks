import type { Dirent } from 'node:fs';
import type { AstNode, ImportDirective, SourceUnit } from './ast.mts';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { isImport, walk } from './ast.mts';

export type SourceFile = {
  /** Relative to the root of the project. */
  readonly path: string;
  readonly text: string;
  readonly tree: SourceUnit;
};

export type Project = {
  readonly root: string;
  /** The folder of the sources, which depends on the profile. */
  readonly src: string;
  /** The sources of the project, without its dependencies. */
  readonly files: readonly SourceFile[];
  /** The node that an id refers to, in the sources or in a dependency. Fails when there is none. */
  readonly nodeOf: (id: number) => AstNode;
  /** The file that holds a node, relative to the root of the project. */
  readonly pathOf: (node: AstNode) => string;
};

export type LoadProjectOptions = {
  /** The Foundry profile that gives the sources. */
  readonly profile?: string | undefined;
  /** The version of solc, when `foundry.toml` gives none. */
  readonly solc?: string | undefined;
};

type FoundryConfig = {
  readonly src: string;
  readonly out: string;
  readonly libs: readonly string[];
  readonly remappings: readonly string[];
  /** Absent when `foundry.toml` gives none: forge then writes `null`, so do not compare it with `undefined`. */
  readonly solc?: string;
  readonly evm_version: string;
};

type SolcError = {
  readonly severity: string;
  readonly formattedMessage: string;
};

type SolcSource = {
  /** The file number, in the `src` of its nodes. */
  readonly id: number;
  /** Absent when it was not asked for. */
  readonly ast?: SourceUnit;
};

/** Every compiled file, dependencies included. */
type Sources = Readonly<Record<string, SolcSource>>;

type SolcOutput = {
  readonly errors?: readonly SolcError[];
  readonly sources: Sources;
};

type Nodes = ReadonlyMap<number, AstNode>;

/** A project imports files from outside its folder, such as `../../node_modules`. */
const BASE_PATH = '/';

const MAX_OUTPUT_BYTES = 2 ** 30;

/**
 * Compiles the sources of a Foundry project, and gives their syntax trees with types and references.
 */
export function loadProject(folder: string, options: LoadProjectOptions = {}): Project {
  const root = resolve(folder);
  const config = _foundryConfig(root, options);
  const version = options.solc ?? config.solc ?? '';
  if (version === '')
    throw new Error(`${root}/foundry.toml gives no solc version: add \`solc\` to the config of the rules.`);

  const paths = _solidityFiles(root, config);
  const texts = new Map(paths.map((path: string) => [path, readFileSync(join(root, path), 'utf8')]));
  const compile = (wanted: readonly string[]): Sources =>
    _compile({
      root,
      config,
      solc: solcBinary(version),
      texts,
      wanted,
    });

  const sources = compile(paths.map((path: string) => _fromBasePath(join(root, path))));
  const nodes = _nodesById(sources);
  const files = new Map(
    Object.entries(sources).map(([name, { id }]: [string, SolcSource]) => [String(id), relative(root, `/${name}`)]),
  );

  // solc takes far longer to write the trees of the dependencies than to compile them, and many checks never read
  // them. So they come from a second run, when a rule first needs one. Do not drop that run: a rule that cannot see a
  // base contract would pass on wrong code.
  let dependencyNodes: Nodes | undefined;
  const dependencyNode = (id: number): AstNode | undefined => {
    dependencyNodes ??= _dependencyNodes(
      nodes,
      compile(Object.keys(sources).filter((name: string) => !sources[name]?.ast)),
    );

    return dependencyNodes.get(id);
  };

  return {
    root,
    src: config.src,
    files: paths.map((path: string) => ({
      path,
      text: texts.get(path) ?? '',
      tree: _treeOf(sources, join(root, path)),
    })),
    nodeOf: (id: number) => {
      const node = nodes.get(id) ?? dependencyNode(id);
      // Never give `undefined`: a rule would skip what it cannot find, and pass on wrong code.
      if (node === undefined) throw new Error(`The syntax trees of ${root} have no node ${String(id)}.`);

      return node;
    },
    pathOf: (node: AstNode) => files.get(node.src.split(':')[2] ?? '') ?? '',
  };
}

export function lineOf(file: SourceFile, node: AstNode): number {
  const firstByte = Number(node.src.split(':')[0]);

  return Buffer.from(file.text).subarray(0, firstByte).toString().split('\n').length;
}

function _foundryConfig(root: string, { profile, solc }: LoadProjectOptions): FoundryConfig {
  const env = {
    ...process.env,
    ...(profile === undefined ? {} : { FOUNDRY_PROFILE: profile }),
    // forge chooses the EVM version from the one of solc. Without it, it gives its newest: an older solc refuses it.
    ...(solc === undefined ? {} : { FOUNDRY_SOLC: solc }),
  };
  const json = execFileSync('forge', ['config', '--json'], {
    cwd: root,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  return JSON.parse(json) as FoundryConfig;
}

function _solidityFiles(root: string, config: FoundryConfig): string[] {
  const skipped = new Set([...config.libs, config.out].map((folder: string) => resolve(root, folder)));
  const list = (folder: string): string[] =>
    readdirSync(folder, { withFileTypes: true }).flatMap((entry: Dirent) => {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) return skipped.has(path) || entry.name === 'node_modules' ? [] : list(path);

      return entry.name.endsWith('.sol') ? [relative(root, path)] : [];
    });

  return list(join(root, config.src)).sort();
}

type CompileParameters = {
  readonly root: string;
  readonly config: FoundryConfig;
  readonly solc: string;
  readonly texts: ReadonlyMap<string, string>;
  /** The files whose tree is written. All the sources are compiled. */
  readonly wanted: readonly string[];
};

function _compile(params: CompileParameters): Sources {
  const { root, config, solc, texts, wanted } = params;
  const input = {
    language: 'Solidity',
    sources: Object.fromEntries(
      [...texts].map(([path, content]: [string, string]) => [_fromBasePath(join(root, path)), { content }]),
    ),
    settings: {
      remappings: config.remappings.map((remapping: string) => _absoluteRemapping(root, remapping)),
      evmVersion: config.evm_version,
      outputSelection: Object.fromEntries(wanted.map((name: string) => [name, { '': ['ast'] }])),
    },
  };
  const libs = config.libs.map((lib: string) => resolve(root, lib)).filter((lib: string) => existsSync(lib));

  // Keep solc, even if another parser is faster: it compiles the contracts that we ship, so the rules judge what the
  // code really does. A second compiler can disagree with it, and a rule would then pass on wrong code.
  const { stdout, stderr } = spawnSync(
    solc,
    [
      '--standard-json',
      '--base-path',
      BASE_PATH,
      '--allow-paths',
      BASE_PATH,
      ...libs.flatMap((lib: string) => ['--include-path', lib]),
    ],
    {
      input: JSON.stringify(input),
      encoding: 'utf8',
      maxBuffer: MAX_OUTPUT_BYTES,
    },
  );
  if (!stdout) throw new Error(`solc wrote nothing. ${stderr}`);

  const output = JSON.parse(stdout) as SolcOutput;
  const errors = (output.errors ?? []).filter(({ severity }: SolcError) => severity === 'error');
  if (errors[0] !== undefined)
    throw new Error(
      `${root} does not compile, ${String(errors.length)} error(s). First: ${errors[0].formattedMessage}`,
    );

  return output.sources;
}

function _fromBasePath(path: string): string {
  return relative(BASE_PATH, path);
}

function _absoluteRemapping(root: string, remapping: string): string {
  const separator = remapping.indexOf('=') + 1;
  const target = _fromBasePath(resolve(root, remapping.slice(separator)));

  return remapping.slice(0, separator) + target + (remapping.endsWith('/') ? '/' : '');
}

function _treeOf(sources: Sources, path: string): SourceUnit {
  const tree = sources[_fromBasePath(path)]?.ast;
  if (tree === undefined) throw new Error(`solc gave no tree for ${path}.`);

  return tree;
}

function _nodesById(sources: Sources): Nodes {
  const trees = Object.values(sources).flatMap(({ ast }: SolcSource) => (ast === undefined ? [] : [ast]));
  // solc gives no id to the nodes inside `assembly`.
  const nodes = trees.flatMap((tree: SourceUnit) => [...walk(tree)]).filter(({ id }: AstNode) => Number.isInteger(id));

  return new Map(nodes.map((node: AstNode) => [node.id, node]));
}

/**
 * The nodes of a second run, after a check that both runs number the nodes in the same way.
 */
function _dependencyNodes(ownNodes: Nodes, sources: Sources): Nodes {
  const nodes = _nodesById(sources);
  const agrees = [...ownNodes.values()].filter(isImport).every(({ sourceUnit, absolutePath }: ImportDirective) => {
    const target = ownNodes.get(sourceUnit) ?? nodes.get(sourceUnit);

    return target?.nodeType === 'SourceUnit' && (target as SourceUnit).absolutePath === absolutePath;
  });

  // solc numbers the nodes from its input. With another input, an id of the first run names another node of the
  // second, and the rules judge the wrong code in silence.
  if (!agrees || [...nodes.keys()].some((id: number) => ownNodes.has(id)))
    throw new Error('Two runs of solc on this project disagree: a file changed meanwhile, or their input differs.');

  return nodes;
}

/**
 * The path of a version of solc, which forge downloads when it is missing.
 */
export function solcBinary(version: string): string {
  const folders = [
    join(homedir(), 'Library/Application Support/svm'),
    join(homedir(), '.local/share/svm'),
    join(homedir(), '.svm'),
  ];
  const find = (): string | undefined =>
    folders.map((folder: string) => join(folder, version, `solc-${version}`)).find((path: string) => existsSync(path));

  const installed = find();
  if (installed !== undefined) return installed;

  // On a new machine, such as a CI runner, this check can run before any build, and only a build makes forge download
  // solc.
  const project = mkdtempSync(join(tmpdir(), 'solidity-lint-'));
  try {
    writeFileSync(join(project, 'foundry.toml'), `[profile.default]\nsrc = "."\nsolc_version = "${version}"\n`);
    writeFileSync(join(project, 'Empty.sol'), 'pragma solidity *;\ncontract Empty {}\n');
    execFileSync('forge', ['build'], {
      cwd: project,
      stdio: 'pipe',
    });
  } finally {
    rmSync(project, { recursive: true });
  }

  const downloaded = find();
  if (downloaded === undefined) throw new Error(`forge installed no solc ${version} in: ${folders.join(', ')}.`);

  return downloaded;
}
