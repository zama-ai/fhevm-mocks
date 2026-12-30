// The repository is public, and a version that ships stays readable for good. So no file may hold a secret, nor an
// address or a folder that only the team can open. secret-shapes.ts says what those look like.
//
// Some values look like a secret and are public on purpose, as the recovery phrase of a test chain. They are in
// accepted-secrets.config.json, each with the files it may be in, its origin and its reason. An entry that matches
// nothing fails too, so the list never holds more than what is there.
//
// The check reads every file that git tracks or would track, generated and vendored ones included, because they
// ship. It does not read the git history, nor a file that git ignores.

import type { Violation } from '../diagnostics.ts';
import type { SecretHit } from './secret-shapes.ts';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, matchesGlob } from 'node:path';
import { gitVisibleFiles } from '../repository.ts';
import { secretHitsOfFile, shownValue } from './secret-shapes.ts';

const RULE = 'QAR-14b';

export const ACCEPTED_SECRETS_FILE = 'accepted-secrets.config.json';

/** One value that is public on purpose. */
export type AcceptedSecret = {
  readonly value: string;
  /** The files that may hold the value, as globs from the root of the workspace. */
  readonly files: readonly string[];
  readonly origin: string;
  readonly reason: string;
};

export type SecretsInspection = {
  readonly checkedFiles: readonly string[];
  /** One line for each hit that the list accepts. */
  readonly acceptedHits: readonly string[];
  readonly violations: readonly Violation[];
};

type FoundSecret = {
  readonly path: string;
  readonly hit: SecretHit;
};

export function inspectSecrets(workspaceRoot: string): SecretsInspection {
  const accepted = _readAcceptedSecrets(workspaceRoot);

  if (typeof accepted === 'string')
    return {
      checkedFiles: [],
      acceptedHits: [],
      violations: [_violation(ACCEPTED_SECRETS_FILE, accepted)],
    };

  const checkedFiles = gitVisibleFiles(workspaceRoot).filter(
    // Git still lists a file that was just deleted, and it lists a submodule as one path.
    (path: string) => statSync(join(workspaceRoot, path), { throwIfNoEntry: false })?.isFile() === true,
  );
  const found = checkedFiles.flatMap((path: string) =>
    secretHitsOfFile({
      path,
      text: readFileSync(join(workspaceRoot, path), 'utf8'),
    }).map((hit: SecretHit): FoundSecret => ({
      path,
      hit,
    })),
  );
  const isAccepted = (secret: FoundSecret): boolean =>
    accepted.some((entry: AcceptedSecret) => _accepts(entry, secret));

  return {
    checkedFiles,
    acceptedHits: found
      .filter(isAccepted)
      .map(({ path, hit }: FoundSecret) => `accepted: ./${path}:${hit.line}: ${hit.shape} ${shownValue(hit)}`),
    violations: [
      ...found.filter((secret: FoundSecret) => !isAccepted(secret)).map(_unlistedViolation),
      ..._repeatedEntries(accepted),
      ..._unusedEntries(accepted, found),
    ],
  };
}

/**
 * The entries of the list, or what is wrong with the file. Its full form is the business of its JSON schema.
 */
function _readAcceptedSecrets(workspaceRoot: string): readonly AcceptedSecret[] | string {
  const path = join(workspaceRoot, ACCEPTED_SECRETS_FILE);

  if (!existsSync(path)) return 'the file is missing';

  let parsed: unknown;

  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    return `the file is not valid JSON: ${error instanceof Error ? error.message : String(error)}`;
  }

  const entries = (parsed as { readonly accepted?: unknown } | undefined)?.accepted;

  if (!Array.isArray(entries) || !entries.every(_isAcceptedSecret))
    return '"accepted" must be a list of entries with "value", "files", "origin" and "reason"';

  return entries;
}

function _isAcceptedSecret(entry: unknown): entry is AcceptedSecret {
  if (typeof entry !== 'object' || !entry) return false;

  const { value, files, origin, reason } = entry as Partial<Record<keyof AcceptedSecret, unknown>>;
  const isText = (text: unknown): boolean => typeof text === 'string' && text.trim() !== '';

  return [value, origin, reason].every(isText) && Array.isArray(files) && files.length > 0 && files.every(isText);
}

/**
 * Whether an entry covers a hit. The list itself holds every value it accepts.
 */
function _accepts(entry: AcceptedSecret, secret: FoundSecret): boolean {
  if (entry.value !== secret.hit.value) return false;

  return secret.path === ACCEPTED_SECRETS_FILE || entry.files.some((glob: string) => _isInFiles(secret.path, glob));
}

/**
 * `**` alone means every file: a glob leaves out the names that start with a dot.
 */
function _isInFiles(path: string, glob: string): boolean {
  return glob === '**' || matchesGlob(path, glob);
}

function _unlistedViolation({ path, hit }: FoundSecret): Violation {
  return _violation(
    path,
    `line ${hit.line}, ${hit.shape}: ${shownValue(hit)}. Remove it; if it is a real secret, revoke it too, ` +
      `because git keeps it. If it is public on purpose, the owner adds it to ${ACCEPTED_SECRETS_FILE}, with these files.`,
  );
}

function _repeatedEntries(accepted: readonly AcceptedSecret[]): readonly Violation[] {
  const values = accepted.map((entry: AcceptedSecret) => entry.value);

  return accepted
    .filter((entry: AcceptedSecret, index: number) => values.indexOf(entry.value) !== index)
    .map((entry: AcceptedSecret) =>
      _violation(ACCEPTED_SECRETS_FILE, `the value '${entry.value}' has two entries: a value has one`),
    );
}

/**
 * Each glob of each entry must cover a hit, so that an entry goes when the last value it covers goes.
 */
function _unusedEntries(accepted: readonly AcceptedSecret[], found: readonly FoundSecret[]): readonly Violation[] {
  return accepted.flatMap((entry: AcceptedSecret) => {
    const paths = found
      .filter(({ path, hit }: FoundSecret) => path !== ACCEPTED_SECRETS_FILE && hit.value === entry.value)
      .map(({ path }: FoundSecret) => path);

    return entry.files
      .filter((glob: string) => !paths.some((path: string) => _isInFiles(path, glob)))
      .map((glob: string) =>
        _violation(
          ACCEPTED_SECRETS_FILE,
          `no file of '${glob}' holds the value '${entry.value}' any more: remove it from the entry`,
        ),
      );
  });
}

function _violation(path: string, message: string): Violation {
  return {
    rule: RULE,
    packageKey: `./${path}`,
    message,
  };
}
