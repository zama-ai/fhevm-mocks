// Moves every pinned vendored source taken from ONE repository to a new tag, in one command.
//
// A tag bump used to be five hand edits in three files, each graded by a check afterwards: the tag and
// commit in npm-manifest.json (once per pinned entry), the digest each entry implies, the copies on disk,
// and the `fhevm.vendoredFrom` block of every owning package.json. Every one of them was derivable from
// the first, which is what made the sequence error-prone rather than hard. This does the derivation.
//
// Scoped by PACKAGE, with every pin under it moving together. A generation vendors two trees from one
// upstream (its contracts and its config), and both must sit at one commit — two pins from one upstream
// at two commits is the drift a hand edit produces. But two GENERATIONS vendor from that same upstream
// at deliberately different tags, so "every pin from this repository" would drag <vN-1> onto <vN>'s tag.
// The selector is a package key prefix: `./host-contracts-cleartext/<vN-1>` covers its nested `pkg` too.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type NpmManifest, parseNpmManifest } from '../manifest.ts';
import { bumpInstruction, isUnder } from './bump-selector.ts';
import { parseForgeVersion } from './checks/foundry.ts';
import { type PinnedVendoredTarget, pinnedAt, pinnedVendoredTargets } from './checks/vendored.ts';
import type { RuleDecision } from './checks/vendoring-rules.ts';
import type { SubRuleId, Violation } from './diagnostics.ts';
import {
  type DeployedFromOlder,
  type DeployedSource,
  type ProgressLogger,
  type SyncVendoredResult,
  contentsDigest,
  expectedFromSources,
  syncPinnedVendored,
  upstreamEntryDigest,
} from './sync-vendored.ts';
import { vendoredDigest } from './vendored-digest.ts';
import { type Downloader, type PinnedSource } from './vendored-download.ts';

const RULE = 'vendored-bump';
const COMMIT = /^[0-9a-f]{40}$/;

/** `git ls-remote`, or a test's stand-in: the peeled and unpeeled refs a repository answers for a tag. */
export type RemoteRefs = (repository: string, tag: string) => string;

export type BumpVendoredOptions = {
  readonly workspaceRoot: string;
  readonly manifestFile: string;
  /** Package key or key prefix: `./host-contracts-cleartext/<vN-1>` selects it and its nested `pkg`. */
  readonly selector: string;
  /** Required only when the selection pins more than one repository; otherwise derived. */
  readonly repository?: string;
  /**
   * The upstream tag to pin. With `commit`, recorded only when it names that commit upstream (W2); without, the commit
   * it names is pinned. At least one of the two is given.
   */
  readonly tag?: string | undefined;
  /** Pins this commit instead of resolving `tag`; for a commit no tag names, the pin then records no tag (VENDD-03). */
  readonly commit?: string | undefined;
  /** Resolve, compute and compare, but write nothing. */
  readonly check: boolean;
  readonly onProgress?: ProgressLogger;
  readonly download?: Downloader;
  readonly remoteRefs?: RemoteRefs;
  /**
   * See `SyncPinnedOptions.cacheRoot`: tests pass their own so a fake tree never lands in the real cache. Read by
   * `--check` only; a writing bump reads into a fresh cache (see bumpVendored).
   */
  readonly cacheRoot?: string;
};

/** One pinned entry before and after, so the report can say exactly what moved. */
export type BumpedEntry = {
  readonly packageKey: string;
  readonly relPath: string;
  readonly from: { readonly tag?: string | undefined; readonly commit: string; readonly digest?: string };
  readonly to: { readonly tag?: string | undefined; readonly commit: string; readonly digest: string };
  /** Whether the copies on disk differ from what the new pin implies — the signal the checklist keys off. */
  readonly copiesChange: boolean;
};

export type BumpVendoredResult = {
  readonly repository: string;
  readonly commit: string;
  readonly entries: readonly BumpedEntry[];
  readonly manifestWritten: boolean;
  readonly sync: SyncVendoredResult | undefined;
  readonly violations: readonly Violation[];
};

/**
 * A writing bump records a digest, so it reads upstream into a fresh cache of its own, and drops it after: a slot of
 * the shared cache can change after it was written, and the digest recorded must be upstream's, not the slot's
 * (VENDI-15). `--check` keeps the shared cache: it compares with the recorded digest, which an altered slot fails.
 */
export async function bumpVendored(options: BumpVendoredOptions): Promise<BumpVendoredResult> {
  if (options.check) return bumpWith(options);

  const cacheRoot = mkdtempSync(join(tmpdir(), 'fhevm-npm-bump-fresh-'));
  try {
    return await bumpWith({ ...options, cacheRoot });
  } finally {
    rmSync(cacheRoot, { recursive: true, force: true });
  }
}

async function bumpWith(options: BumpVendoredOptions): Promise<BumpVendoredResult> {
  const text = readFileSync(options.manifestFile, 'utf8');
  const json = JSON.parse(text) as ManifestJson;
  const frozenPrevious = Object.entries(json.generations ?? {}).find(
    ([, gen]) => gen.previous !== undefined && isUnder(gen.previous.path, options.selector),
  );
  if (frozenPrevious !== undefined) {
    const [family, gen] = frozenPrevious;
    throw new Error(
      `bump vendored refuses '${options.selector}': ${gen.previous!.path} is the frozen previous generation of ${family} (R-04, VENDR-02.4)`,
    );
  }
  const selected = selectPinned(json, options.selector);
  for (const { packageKey } of selected) {
    const frozenEntry = Object.entries(json.generations ?? {}).find(
      ([, gen]) => gen.previous !== undefined && isUnder(gen.previous.path, packageKey),
    );
    if (frozenEntry !== undefined) {
      const [family, gen] = frozenEntry;
      throw new Error(
        `bump vendored refuses '${options.selector}': selected '${packageKey}' lies under frozen previous generation ${gen.previous!.path} of ${family} (R-04, VENDR-02.4)`,
      );
    }
  }
  const repository = chooseRepository(selected, options);
  const remoteRefs = options.remoteRefs ?? gitLsRemote;
  const commit = pinnedCommit(repository, options, remoteRefs);
  const tag = recordedTag(repository, commit, options, remoteRefs);
  options.onProgress?.(`🔖 ${tag ?? 'no tag'} is ${commit} in ${repository}`);

  const entries: BumpedEntry[] = [];
  const violations: Violation[] = [];
  if (options.check) {
    violations.push(...olderTagViolations(selected, repository, remoteRefs));
  }

  for (const { packageKey, element } of selected) {
    const source = element.source;
    if (normalizeRepository(source.repository) !== repository) continue;

    const next: PinnedSource = { repository: source.repository, commit, from: source.from };
    options.onProgress?.(`→ ${packageKey} ${element.relPath} (${source.from}: ${pinnedAt(source)} → ${tag ?? commit})`);
    let digest: string;
    try {
      // The whole entry, so an entry whose content comes from a deployed tree gets the digest its copies will have.
      digest = upstreamEntryDigest(
        {
          source: { ...next, tag, exclude: source.exclude },
          deployed: element.deployed,
          deployedFromOlder: element.deployedFromOlder,
        },
        options.download,
        options.cacheRoot,
      );
    } catch (error) {
      violations.push({
        rule: RULE,
        packageKey,
        message: `${element.relPath}: unable to read ${source.from} at ${commit}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      });
      continue;
    }
    entries.push({
      packageKey,
      relPath: element.relPath,
      from: { tag: source.tag, commit: source.commit, digest: source.digest },
      to: { tag, commit, digest },
      // Compared against the copies as they are NOW, before anything is written: in check mode nothing
      // ever is, and this is still the answer the operator came for.
      copiesChange: onDiskDigest(options.workspaceRoot, packageKey, element.relPath) !== digest,
    });
    if (tag === undefined) delete source.tag;
    else source.tag = tag;
    source.commit = commit;
    source.digest = digest;
  }

  if (entries.length === 0 && violations.length === 0) {
    throw new Error(`bump vendored: nothing under '${options.selector}' pins ${repository}`);
  }
  if (violations.length > 0) {
    return { repository, commit, entries, manifestWritten: false, sync: undefined, violations };
  }

  const rendered = editPinnedSources(text, json);
  const manifestChanged = rendered !== text;

  // Check mode stops here: the copies are compared above, and running the sync's own check against a
  // manifest that names the NEW digest would only restate "the copies are not at the new pin yet".
  if (options.check) {
    return {
      repository,
      commit,
      entries,
      manifestWritten: false,
      sync: undefined,
      violations: manifestChanged ? [manifestViolation(entries)] : [],
    };
  }

  // The copies and every owning package.json follow the new pins first — the same writer `sync vendored` is,
  // restricted to the bumped entries so nothing else is touched. The manifest is written only once they pass:
  // a failed sync leaves it at the old pins, and `sync vendored` puts the copies back.
  const manifest: NpmManifest = parseNpmManifest(json);
  const bumped = new Set(entries.map((entry) => `${entry.packageKey} ${entry.relPath}`));
  const sync = syncPinnedVendored({
    workspaceRoot: options.workspaceRoot,
    manifest,
    check: false,
    onProgress: options.onProgress,
    download: options.download,
    cacheRoot: options.cacheRoot,
    only: (target: PinnedVendoredTarget) => bumped.has(`${target.packageKey} ${target.relPath}`),
  });

  const manifestWritten = manifestChanged && sync.violations.length === 0;
  if (manifestWritten) writeFileSync(options.manifestFile, rendered);
  return { repository, commit, entries, manifestWritten, sync, violations: sync.violations };
}

type SelectedPin = { readonly packageKey: string; readonly element: PinnedElement };

/** Every pinned entry whose package key is the selector or lies under it. */
function selectPinned(json: ManifestJson, selector: string): readonly SelectedPin[] {
  const prefix = selector.replace(/\/+$/, '');
  return Object.entries(json.packages)
    .filter(([key]) => key === prefix || key.startsWith(`${prefix}/`))
    .flatMap(([packageKey, pkg]) =>
      (pkg.vendored ?? [])
        .filter((element): element is PinnedElement => typeof element.source !== 'string')
        .map((element) => ({ packageKey, element })),
    );
}

/** The one repository the selection pins, or the `--repository` that picks among several. */
function chooseRepository(selected: readonly SelectedPin[], options: BumpVendoredOptions): string {
  const repositories = [...new Set(selected.map(({ element }) => normalizeRepository(element.source.repository)))];
  if (options.repository !== undefined) {
    const wanted = normalizeRepository(options.repository);
    if (!repositories.includes(wanted)) {
      throw new Error(`bump vendored: nothing under '${options.selector}' pins ${wanted}`);
    }
    return wanted;
  }
  if (repositories.length === 0) throw new Error(`bump vendored: nothing under '${options.selector}' is pinned`);
  if (repositories.length > 1) {
    throw new Error(
      `bump vendored: '${options.selector}' pins ${String(repositories.length)} repositories (${repositories.join(', ')}); pass --repository`,
    );
  }
  return repositories[0]!;
}

/** The commit to pin: `--commit`, else the commit `--tag` names upstream. */
function pinnedCommit(repository: string, options: BumpVendoredOptions, remoteRefs: RemoteRefs): string {
  if (options.commit === undefined && options.tag === undefined) {
    throw new Error('bump vendored: pass --tag or --commit');
  }
  const commit = options.commit ?? resolveTag(repository, options.tag ?? '', remoteRefs);
  if (!COMMIT.test(commit)) {
    throw new Error(`bump vendored: --commit expects a full 40-hex lowercase sha, got '${commit}'`);
  }
  return commit;
}

/**
 * The tag the pin records: `--tag` when it names the pinned commit upstream, else none (W2). A `--tag` that names
 * another commit, or none, or that cannot be read, is dropped with a progress note, never recorded unproven.
 */
function recordedTag(
  repository: string,
  commit: string,
  options: BumpVendoredOptions,
  remoteRefs: RemoteRefs,
): string | undefined {
  if (options.tag === undefined || options.commit === undefined) return options.tag;

  let named: string;
  try {
    named = resolveTag(repository, options.tag, remoteRefs);
  } catch (error) {
    options.onProgress?.(`🔖 ${options.tag} not recorded: ${errorText(error)}`);
    return undefined;
  }
  if (named === commit) return options.tag;
  options.onProgress?.(`🔖 ${options.tag} not recorded: it names ${named}, not ${commit}`);
  return undefined;
}

/** What the copies hash to today, or undefined when there are none yet (a pin being bootstrapped). */
function onDiskDigest(workspaceRoot: string, packageKey: string, relPath: string): string | undefined {
  const directory = join(workspaceRoot, packageKey, relPath);
  if (!existsSync(directory)) return undefined;
  try {
    return vendoredDigest(directory);
  } catch {
    return undefined;
  }
}

/** In check mode a manifest that would change is a finding, named per entry, not a silent no-op. */
function manifestViolation(entries: readonly BumpedEntry[]): Violation {
  const moved = entries.map(
    (entry) => `${entry.packageKey} ${entry.relPath}: ${pinnedAt(entry.from)} → ${pinnedAt(entry.to)}`,
  );
  return { rule: RULE, packageKey: './npm-manifest.json', message: `would move ${moved.join('; ')}` };
}

/**
 * The commit a tag names, peeled: an annotated tag is an object of its own, and `refs/tags/<tag>^{}` is
 * the commit behind it. A lightweight tag has no peeled line, so the plain ref is the commit already.
 */
export function resolveTag(repository: string, tag: string, remoteRefs: RemoteRefs): string {
  const lines = remoteRefs(repository, tag)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => line.split(/\s+/) as [string, string]);
  const peeled = lines.find(([, ref]) => ref === `refs/tags/${tag}^{}`);
  const plain = lines.find(([, ref]) => ref === `refs/tags/${tag}`);
  const sha = (peeled ?? plain)?.[0];
  if (sha === undefined) {
    throw new Error(`bump vendored: ${repository} has no tag '${tag}' (pass --commit to pin one that has no tag yet)`);
  }
  return sha;
}

/**
 * Each `deployedFromOlder` tag of the selection that names no commit of `source`'s repository, or another commit than
 * its element's (VENDR-03.4). The tag of `source` itself is resolved by the bump.
 */
function olderTagViolations(
  selected: readonly SelectedPin[],
  repository: string,
  remoteRefs: RemoteRefs,
): readonly Violation[] {
  return selected
    .filter(({ element }) => normalizeRepository(element.source.repository) === repository)
    .flatMap(({ packageKey, element }) =>
      (element.deployedFromOlder ?? []).flatMap((older): Violation[] => {
        const label = `${element.relPath}: deployedFromOlder tag ${older.tag}`;
        let named: string;
        try {
          named = resolveTag(element.source.repository, older.tag, remoteRefs);
        } catch (error) {
          return [
            { rule: RULE, packageKey, message: `${label}: ${error instanceof Error ? error.message : String(error)}` },
          ];
        }
        return named === older.commit
          ? []
          : [{ rule: RULE, packageKey, message: `${label} names ${named}, not ${older.commit}` }];
      }),
    );
}

/** How `check --rule VENDR-03` reads upstream and forge: each reader left out is the real one. */
export type UpstreamReaders = {
  readonly download?: Downloader | undefined;
  readonly remoteRefs?: RemoteRefs | undefined;
  readonly cacheRoot?: string | undefined;
  readonly readForgeVersion?: (() => string) | undefined;
};

/** One upstream tag a pin records, and the commit it must name (VENDR-03.4). */
type RecordedTag = {
  readonly packageKey: string;
  readonly label: string;
  readonly repository: string;
  readonly tag: string;
  readonly commit: string;
};

/**
 * VENDR-03 over every pinned copy, writing nothing: each recorded tag names its commit upstream (.4), and, with forge
 * at `foundry.version`, upstream holds what the manifest names (.1, .2) and implies the recorded digest (.3). An
 * upstream that cannot be read, or another forge, leaves its part not decided, never passed.
 */
export function decideUpstream(
  workspaceRoot: string,
  manifest: NpmManifest,
  readers: UpstreamReaders = {},
): RuleDecision {
  const targets = pinnedVendoredTargets(workspaceRoot, manifest);
  const tags = tagDecision(targets, readers.remoteRefs ?? gitLsRemote);
  const forge = forgeMismatch(manifest, readers.readForgeVersion ?? installedForgeVersion);
  if (forge !== undefined) return { violations: tags.violations, undecided: [...tags.undecided, forge] };

  const contents = targets.map((target) => contentDecision(manifest, target, readers));

  return {
    violations: [...tags.violations, ...contents.flatMap((decision) => decision.violations)],
    undecided: [...tags.undecided, ...contents.flatMap((decision) => decision.undecided)],
  };
}

/** VENDR-03.4: each tag of a source and of its `deployedFromOlder`, resolved once per repository and tag. */
function tagDecision(targets: readonly PinnedVendoredTarget[], remoteRefs: RemoteRefs): RuleDecision {
  const recorded = targets.flatMap((target): RecordedTag[] => {
    const { packageKey, relPath, source } = target;
    const own: RecordedTag[] =
      source.tag === undefined
        ? []
        : [
            {
              packageKey,
              label: `${relPath}: tag ${source.tag}`,
              repository: source.repository,
              tag: source.tag,
              commit: source.commit,
            },
          ];
    const older = (target.deployedFromOlder ?? []).map((element) => ({
      packageKey,
      label: `${relPath}: deployedFromOlder tag ${element.tag}`,
      repository: source.repository,
      tag: element.tag,
      commit: element.commit,
    }));
    return [...own, ...older];
  });

  const answers = new Map<string, string | Error>();
  const violations: Violation[] = [];
  const undecided = new Set<string>();

  for (const entry of recorded) {
    const key = `${normalizeRepository(entry.repository)} ${entry.tag}`;
    if (!answers.has(key)) {
      try {
        answers.set(key, remoteRefs(entry.repository, entry.tag));
      } catch (error) {
        answers.set(key, error instanceof Error ? error : new Error(String(error)));
      }
    }
    const refs = answers.get(key);
    if (refs instanceof Error) {
      undecided.add(`the tags of ${entry.repository} cannot be read, so VENDR-03.4 is not decided: ${refs.message}`);
      continue;
    }

    let named: string;
    try {
      named = resolveTag(entry.repository, entry.tag, () => refs ?? '');
    } catch (error) {
      violations.push(upstreamFinding(entry.packageKey, 'VENDR-03.4', `${entry.label}: ${errorText(error)}`));
      continue;
    }
    if (named !== entry.commit) {
      violations.push(
        upstreamFinding(entry.packageKey, 'VENDR-03.4', `${entry.label} names ${named}, not ${entry.commit}`),
      );
    }
  }

  return { violations, undecided: [...undecided] };
}

/** Why VENDR-03.1 to VENDR-03.3 are not decided with this forge, or undefined when it is at `foundry.version`. */
function forgeMismatch(manifest: NpmManifest, readForgeVersion: () => string): string | undefined {
  const expected = manifest.foundry?.version;
  const consequence = 'so VENDR-03.1 to VENDR-03.3 are not decided';
  if (expected === undefined) return `npm-manifest.json declares no foundry.version, ${consequence}`;

  let actual: string;
  try {
    actual = parseForgeVersion(readForgeVersion());
  } catch (error) {
    return `forge cannot be read, ${consequence}: ${errorText(error)}`;
  }

  return actual === expected
    ? undefined
    : `forge is '${actual}', not foundry.version '${expected}', ${consequence} (run 'foundryup --install ${expected}')`;
}

/** VENDR-03.1 to VENDR-03.3 for one pinned copy, from upstream. */
function contentDecision(manifest: NpmManifest, target: PinnedVendoredTarget, readers: UpstreamReaders): RuleDecision {
  const { packageKey, relPath, source } = target;
  const expected = expectedFromSources(target, readers.download, readers.cacheRoot);
  const unread = expected.problems.filter((problem) => problem.unread);
  if (unread.length > 0) {
    return {
      violations: [],
      undecided: unread.map((problem) => `${packageKey} ${relPath}: ${problem.message}`),
    };
  }
  if (expected.problems.length > 0) {
    return {
      violations: expected.problems.map((problem) =>
        upstreamFinding(packageKey, problem.subRule, `${relPath}: ${problem.message}`),
      ),
      undecided: [],
    };
  }

  // A missing digest is VENDR-01.3's finding; with none recorded, there is nothing to compare.
  const implied = contentsDigest(expected.contents);
  if (source.digest === undefined || source.digest === implied) return { violations: [], undecided: [] };

  const instruction = ` — ${bumpInstruction(manifest, packageKey, source)}`;
  return {
    violations: [
      upstreamFinding(
        packageKey,
        'VENDR-03.3',
        `${relPath}: recorded digest is ${source.digest}, upstream implies ${implied}${instruction}`,
      ),
    ],
    undecided: [],
  };
}

function upstreamFinding(packageKey: string, subRule: SubRuleId, message: string): Violation {
  return { rule: RULE, subRule, packageKey, message };
}

function installedForgeVersion(): string {
  return execFileSync('forge', ['--version'], { encoding: 'utf8' });
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function gitLsRemote(repository: string, tag: string): string {
  return execFileSync('git', ['ls-remote', '--tags', repository, `refs/tags/${tag}`, `refs/tags/${tag}^{}`], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

/** `https://github.com/o/r`, `…/r.git` and `…/r/` are one repository; the manifest may spell any of them. */
export function normalizeRepository(url: string): string {
  return url
    .replace(/\/+$/, '')
    .replace(/\.git$/i, '')
    .toLowerCase();
}

/**
 * Writes the moved fields INTO THE FILE'S OWN TEXT, three lines per pinned entry, leaving every other
 * byte as it was. Re-serialising the parsed JSON is not an option: the file is prettier-formatted with
 * expanded objects and a mix of `\u` escapes and literal characters, none of which survive a round trip,
 * and a bump must read as a diff of the pin and nothing else.
 *
 * Each pinned entry is one `"source": { … }` object, and the objects occur in the text in the same order
 * as the pinned entries occur in the parsed object — JSON.parse keeps key order and local sources are
 * strings, not blocks — so the n-th block is the n-th pinned entry. The result is parsed back and
 * compared with the mutated object, so a mismatch fails loudly rather than writing a lie.
 */
export function editPinnedSources(text: string, json: ManifestJson): string {
  const pinned = Object.values(json.packages).flatMap((pkg) =>
    (pkg.vendored ?? []).filter((element): element is PinnedElement => typeof element.source !== 'string'),
  );
  const blocks = sourceObjects(text);
  if (blocks.length !== pinned.length) {
    throw new Error(
      `bump vendored: npm-manifest.json has ${String(blocks.length)} pinned source blocks but parses to ${String(pinned.length)}`,
    );
  }

  let out = '';
  let cursor = 0;
  blocks.forEach(({ start, end }, index) => {
    const element = pinned[index]!;
    out += text.slice(cursor, start) + rewriteBlock(text.slice(start, end), element.source);
    cursor = end;
  });
  out += text.slice(cursor);

  // Key order is not content: a digest appended to the object lands last, while in the text it follows
  // `commit`. Compared with keys sorted, so only a real difference fails.
  const reparsed = JSON.parse(out) as unknown;
  if (canonical(reparsed) !== canonical(json)) {
    throw new Error(
      'bump vendored: the edited npm-manifest.json does not parse to the intended content; nothing written',
    );
  }
  return out;
}

/** The index just past the closing quote of the JSON string that opens at `start`. */
function stringEnd(text: string, start: number): number {
  let index = start + 1;
  while (text[index] !== '"') index += text[index] === '\\' ? 2 : 1;
  return index + 1;
}

/**
 * The span of each object that is the value of a `"source"` key, in document order. It reads the JSON structure:
 * a key is a string followed by `:`, and a brace or a quote inside a string is text, never a boundary.
 */
function sourceObjects(text: string): readonly { readonly start: number; readonly end: number }[] {
  const spans: { start: number; end: number }[] = [];
  // The start of each open object, or -1 for an object that is not the value of a `"source"` key.
  const open: number[] = [];
  // Where the value of the last `"source"` key starts, while no other token has come.
  let valueAt: number | undefined;
  const colon = /\s*:\s*/y;
  let index = 0;
  while (index < text.length) {
    if (text[index] === '"') {
      const end = stringEnd(text, index);
      colon.lastIndex = end;
      const isKey = colon.test(text);
      valueAt = isKey && JSON.parse(text.slice(index, end)) === 'source' ? colon.lastIndex : undefined;
      // Past a key's colon, so the value is the next token.
      index = isKey ? colon.lastIndex : end;
      continue;
    }
    if (text[index] === '{') open.push(index === valueAt ? index : -1);
    if (text[index] === '}') {
      const start = open.pop();
      if (start !== undefined && start >= 0) spans.push({ start, end: index + 1 });
    }
    if (index !== valueAt && !/\s/.test(text[index]!)) valueAt = undefined;
    index += 1;
  }
  return spans.sort((left, right) => left.start - right.start);
}

/** JSON with every object's keys sorted, so two values compare by content rather than by insertion order. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, inner]) => `${JSON.stringify(key)}:${canonical(inner)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * One block with `tag`, `commit` and `digest` set to the entry's: `tag` inserted before `commit` when the block has
 * none, or removed when the entry has none; `digest` appended after `commit` if absent.
 */
function rewriteBlock(block: string, source: PinnedElement['source']): string {
  const set = (input: string, key: 'tag' | 'commit' | 'digest', value: string): string =>
    input.replace(
      new RegExp(`("${key}":\\s*)"(?:[^"\\\\]|\\\\.)*"`),
      (_all, prefix: string) => `${prefix}${JSON.stringify(value)}`,
    );
  let next = set(withTag(block, source.tag), 'commit', source.commit);
  if (source.digest !== undefined) {
    next = /"digest":/.test(next)
      ? set(next, 'digest', source.digest)
      : next.replace(/("commit":\s*"(?:[^"\\]|\\.)*")(,?)(\s*)/, (_all, commit: string, _comma, ws: string) => {
          return `${commit},${ws}"digest": ${JSON.stringify(source.digest)},${ws}`.replace(/,\s*$/, `,${ws}`);
        });
  }
  return next;
}

/** The block with its `tag` set, inserted before `commit`, or removed with the comma that joined it. */
function withTag(block: string, tag: string | undefined): string {
  const value = String.raw`"tag":\s*"(?:[^"\\]|\\.)*"`;
  const present = new RegExp(value).test(block);
  if (tag === undefined) {
    if (!present) return block;
    const followed = new RegExp(String.raw`${value}\s*,\s*`);
    return followed.test(block)
      ? block.replace(followed, '')
      : block.replace(new RegExp(String.raw`\s*,\s*${value}`), '');
  }
  if (present) return block.replace(new RegExp(value), () => `"tag": ${JSON.stringify(tag)}`);
  return block.replace(
    /(\s*)("commit":)/,
    (_all, ws: string, key: string) => `${ws}"tag": ${JSON.stringify(tag)},${ws}${key}`,
  );
}

/** Only the slice of npm-manifest.json this command touches; everything else passes through untouched. */
type PinnedElement = {
  relPath: string;
  source: { repository: string; tag?: string; commit: string; from: string; digest?: string; exclude?: string[] };
  deployed?: DeployedSource;
  deployedFromOlder?: DeployedFromOlder;
};
type ManifestJson = {
  packages: Record<string, { vendored?: Array<{ relPath: string; source: string } | PinnedElement> }>;
  generations?: Record<string, { current: string; previous?: { path: string } }>;
};
