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
 * How a payload reaches the outside world. Orthogonal to `kind`, because the two do not correlate: a
 * payload can be published to npm, mirrored to a public repository, or both — `host-contracts-cleartext`
 * is npm-published and will also be mirrored, while `fhevm-hardhat-template` is only ever mirrored.
 *
 * Omitted means `["npm"]`, so every pre-existing entry keeps its meaning. The `pack:tarball` requirement
 * reads this now; the remaining rules that should key off it (own lockfile, sibling deps by plain version,
 * publint/consumer/build) still test `kind` and are deliberately unwired until each one's question is settled.
 */
export const distributionChannels = ['npm', 'mirror'] as const;

const distributionSchema = z.array(z.enum(distributionChannels)).min(1).superRefine(_uniqueStrings);
// The registry of consumer tests: per module format, the keys of the manifest packages that consume this
// payload as that format. A format may register several suites, so the value is always an array.
const consumerKeySchema = z.string().regex(PREFIXED_PATH, 'must be a safe path with a leading ./');
const consumerRegistrationSchema = z
  .array(consumerKeySchema)
  .min(1, 'must register at least one consumer')
  .superRefine(_uniqueStrings);
const consumerTestsSchema = z
  .object({
    cjs: consumerRegistrationSchema.optional(),
    esm: consumerRegistrationSchema.optional(),
  })
  .strict()
  .refine(
    (value: { readonly cjs?: string[] | undefined; readonly esm?: string[] | undefined }) =>
      value.cjs !== undefined || value.esm !== undefined,
    'must select at least one consumer',
  );

const mirrorSchema = z
  .object({
    repository: z.string().regex(HTTPS_URL, 'must be a canonical HTTPS repository URL'),
  })
  .strict();

const inventorySchema = z
  .object({
    exclude: z
      .array(z.string().regex(PREFIXED_PATH, 'must be a safe path with a leading ./'))
      .superRefine((paths: string[], context: z.RefinementCtx<string[]>) => {
        if (new Set(paths).size !== paths.length) {
          context.addIssue({
            code: 'custom',
            message: 'must not contain duplicate paths',
          });
        }
      }),
  })
  .strict();

const dependencyPolicySchema = z
  .object({
    forbidden: z.array(z.string().min(1)).min(1).superRefine(_uniqueStrings),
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
      .refine((value: Record<string, string>) => Object.keys(value).length > 0, 'must pin at least one package')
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
    relPath: z.string().regex(/^\.\/[^.]/, 'must be an sdk-relative path such as ./tarballs'),
  })
  .strict();

/**
 * One multi-generation package family: which dev package is <vN>, the current generation every consumer
 * depends on, and which is <vN-1>, kept only so <vN>'s upgrade path from it can be built and tested.
 * Keyed by the family's directory below sdk/ (`host-contracts-cleartext`). Cross-entry rules — both
 * values exist, are `dev` packages, live under the family directory, and differ — are in the manifest
 * refinement, because they need `packages`.
 */
const generationPairSchema = z
  .object({
    current: z.string().regex(PACKAGE_KEY, 'must be a canonical sdk-relative package key'),
    previous: z.string().regex(PACKAGE_KEY, 'must be a canonical sdk-relative package key').optional(),
  })
  .strict();

const generationsSchema = z
  .record(z.string().regex(UNPREFIXED_PATH, 'a family is a safe directory path below sdk/'), generationPairSchema)
  .refine(
    (families: Record<string, GenerationPair>) => Object.keys(families).length > 0,
    'must name at least one package family',
  );

const packageJsonFieldNamesSchema = z
  .array(z.string().regex(/^[A-Za-z][A-Za-z0-9._-]*$/, 'must be a top-level package.json field name'))
  .superRefine(_uniqueStrings);

const packageJsonKindPolicySchema = z
  .object({
    required: packageJsonFieldNamesSchema,
    excluded: packageJsonFieldNamesSchema,
  })
  .strict()
  .superRefine((policy: PackageJsonKindPolicy, context: z.RefinementCtx<PackageJsonKindPolicy>) => {
    for (const field of policy.required) {
      if (policy.excluded.includes(field))
        _issue(context, ['excluded'], `'${field}' cannot be both required and excluded`);
    }
  });

const packageJsonPolicySchema = z
  .object({
    published: packageJsonKindPolicySchema.optional(),
    dev: packageJsonKindPolicySchema.optional(),
    'shared-helper': packageJsonKindPolicySchema.optional(),
    'internal-consumer': packageJsonKindPolicySchema.optional(),
    standalone: packageJsonKindPolicySchema.optional(),
    'non-package': packageJsonKindPolicySchema.optional(),
    'workspace-root': packageJsonKindPolicySchema.optional(),
  })
  .strict()
  .refine((policy: object) => Object.keys(policy).length > 0, 'must define at least one package kind policy');

const pinnedSourceSchema = z
  .object({
    repository: z.string().regex(HTTPS_URL, 'must be an HTTPS repository URL'),
    tag: z.string().min(1),
    commit: z.string().regex(/^[0-9a-f]{40}$/, 'must be a full lowercase commit SHA'),
    from: z.string().regex(UNPREFIXED_PATH, 'must be a safe repository-relative path'),
    // Optional so a new pin can be added before its copies exist; the checks report an absent digest
    // rather than the schema refusing the file, which would make bootstrapping a pin impossible.
    digest: z
      .string()
      .regex(/^sha256-[A-Za-z0-9+/]+={0,2}$/, 'must be a sha256- digest as `sync vendored` prints it')
      .optional(),
    // `sync vendored --ci` checks these copies against `digest` only, without downloading upstream: for a
    // repository CI cannot read. Locally, without `--ci`, they are still compared with upstream.
    ci: z.literal('digest-only').optional(),
    // Files of `from` deliberately not vendored. Each must exist there, so a stale exclusion is reported.
    exclude: z
      .array(z.string().regex(UNPREFIXED_PATH, 'must be a safe path relative to `from`'))
      .min(1)
      .superRefine(_uniqueStrings)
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
      .superRefine((folders: string[], context: z.RefinementCtx<string[]>) => {
        if (new Set(folders).size !== folders.length) {
          context.addIssue({
            code: 'custom',
            message: 'must not contain duplicate folders',
          });
        }
      }),
  })
  .strict();

// Deployed files that are `source` code from an older release than `source`'s, at that release's commit.
const deployedFromOlderSchema = z
  .object({
    tag: z.string().min(1),
    commit: COMMIT_SHA,
    files: z
      .array(z.string().regex(UNPREFIXED_PATH, 'must be a safe path relative to `from`'))
      .min(1)
      .superRefine(_uniqueStrings),
  })
  .strict();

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
    reason: z.string().min(1),
  })
  .strict()
  .superRefine((value: VendoredEntry, context: z.RefinementCtx<VendoredEntry>) => {
    if (value.files !== undefined && new Set(value.files).size !== value.files.length) {
      context.addIssue({
        code: 'custom',
        path: ['files'],
        message: 'must not contain duplicate filenames',
      });
    }
    if (value.deployed !== undefined && typeof value.source === 'string') {
      context.addIssue({
        code: 'custom',
        path: ['deployed'],
        message: 'only a pinned copy can take its content from a deployed tree',
      });
    }
    if (value.deployedFromOlder !== undefined && value.deployed === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['deployedFromOlder'],
        message: 'deployedFromOlder needs deployed',
      });
    }
    const listed = new Set<string>();
    for (const file of (value.deployedFromOlder ?? []).flatMap((older: DeployedFromOlderElement) => older.files)) {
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
        context.addIssue({
          code: 'custom',
          path: ['renamed'],
          message: 'must not be empty — omit it instead',
        });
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
          context.addIssue({
            code: 'custom',
            path: ['renamed', file],
            message: 'must name a file listed in `files`',
          });
        }
        if (file === from) {
          context.addIssue({
            code: 'custom',
            path: ['renamed', file],
            message: 'renames a file to its own name',
          });
        }
      }
      if (new Set(entries.map(([, from]: [string, string]) => from)).size !== entries.length) {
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
    memberOf: z.string().regex(PACKAGE_KEY, 'must be a canonical sdk-relative package key').optional(),
    private: z.boolean().optional(),
    publishedRelPath: z.string().regex(PREFIXED_PATH, 'must be a safe path with a leading ./').optional(),
    dependencyGroup: z.string().regex(UNPREFIXED_PATH, 'must be a safe relative path').optional(),
    dependencyExceptions: z.array(z.string().min(1)).min(1).superRefine(_uniqueStrings).optional(),
    consumerTests: consumerTestsSchema.optional(),
    distribution: distributionSchema.optional(),
    mirror: mirrorSchema.optional(),
    vendored: z.array(vendoredElementSchema).min(1).optional(),
    note: z.string().min(1).optional(),
  })
  .strict()
  .superRefine((entry: NpmManifestEntry, context: z.RefinementCtx<NpmManifestEntry>) => {
    // `member` means "member of SOME installation root"; `memberOf` names which (default: '.', the sdk
    // root workspace). A cluster root (a non-'.' workspace-root entry) is itself never a member.
    if (entry.memberOf !== undefined && !entry.member) {
      _issue(context, ['memberOf'], 'only a workspace member can declare which installation root it belongs to');
    }
    if (entry.memberOf === '.') {
      _issue(context, ['memberOf'], "'.' is the default installation root — omit memberOf");
    }

    if (entry.vendored !== undefined) {
      const serialized = entry.vendored.map((element: VendoredEntry) => JSON.stringify(element));
      if (new Set(serialized).size !== serialized.length) {
        _issue(context, ['vendored'], 'must not contain duplicate elements');
      }
    }

    if (entry.kind === 'published') {
      _requireName(entry, context);
      if (entry.private !== undefined) _issue(context, ['private'], "a published package must omit 'private'");
    } else if (entry.consumerTests !== undefined) {
      _issue(context, ['consumerTests'], 'only a published package can select its consumer tests');
    }

    if (entry.consumerTests !== undefined && entry.distribution?.includes('npm') === false) {
      _issue(context, ['consumerTests'], 'consumer tests are registered only on npm-distributed packages');
    }
    if (entry.consumerTests?.cjs !== undefined && entry.type === 'esm') {
      _issue(context, ['consumerTests', 'cjs'], 'an ESM-only package does not require a CJS consumer');
    }
    if (entry.consumerTests?.esm !== undefined && entry.type === 'cjs') {
      _issue(context, ['consumerTests', 'esm'], 'a CJS-only package does not require an ESM consumer');
    }

    // `distribution` describes a payload, and the 'mirror' channel and the `mirror` block are two halves
    // of one fact, so neither may appear without the other.
    if (entry.distribution !== undefined && entry.kind !== 'published') {
      _issue(context, ['distribution'], 'only a published payload has distribution channels');
    }
    if (entry.distribution?.includes('mirror') === true && entry.mirror === undefined) {
      _issue(context, ['mirror'], "the 'mirror' channel requires a mirror repository");
    }
    if (entry.mirror !== undefined && entry.distribution?.includes('mirror') === false) {
      _issue(context, ['distribution'], "a mirrored package must list the 'mirror' channel");
    }

    if (entry.kind === 'dev' || entry.kind === 'shared-helper' || entry.kind === 'internal-consumer') {
      _requireName(entry, context);
      if (entry.private !== true) _issue(context, ['private'], `${entry.kind} must set private: true`);
      if (entry.member !== true) _issue(context, ['member'], `${entry.kind} must be a workspace member`);
      if (entry.name !== undefined && !entry.name.endsWith('-dev')) {
        _issue(context, ['name'], `${entry.kind} names must end in -dev`);
      }
    }

    if (entry.kind === 'dev') {
      if (entry.publishedRelPath === undefined) {
        _issue(context, ['publishedRelPath'], 'a dev package must identify its published payload');
      } else if (!entry.publishedRelPath.endsWith('/pkg')) {
        _issue(context, ['publishedRelPath'], 'a dev package payload path must end in /pkg');
      }
    } else if (entry.publishedRelPath !== undefined) {
      _issue(context, ['publishedRelPath'], 'only a dev package can own a published payload');
    }

    if (entry.kind === 'standalone') {
      _requireName(entry, context);
      if (entry.member) _issue(context, ['member'], 'a standalone project cannot be a workspace member');
    }

    if (entry.kind === 'non-package') {
      if (entry.member) _issue(context, ['member'], 'a non-package cannot be a workspace member');
      _forbid({
        value: entry.name,
        context,
        field: 'name',
        message: 'a non-package has no package name',
      });
      _forbid({
        value: entry.dependencyGroup,
        context,
        field: 'dependencyGroup',
        message: 'a non-package has no dependency group',
      });
      _forbid({
        value: entry.dependencyExceptions,
        context,
        field: 'dependencyExceptions',
        message: 'a non-package has no dependencies',
      });
      _forbid({
        value: entry.consumerTests,
        context,
        field: 'consumerTests',
        message: 'a non-package cannot select consumer tests',
      });
      _forbid({
        value: entry.mirror,
        context,
        field: 'mirror',
        message: 'a non-package cannot be mirrored',
      });
      _forbid({
        value: entry.vendored,
        context,
        field: 'vendored',
        message: 'a non-package cannot own vendored content',
      });
    }

    if (entry.kind === 'workspace-root') {
      _requireName(entry, context);
      if (entry.private !== true) _issue(context, ['private'], 'a workspace root must set private: true');
      if (entry.member) _issue(context, ['member'], 'a workspace root is an installation root, never a member');
      _forbid({
        value: entry.dependencyGroup,
        context,
        field: 'dependencyGroup',
        message: 'a workspace root has no dependency group',
      });
      _forbid({
        value: entry.dependencyExceptions,
        context,
        field: 'dependencyExceptions',
        message: 'a workspace root cannot carry exceptions',
      });
      _forbid({
        value: entry.consumerTests,
        context,
        field: 'consumerTests',
        message: 'a workspace root cannot select consumer tests',
      });
      _forbid({
        value: entry.mirror,
        context,
        field: 'mirror',
        message: 'a workspace root cannot be mirrored',
      });
      _forbid({
        value: entry.vendored,
        context,
        field: 'vendored',
        message: 'a workspace root cannot own vendored content',
      });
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
    packages: z.record(
      z.string().regex(PACKAGE_KEY, 'must be a canonical sdk-relative package key'),
      packageEntrySchema,
    ),
  })
  .strict()
  .superRefine((manifest: NpmManifest, context: z.RefinementCtx<NpmManifest>) => {
    const root = manifest.packages['.'];
    if (root === undefined) {
      _issue(context, ['packages', '.'], 'the workspace-root entry is required');
    } else if (root.kind !== 'workspace-root') {
      _issue(context, ['packages', '.', 'kind'], 'the . entry must have kind workspace-root');
    }

    for (const [family, pair] of Object.entries(manifest.generations ?? {})) {
      const roles: readonly (readonly ['current' | 'previous', string | undefined])[] = [
        ['current', pair.current],
        ['previous', pair.previous],
      ];
      for (const [role, key] of roles) {
        if (key === undefined) continue;
        const entry = manifest.packages[key];
        if (entry === undefined) {
          _issue(context, ['generations', family, role], `'${key}' is not a manifest package`);
        } else if (entry.kind !== 'dev') {
          _issue(context, ['generations', family, role], `'${key}' is not a dev package (kind: ${entry.kind})`);
        }
        if (!key.startsWith(`./${family}/`)) {
          _issue(context, ['generations', family, role], `'${key}' does not live under ./${family}/`);
        }
      }
      if (pair.previous !== undefined && pair.previous === pair.current) {
        _issue(
          context,
          ['generations', family, 'previous'],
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
          _issue(context, ['packages', key, 'memberOf'], `'${entry.memberOf}' is not a workspace-root entry`);
        } else if (!key.startsWith(`${entry.memberOf}/`)) {
          _issue(context, ['packages', key, 'memberOf'], 'a member must live inside its installation root');
        }
      }
      for (const exception of entry.dependencyExceptions ?? []) {
        if (!(manifest.dependencies?.forbidden ?? []).includes(exception)) {
          _issue(
            context,
            ['packages', key, 'dependencyExceptions'],
            `'${exception}' is not listed in dependencies.forbidden`,
          );
        }
      }
      for (const { moduleKind, consumerKey } of registeredConsumers(entry)) {
        const consumer = manifest.packages[consumerKey];
        if (consumer === undefined) {
          _issue(context, ['packages', key, 'consumerTests', moduleKind], `'${consumerKey}' is not a manifest package`);
          continue;
        }
        if (consumerKey === key) {
          _issue(context, ['packages', key, 'consumerTests', moduleKind], 'a package cannot consume itself');
        }
        if (moduleKind === 'cjs' && consumer.type === 'esm') {
          _issue(context, ['packages', key, 'consumerTests', moduleKind], `'${consumerKey}' does not support CJS`);
        }
        if (moduleKind === 'esm' && consumer.type === 'cjs') {
          _issue(context, ['packages', key, 'consumerTests', moduleKind], `'${consumerKey}' does not support ESM`);
        }
      }
    }
  });

type PackageJsonKindPolicy = z.infer<typeof packageJsonKindPolicySchema>;
type DeployedFromOlderElement = z.infer<typeof deployedFromOlderSchema>;
export type GenerationPair = z.infer<typeof generationPairSchema>;
export type VendoredEntry = z.infer<typeof vendoredElementSchema>;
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

/**
 * Every registration of an entry, CJS first, each format in manifest order.
 */
export function registeredConsumers(entry: NpmManifestEntry): readonly ConsumerRegistration[] {
  return (['cjs', 'esm'] as const).flatMap((moduleKind: 'cjs' | 'esm') =>
    registeredConsumerKeys(entry, moduleKind).map((consumerKey: string) => ({
      moduleKind,
      consumerKey,
    })),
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
    throw new ManifestValidationError(file, `unable to parse JSON: ${_errorMessage(error)}`);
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

function _requireName(entry: { readonly name?: string }, context: z.RefinementCtx): void {
  if (entry.name === undefined) _issue(context, ['name'], 'a package name is required for this kind');
}

type ForbidParameters = {
  readonly value: unknown;
  readonly context: z.RefinementCtx;
  readonly field: string;
  readonly message: string;
};

function _forbid(params: ForbidParameters): void {
  const { value, context, field, message } = params;

  if (value !== undefined) _issue(context, [field], message);
}

function _issue(context: z.RefinementCtx, path: readonly PropertyKey[], message: string): void {
  context.addIssue({
    code: 'custom',
    path: [...path],
    message,
  });
}

function _uniqueStrings(values: readonly string[], context: z.RefinementCtx): void {
  if (new Set(values).size !== values.length) {
    context.addIssue({
      code: 'custom',
      message: 'must not contain duplicate values',
    });
  }
}

function _errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
