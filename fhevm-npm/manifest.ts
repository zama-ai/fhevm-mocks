import { readFileSync } from 'node:fs';
import { z } from 'zod';

const PACKAGE_KEY = /^\.(?:\/(?!\.{1,2}(?:\/|$))[A-Za-z0-9._-]+)*$/;
const PREFIXED_PATH = /^\.(?:\/(?!\.{1,2}(?:\/|$))[A-Za-z0-9._-]+)+$/;
const UNPREFIXED_PATH = /^(?!\.{1,2}(?:\/|$))[A-Za-z0-9._-]+(?:\/(?!\.{1,2}(?:\/|$))[A-Za-z0-9._-]+)*$/;
const FILE_NAME = /^(?!\.{1,2}$)[A-Za-z0-9._-]+$/;
const HTTPS_URL = /^https:\/\/[^\s]+$/;
// An exact, caret or tilde version, optionally behind an npm alias (`npm:<name>@`) so one installation can hold two
// versions of the same package under two names.
const DEPENDENCY_PIN =
  /^(?:npm:(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*@)?[~^]?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

export const packageKinds = [
  'published',
  'dev',
  'shared-helper',
  'internal-consumer',
  'standalone',
  'non-package',
  'workspace-root',
] as const;

/**
 * Where a published payload goes (DISTR-01): an object keyed by destination, at most one of each. `npm` says whether
 * this branch releases the payload to npmjs.com (`here`, from `since`) or not (`none`); `git` names a Git destination
 * and how it is written; `soldeer` names the Soldeer package. A field that may be "not yet" is written as `null`, never
 * left out (DISTR-01.6). The cross-field constraints are in the refinement.
 */
const RELEASE_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const COMMIT_HASH = /^[0-9a-f]{40}$/;
// A glob relative to a root, without `./`: segments of path and glob characters, none of them `.` or `..`.
const RELATIVE_GLOB = /^(?!\.{1,2}(?:\/|$))[A-Za-z0-9._*?[\]{}!,-]+(?:\/(?!\.{1,2}(?:\/|$))[A-Za-z0-9._*?[\]{}!,-]+)*$/;
const GITHUB_REPOSITORY = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

const releaseVersionSchema = z.string().regex(RELEASE_VERSION, 'must be a release version X.Y.Z');

const npmDestinationSchema = z
  .object({
    release: z.enum(['here', 'none']),
    since: releaseVersionSchema.optional(),
  })
  .strict()
  .superRefine((npm, context) => {
    if (npm.release === 'here' && npm.since === undefined) issue(context, ['since'], 'release here requires since');
    if (npm.release === 'none' && npm.since !== undefined) issue(context, ['since'], 'release none has no since');
  });

const gitDestinationSchema = z
  .object({
    repository: z.string().regex(GITHUB_REPOSITORY, 'must be https://github.com/<owner>/<repository>'),
    content: z.object({ kind: z.enum(['tree', 'rendered']) }).strict(),
    history: z.object({ layout: z.enum(['lines', 'main']), since: releaseVersionSchema.nullable() }).strict(),
    sync: z
      .object({
        mode: z.enum(['one-way', 'two-way']),
        base: z.string().regex(COMMIT_HASH, 'must be a full commit hash').nullable().optional(),
        baseSource: z.string().regex(COMMIT_HASH, 'must be a full commit hash').nullable().optional(),
      })
      .strict(),
    destinationOnly: z
      .array(z.string().regex(RELATIVE_GLOB, 'must be a glob relative to the destination root, without ./'))
      .superRefine(uniqueStrings)
      .optional(),
  })
  .strict()
  .superRefine((git, context) => {
    const { mode, base, baseSource } = git.sync;
    if (mode === 'two-way') {
      if (git.history.layout !== 'main') issue(context, ['history', 'layout'], 'two-way requires layout main');
      if (base === undefined) issue(context, ['sync', 'base'], 'two-way requires base');
      if (baseSource === undefined) issue(context, ['sync', 'baseSource'], 'two-way requires baseSource');
      if ((base === null) !== (baseSource === null)) {
        issue(context, ['sync'], 'base and baseSource are both null or neither');
      }
      if (git.history.since !== null && base === null) {
        issue(context, ['sync', 'base'], 'a two-way destination with a release has a base');
      }
    } else {
      if (base !== undefined) issue(context, ['sync', 'base'], 'one-way has no base');
      if (baseSource !== undefined) issue(context, ['sync', 'baseSource'], 'one-way has no baseSource');
      if (git.destinationOnly !== undefined) {
        issue(context, ['destinationOnly'], 'destination-only files appear with two-way only');
      }
    }
  });

const soldeerDestinationSchema = z
  .object({
    name: z.string().min(1),
    since: releaseVersionSchema.nullable(),
  })
  .strict();

const distributionSchema = z
  .object({
    npm: npmDestinationSchema.optional(),
    git: gitDestinationSchema.optional(),
    soldeer: soldeerDestinationSchema.optional(),
  })
  .strict()
  .superRefine((distribution, context) => {
    if (distribution.npm === undefined && distribution.git === undefined && distribution.soldeer === undefined) {
      issue(context, [], 'must name at least one of npm, git, soldeer');
    }
    if (distribution.soldeer !== undefined && distribution.npm?.release !== 'here') {
      issue(context, ['soldeer'], 'soldeer requires npm.release here');
    }
  });

export type Distribution = z.infer<typeof distributionSchema>;

/** DISTD-04: an entry whose `distribution` has the key `npm`, released here or not. */
export function isNpmPackage(entry: { readonly distribution?: Distribution | undefined }): boolean {
  return entry.distribution?.npm !== undefined;
}

/** DISTD-04, npm-published: this branch's release process publishes the entry to npmjs.com. */
export function isNpmPublished(entry: { readonly distribution?: Distribution | undefined }): boolean {
  return entry.distribution?.npm?.release === 'here';
}

/** DISTD-05: an entry with a `git` destination that is not npm-published. */
export function isGitOnly(entry: { readonly distribution?: Distribution | undefined }): boolean {
  return entry.distribution?.git !== undefined && !isNpmPublished(entry);
}

// The registry of consumer tests: per module format, the keys of the manifest packages that consume this
// payload as that format. A format may register several suites, so the value is always an array.
const consumerKeySchema = z.string().regex(PREFIXED_PATH, 'must be a safe path with a leading ./');
const consumerRegistrationSchema = z
  .array(consumerKeySchema)
  .min(1, 'must register at least one consumer')
  .superRefine(uniqueStrings);
const consumerTestsSchema = z
  .object({
    cjs: consumerRegistrationSchema.optional(),
    esm: consumerRegistrationSchema.optional(),
  })
  .strict()
  .refine((value) => value.cjs !== undefined || value.esm !== undefined, 'must select at least one consumer');

const inventorySchema = z
  .object({
    exclude: z
      .array(z.string().regex(PREFIXED_PATH, 'must be a safe path with a leading ./'))
      .superRefine((paths, context) => {
        if (new Set(paths).size !== paths.length) {
          context.addIssue({ code: 'custom', message: 'must not contain duplicate paths' });
        }
      }),
  })
  .strict();

const dependencyPolicySchema = z
  .object({
    forbidden: z.array(z.string().min(1)).min(1).superRefine(uniqueStrings),
    // A dependency the workspace does not own, whose spec every package must repeat verbatim. `versions.json`
    // cannot express this: it keys published payloads inside the inventory, and these names are external to it.
    pinned: z
      .record(
        z.string().min(1),
        z
          .string()
          .regex(
            DEPENDENCY_PIN,
            'must be an exact, caret, or tilde version such as ^1.2.3, optionally as an npm alias such as npm:pkg@^1.2.3',
          ),
      )
      .refine((value) => Object.keys(value).length > 0, 'must pin at least one package')
      .optional(),
  })
  .strict();

const foundryPolicySchema = z
  .object({
    version: z.string().regex(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/, 'must be an exact Foundry version'),
  })
  .strict();

const tarballsPolicySchema = z
  .object({
    relPath: z
      .string()
      .regex(
        PREFIXED_PATH,
        'must be a safe path relative to the workspace root, with a leading ./, such as ./tarballs',
      ),
  })
  .strict();

/**
 * One multi-generation package family: which dev package is <vN>, the current generation every consumer
 * depends on, and which is <vN-1>, kept only so <vN>'s upgrade path from it can be built and tested.
 * Keyed by the family's directory below the workspace root (`host-contracts-cleartext`). Cross-entry rules — both
 * values exist, are `dev` packages, live under the family directory, and differ — are in the manifest
 * refinement, because they need `packages`.
 */
/**
 * Where the folder of <vN-1> is copied from (DISTD-14, DISTR-01.7): a release branch of a repository, the commit of
 * it the copy holds, and the files, relative to the folder, that may differ from that commit or exist only here.
 * `null`: no branch owns the generation, and nothing is compared.
 */
const generationOriginSchema = z
  .object({
    repository: z.string().min(1),
    branch: z.string().min(1),
    pin: z
      .object({
        commit: z.string().regex(/^[0-9a-f]{40}$/, 'must be a full lowercase commit SHA'),
        tag: z
          .string()
          .regex(/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/, 'must be a release tag vX.Y.Z')
          .optional(),
      })
      .strict(),
    differs: z
      .array(z.string().regex(UNPREFIXED_PATH, 'must be a safe path relative to the previous generation'))
      .superRefine(uniqueStrings),
  })
  .strict()
  .nullable();

const previousGenerationSchema = z
  .object({
    path: z.string().regex(PACKAGE_KEY, 'must be a canonical package key, relative to the workspace root'),
    origin: generationOriginSchema,
  })
  .strict();

const generationPairSchema = z
  .object({
    current: z.string().regex(PACKAGE_KEY, 'must be a canonical package key, relative to the workspace root'),
    previous: previousGenerationSchema.optional(),
  })
  .strict();

const generationsSchema = z
  .record(
    z.string().regex(UNPREFIXED_PATH, 'a family is a safe directory path below the workspace root'),
    generationPairSchema,
  )
  .refine((families) => Object.keys(families).length > 0, 'must name at least one package family');

const packageJsonFieldNamesSchema = z
  .array(z.string().regex(/^[A-Za-z][A-Za-z0-9._-]*$/, 'must be a top-level package.json field name'))
  .superRefine(uniqueStrings);

const packageJsonKindPolicySchema = z
  .object({
    required: packageJsonFieldNamesSchema,
    excluded: packageJsonFieldNamesSchema,
    license: z.string().min(1).optional(),
  })
  .strict()
  .superRefine((policy, context) => {
    for (const field of policy.required) {
      if (policy.excluded.includes(field))
        issue(context, ['excluded'], `'${field}' cannot be both required and excluded`);
    }
  });

const packageJsonPolicySchema = z
  .object({
    fieldOrder: packageJsonFieldNamesSchema.min(1).optional(),
    published: packageJsonKindPolicySchema.optional(),
    dev: packageJsonKindPolicySchema.optional(),
    'shared-helper': packageJsonKindPolicySchema.optional(),
    'internal-consumer': packageJsonKindPolicySchema.optional(),
    standalone: packageJsonKindPolicySchema.optional(),
    'non-package': packageJsonKindPolicySchema.optional(),
    'workspace-root': packageJsonKindPolicySchema.optional(),
  })
  .strict()
  .refine((policy) => Object.keys(policy).length > 0, 'must define at least one package kind policy');

const vendoringPolicySchema = z
  .object({
    packageJsonField: z.array(z.string().min(1)).min(1).max(2).optional(),
  })
  .strict();

const versioningPolicySchema = z
  .object({
    neverReleasedGenerations: z
      .array(z.string().regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)$/, 'must be a major.minor generation line'))
      .superRefine(uniqueStrings)
      .optional(),
    derivedVersionSpots: z
      .array(
        z
          .object({
            file: z.string().min(1),
            dependency: z.string().min(1),
            syncCommand: z.string().min(1),
          })
          .strict(),
      )
      .optional(),
  })
  .strict();

const consumerTestsPolicySchema = z
  .object({
    resolutionProbes: z
      .array(
        z
          .object({
            package: z.string().min(1),
            moduleResolution: z.string().min(1),
            testFile: z.string().min(1),
          })
          .strict(),
      )
      .optional(),
  })
  .strict();

const lockfilesPolicySchema = z
  .object({
    supplyChainGuard: z
      .object({
        tool: z.string().min(1),
        minAgeHours: z.number().int().min(0),
        malwareListUrl: z.string().min(1),
        exclusionsEnvVar: z.string().min(1),
        checkCommand: z.string().min(1),
      })
      .strict()
      .optional(),
  })
  .strict();

const toolingPolicySchema = z
  .object({
    unaggregatedGenerators: z.array(z.string().min(1)).superRefine(uniqueStrings).optional(),
    exportManifestFile: z.string().min(1).optional(),
    forbiddenTools: z.array(z.string().min(1)).superRefine(uniqueStrings).optional(),
    testPorts: z
      .object({
        configPath: z.string().min(1),
        staticGroups: z.array(z.string().min(1)).superRefine(uniqueStrings),
      })
      .strict()
      .optional(),
  })
  .strict();

const docsPolicySchema = z
  .object({
    externalTarget: z.string().min(1).optional(),
    externalBaseUrl: z.string().min(1).optional(),
  })
  .strict();

const pinnedSourceSchema = z
  .object({
    repository: z.string().regex(HTTPS_URL, 'must be an HTTPS repository URL'),
    // Absent for a commit no tag names: the commit decides (VENDD-03).
    tag: z.string().min(1).optional(),
    commit: z.string().regex(/^[0-9a-f]{40}$/, 'must be a full lowercase commit SHA'),
    from: z.string().regex(UNPREFIXED_PATH, 'must be a safe repository-relative path'),
    // Optional so a new pin can be added before its copies exist; the checks report an absent digest
    // rather than the schema refusing the file, which would make bootstrapping a pin impossible.
    digest: z
      .string()
      .regex(/^sha256-[A-Za-z0-9+/]+={0,2}$/, 'must be a sha256- digest as `bump vendored` writes it')
      .optional(),
    // `sync vendored --ci` checks these copies against `digest` only, without downloading upstream: for a
    // repository CI cannot read. Locally, without `--ci`, they are still compared with upstream.
    ci: z.literal('digest-only').optional(),
    // Files of `from` deliberately not vendored. Each must exist there, so a stale exclusion is reported.
    exclude: z
      .array(z.string().regex(UNPREFIXED_PATH, 'must be a safe path relative to `from`'))
      .min(1)
      .superRefine(uniqueStrings)
      .optional(),
  })
  .strict();

const COMMIT_SHA = z.string().regex(/^[0-9a-f]{40}$/, 'must be a full lowercase commit SHA');

// The deployed tree a pinned entry takes its CONTENT from, while `source` keeps deciding which files exist.
// `from` holds one folder per deployed contract, each with the sources it was compiled with under
// `<folder>/contracts/`. A contract's own file comes from its own folder; any other file from the first
// folder of this list that holds it.
const deployedSchema = z
  .object({
    repository: z.string().regex(HTTPS_URL, 'must be an HTTPS repository URL'),
    tag: z.string().min(1),
    commit: COMMIT_SHA,
    from: z.string().regex(UNPREFIXED_PATH, 'must be a safe repository-relative path'),
    folders: z
      .array(z.string().regex(FILE_NAME, 'must be one safe folder name'))
      .min(1)
      .superRefine((folders, context) => {
        if (new Set(folders).size !== folders.length) {
          context.addIssue({ code: 'custom', message: 'must not contain duplicate folders' });
        }
      }),
  })
  .strict();

// Deployed files that are `source` code from an older upstream tag than `source`'s, at that tag's commit.
const deployedFromOlderSchema = z
  .object({
    tag: z.string().min(1),
    commit: COMMIT_SHA,
    files: z
      .array(z.string().regex(UNPREFIXED_PATH, 'must be a safe path relative to `from`'))
      .min(1)
      .superRefine(uniqueStrings),
  })
  .strict();

/**
 * A file or a folder, relative to the entry, that a generator writes: edit its source, then rerun `by`. With
 * `versionPattern`, a generated version file (VERSR-02.3): group 1 of the pattern, matched on its text, is the version.
 */
const generatedElementSchema = z
  .object({
    relPath: z.string().regex(PREFIXED_PATH, 'must be a safe path with a leading ./'),
    by: z.string().min(1),
    versionPattern: z.string().min(1).superRefine(versionPatternIssues).optional(),
  })
  .strict();

/** A version pattern compiles, and has a group 1, the version. */
function versionPatternIssues(pattern: string, context: z.RefinementCtx): void {
  let groups: number;
  try {
    groups = (new RegExp(`${pattern}|`).exec('')?.length ?? 1) - 1;
  } catch (error) {
    context.addIssue({ code: 'custom', message: `is not a regular expression: ${errorMessage(error)}` });
    return;
  }
  if (groups < 1) context.addIssue({ code: 'custom', message: 'must capture the version as group 1' });
}

const vendoredElementSchema = z
  .object({
    relPath: z.string().regex(PREFIXED_PATH, 'must be a safe path with a leading ./'),
    files: z.array(z.string().regex(FILE_NAME, 'must be one safe filename')).min(1).optional(),
    // Destination name → source name, for a copy that changes name on arrival: each generation's
    // `pkg/ts/cleartext-config.ts` is common-vendored's `cleartext-config-<gen>.ts`. Keyed by the
    // destination so `files` keeps meaning "what sits in relPath"; every key must be listed there.
    renamed: z
      .record(
        z.string().regex(FILE_NAME, 'must be one safe filename'),
        z.string().regex(FILE_NAME, 'must be one safe filename'),
      )
      .optional(),
    source: z.union([z.string().regex(PREFIXED_PATH, 'must be a safe workspace-relative path'), pinnedSourceSchema]),
    // A rewrite belongs to the DESTINATION: it exists because this package resolves an import
    // differently from the package the bytes came from.
    rewrites: z
      .array(
        z
          .object({
            file: z.string().regex(FILE_NAME, 'must be one safe filename'),
            from: z.string().min(1),
            to: z.string().min(1),
          })
          .strict(),
      )
      .min(1)
      .optional(),
    // Two sources of truth: `source` decides which files exist, `deployed` what the files it publishes hold.
    deployed: deployedSchema.optional(),
    deployedFromOlder: z.array(deployedFromOlderSchema).min(1).optional(),
    // The values VENDD-01 lists.
    reason: z.enum(['no-package', 'dev-package', 'source-commit']),
    note: z.string().min(1).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.files !== undefined && new Set(value.files).size !== value.files.length) {
      context.addIssue({ code: 'custom', path: ['files'], message: 'must not contain duplicate filenames' });
    }
    if (value.deployed !== undefined && typeof value.source === 'string') {
      context.addIssue({
        code: 'custom',
        path: ['deployed'],
        message: 'only a pinned copy can take its content from a deployed tree',
      });
    }
    if (value.deployedFromOlder !== undefined && value.deployed === undefined) {
      context.addIssue({ code: 'custom', path: ['deployedFromOlder'], message: 'deployedFromOlder needs deployed' });
    }
    const listed = new Set<string>();
    for (const file of (value.deployedFromOlder ?? []).flatMap((older) => older.files)) {
      if (listed.has(file)) {
        context.addIssue({
          code: 'custom',
          path: ['deployedFromOlder'],
          message: `${file} is listed in two elements of deployedFromOlder`,
        });
      }
      listed.add(file);
    }
    if (value.renamed !== undefined) {
      const entries = Object.entries(value.renamed);
      if (entries.length === 0) {
        context.addIssue({ code: 'custom', path: ['renamed'], message: 'must not be empty — omit it instead' });
      }
      if (typeof value.source !== 'string') {
        context.addIssue({
          code: 'custom',
          path: ['renamed'],
          message: 'only a local (in-repository) copy can be renamed',
        });
      }
      for (const [file, from] of entries) {
        if (!(value.files ?? []).includes(file)) {
          context.addIssue({ code: 'custom', path: ['renamed', file], message: 'must name a file listed in `files`' });
        }
        if (file === from) {
          context.addIssue({ code: 'custom', path: ['renamed', file], message: 'renames a file to its own name' });
        }
      }
      if (new Set(entries.map(([, from]) => from)).size !== entries.length) {
        context.addIssue({
          code: 'custom',
          path: ['renamed'],
          message: 'two destination files name the same source file',
        });
      }
    }
  });

const packageEntrySchema = z
  .object({
    kind: z.enum(packageKinds),
    type: z.enum(['cjs', 'esm', 'dual']),
    browser: z.boolean(),
    name: z.string().min(1).optional(),
    member: z.boolean(),
    memberOf: z
      .string()
      .regex(PACKAGE_KEY, 'must be a canonical package key, relative to the workspace root')
      .optional(),
    private: z.boolean().optional(),
    publishedRelPath: z.string().regex(PREFIXED_PATH, 'must be a safe path with a leading ./').optional(),
    dependencyGroup: z.string().regex(UNPREFIXED_PATH, 'must be a safe relative path').optional(),
    dependencyExceptions: z.array(z.string().min(1)).min(1).superRefine(uniqueStrings).optional(),
    consumerTests: consumerTestsSchema.optional(),
    distribution: distributionSchema.optional(),
    vendored: z.array(vendoredElementSchema).min(1).optional(),
    generated: z.array(generatedElementSchema).min(1).optional(),
    note: z.string().min(1).optional(),
  })
  .strict()
  .superRefine((entry, context) => {
    // `member` means "member of SOME installation root"; `memberOf` names which (default: '.', the
    // workspace root). A cluster root (a non-'.' workspace-root entry) is itself never a member.
    if (entry.memberOf !== undefined && !entry.member) {
      issue(context, ['memberOf'], 'only a workspace member can declare which installation root it belongs to');
    }
    if (entry.memberOf === '.') {
      issue(context, ['memberOf'], "'.' is the default installation root — omit memberOf");
    }

    if (entry.generated !== undefined) {
      const paths = entry.generated.map((element) => element.relPath);
      if (new Set(paths).size !== paths.length) issue(context, ['generated'], 'must not contain duplicate relPath');
    }

    if (entry.vendored !== undefined) {
      const serialized = entry.vendored.map((element) => JSON.stringify(element));
      if (new Set(serialized).size !== serialized.length) {
        issue(context, ['vendored'], 'must not contain duplicate elements');
      }
    }

    if (entry.kind === 'published') {
      requireName(entry, context);
      if (entry.private !== undefined) issue(context, ['private'], "a published package must omit 'private'");
    } else if (entry.consumerTests !== undefined) {
      issue(context, ['consumerTests'], 'only a published package can select its consumer tests');
    }

    if (entry.consumerTests !== undefined && entry.distribution?.npm === undefined) {
      issue(context, ['consumerTests'], 'consumer tests are registered only on npm-distributed packages');
    }
    if (entry.consumerTests?.cjs !== undefined && entry.type === 'esm') {
      issue(context, ['consumerTests', 'cjs'], 'an ESM-only package does not require a CJS consumer');
    }
    if (entry.consumerTests?.esm !== undefined && entry.type === 'cjs') {
      issue(context, ['consumerTests', 'esm'], 'a CJS-only package does not require an ESM consumer');
    }

    if (entry.distribution !== undefined && entry.kind !== 'published') {
      issue(context, ['distribution'], 'only a published payload has a distribution');
    }

    if (entry.kind === 'dev' || entry.kind === 'shared-helper' || entry.kind === 'internal-consumer') {
      requireName(entry, context);
      if (entry.private !== true) issue(context, ['private'], `${entry.kind} must set private: true`);
      if (entry.member !== true) issue(context, ['member'], `${entry.kind} must be a workspace member`);
      if (entry.name !== undefined && !entry.name.endsWith('-dev')) {
        issue(context, ['name'], `${entry.kind} names must end in -dev`);
      }
    }

    if (entry.kind === 'dev') {
      if (entry.publishedRelPath === undefined) {
        issue(context, ['publishedRelPath'], 'a dev package must identify its published payload');
      } else if (!entry.publishedRelPath.endsWith('/pkg')) {
        issue(context, ['publishedRelPath'], 'a dev package payload path must end in /pkg');
      }
    } else if (entry.publishedRelPath !== undefined) {
      issue(context, ['publishedRelPath'], 'only a dev package can own a published payload');
    }

    if (entry.kind === 'standalone') {
      requireName(entry, context);
      if (entry.member) issue(context, ['member'], 'a standalone project cannot be a workspace member');
    }

    if (entry.kind === 'non-package') {
      if (entry.member) issue(context, ['member'], 'a non-package cannot be a workspace member');
      forbid(entry.name, context, 'name', 'a non-package has no package name');
      forbid(entry.dependencyGroup, context, 'dependencyGroup', 'a non-package has no dependency group');
      forbid(entry.dependencyExceptions, context, 'dependencyExceptions', 'a non-package has no dependencies');
      forbid(entry.consumerTests, context, 'consumerTests', 'a non-package cannot select consumer tests');
      forbid(entry.vendored, context, 'vendored', 'a non-package cannot own vendored content');
      forbid(entry.generated, context, 'generated', 'a non-package cannot own generated content: its package does');
    }

    if (entry.kind === 'workspace-root') {
      requireName(entry, context);
      if (entry.private !== true) issue(context, ['private'], 'a workspace root must set private: true');
      if (entry.member) issue(context, ['member'], 'a workspace root is an installation root, never a member');
      forbid(entry.dependencyGroup, context, 'dependencyGroup', 'a workspace root has no dependency group');
      forbid(entry.dependencyExceptions, context, 'dependencyExceptions', 'a workspace root cannot carry exceptions');
      forbid(entry.consumerTests, context, 'consumerTests', 'a workspace root cannot select consumer tests');
      forbid(entry.vendored, context, 'vendored', 'a workspace root cannot own vendored content');
    }
  });

/** The names of environment variables. `check env-vars` holds them to the sources: order, form and use. */
const envVarNamesSchema = z.array(z.string().min(1));

const npmManifestSchema = z
  .object({
    $schema: z.literal('./fhevm-npm/schemas/npm-manifest.schema.json').optional(),
    inventory: inventorySchema.optional(),
    dependencies: dependencyPolicySchema.optional(),
    foundry: foundryPolicySchema.optional(),
    tarballs: tarballsPolicySchema.optional(),
    generations: generationsSchema.optional(),
    envVarNames: envVarNamesSchema.optional(),
    toolEnvVarNames: envVarNamesSchema.optional(),
    packageJson: packageJsonPolicySchema,
    vendoring: vendoringPolicySchema.optional(),
    versioning: versioningPolicySchema.optional(),
    consumerTests: consumerTestsPolicySchema.optional(),
    lockfiles: lockfilesPolicySchema.optional(),
    tooling: toolingPolicySchema.optional(),
    documentation: docsPolicySchema.optional(),
    packages: z.record(
      z.string().regex(PACKAGE_KEY, 'must be a canonical package key, relative to the workspace root'),
      packageEntrySchema,
    ),
  })
  .strict()
  .superRefine((manifest, context) => {
    const root = manifest.packages['.'];
    if (root === undefined) {
      issue(context, ['packages', '.'], 'the workspace-root entry is required');
    } else if (root.kind !== 'workspace-root') {
      issue(context, ['packages', '.', 'kind'], 'the . entry must have kind workspace-root');
    }

    for (const [family, pair] of Object.entries(manifest.generations ?? {})) {
      const roles: readonly (readonly [readonly string[], string | undefined])[] = [
        [['current'], pair.current],
        [['previous', 'path'], pair.previous?.path],
      ];
      for (const [role, key] of roles) {
        if (key === undefined) continue;
        const entry = manifest.packages[key];
        if (entry === undefined) {
          issue(context, ['generations', family, ...role], `'${key}' is not a manifest package`);
        } else if (entry.kind !== 'dev') {
          issue(context, ['generations', family, ...role], `'${key}' is not a dev package (kind: ${entry.kind})`);
        }
        if (!key.startsWith(`./${family}/`)) {
          issue(context, ['generations', family, ...role], `'${key}' does not live under ./${family}/`);
        }
      }
      if (pair.previous !== undefined && pair.previous.path === pair.current) {
        issue(
          context,
          ['generations', family, 'previous', 'path'],
          'the previous generation must differ from the current one',
        );
      }
    }

    for (const [key, entry] of Object.entries(manifest.packages)) {
      // A non-'.' workspace-root is an installation-root CLUSTER (its own npm workspace: own lock, own
      // hoisting — one hardhat major per root). Members point at it with memberOf.
      if (entry.memberOf !== undefined && entry.memberOf !== '.') {
        const root = manifest.packages[entry.memberOf];
        if (root === undefined || root.kind !== 'workspace-root') {
          issue(context, ['packages', key, 'memberOf'], `'${entry.memberOf}' is not a workspace-root entry`);
        } else if (!key.startsWith(`${entry.memberOf}/`)) {
          issue(context, ['packages', key, 'memberOf'], 'a member must live inside its installation root');
        }
      }
      for (const exception of entry.dependencyExceptions ?? []) {
        if (!(manifest.dependencies?.forbidden ?? []).includes(exception)) {
          issue(
            context,
            ['packages', key, 'dependencyExceptions'],
            `'${exception}' is not listed in dependencies.forbidden`,
          );
        }
      }
      for (const { moduleKind, consumerKey } of registeredConsumers(entry)) {
        const consumer = manifest.packages[consumerKey];
        if (consumer === undefined) {
          issue(context, ['packages', key, 'consumerTests', moduleKind], `'${consumerKey}' is not a manifest package`);
          continue;
        }
        if (consumerKey === key) {
          issue(context, ['packages', key, 'consumerTests', moduleKind], 'a package cannot consume itself');
        }
        if (moduleKind === 'cjs' && consumer.type === 'esm') {
          issue(context, ['packages', key, 'consumerTests', moduleKind], `'${consumerKey}' does not support CJS`);
        }
        if (moduleKind === 'esm' && consumer.type === 'cjs') {
          issue(context, ['packages', key, 'consumerTests', moduleKind], `'${consumerKey}' does not support ESM`);
        }
      }
    }
  });

export type PackageKind = (typeof packageKinds)[number];
export type NpmManifestEntry = z.infer<typeof packageEntrySchema>;
export type NpmManifest = z.infer<typeof npmManifestSchema>;
export type ConsumerModuleKind = 'cjs' | 'esm';

export interface ConsumerRegistration {
  readonly moduleKind: ConsumerModuleKind;
  readonly consumerKey: string;
}

/**
 * The consumer keys an entry registers for one module format, in manifest order. This is the ONLY reader
 * of the field: every validator and the runner go through it, so they cannot disagree about what is
 * registered.
 */
export function registeredConsumerKeys(entry: NpmManifestEntry, moduleKind: ConsumerModuleKind): readonly string[] {
  return entry.consumerTests?.[moduleKind] ?? [];
}

/** Every registration of an entry, CJS first, each format in manifest order. */
export function registeredConsumers(entry: NpmManifestEntry): readonly ConsumerRegistration[] {
  return (['cjs', 'esm'] as const).flatMap((moduleKind) =>
    registeredConsumerKeys(entry, moduleKind).map((consumerKey) => ({ moduleKind, consumerKey })),
  );
}

export class ManifestValidationError extends Error {
  readonly file: string;

  constructor(file: string, message: string) {
    super(`${file}: ${message}`);
    this.name = 'ManifestValidationError';
    this.file = file;
  }
}

/** One reason the loader rejects a manifest: the path of the value in the manifest, and the message. */
export type NpmManifestIssue = {
  readonly path: readonly string[];
  readonly message: string;
};

/**
 * Every reason the loader rejects `value`, or none when it accepts it. `parseNpmManifest` throws on the same
 * reasons, as one message.
 */
export function npmManifestIssues(value: unknown): readonly NpmManifestIssue[] {
  const result = npmManifestSchema.safeParse(value);
  if (result.success) return [];

  return result.error.issues.map((zodIssue: z.core.$ZodIssue) => ({
    path: zodIssue.path.map((segment: PropertyKey) => String(segment)),
    message: zodIssue.message,
  }));
}

export function parseNpmManifest(value: unknown): NpmManifest {
  const result = npmManifestSchema.safeParse(value);
  if (!result.success) throw new ManifestValidationError('npm-manifest.json', z.prettifyError(result.error));
  return result.data;
}

export function loadNpmManifest(file: string): NpmManifest {
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(file, 'utf8')) as unknown;
  } catch (error) {
    throw new ManifestValidationError(file, `unable to parse JSON: ${errorMessage(error)}`);
  }

  try {
    return parseNpmManifest(value);
  } catch (error) {
    if (error instanceof ManifestValidationError) {
      throw new ManifestValidationError(file, error.message.replace(/^npm-manifest\.json:\s*/, ''));
    }
    throw error;
  }
}

function requireName(entry: { readonly name?: string }, context: z.RefinementCtx): void {
  if (entry.name === undefined) issue(context, ['name'], 'a package name is required for this kind');
}

function forbid(value: unknown, context: z.RefinementCtx, field: string, message: string): void {
  if (value !== undefined) issue(context, [field], message);
}

function issue(context: z.RefinementCtx, path: readonly PropertyKey[], message: string): void {
  context.addIssue({ code: 'custom', path: [...path], message });
}

function uniqueStrings(values: readonly string[], context: z.RefinementCtx): void {
  if (new Set(values).size !== values.length) {
    context.addIssue({ code: 'custom', message: 'must not contain duplicate values' });
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
