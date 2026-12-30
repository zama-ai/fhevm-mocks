// What a secret looks like, in the text of a file or in its name. `check secrets` (secrets.ts) runs these
// shapes on the workspace, and compares what they find with the accepted values.
//
// The shapes are broad on purpose: a value that only looks like a secret goes to the accepted values, with its
// reason. One shape cannot be broad. A private key is 64 hexadecimal digits, as every hash, storage slot and
// handle is, so it is found only next to a word that says what it is.
//
// Every repetition has a limit, so that a file with one line of a megabyte is still read in milliseconds.

export type SecretShape =
  | 'API token'
  | 'key in a URL'
  | 'password or key given a value'
  | 'personal folder'
  | 'private host'
  | 'private key'
  | 'private key block'
  | 'recovery phrase'
  | 'secret file';

export type SecretHit = {
  readonly shape: SecretShape;
  /** What the accepted values are compared with: the secret itself, a URL up to its key, a host, a folder. */
  readonly value: string;
  /** From 1. The first line for a hit in the name of the file. */
  readonly line: number;
};

export type TextFile = {
  readonly path: string;
  readonly text: string;
};

type Finder = {
  readonly shape: SecretShape;
  /** The first capture is the value; without a capture, the whole match is. */
  readonly pattern: RegExp;
  /** Refuses a match that the pattern alone cannot refuse. */
  readonly accepts?: (candidate: Candidate) => boolean;
};

type Candidate = {
  readonly value: string;
  /** The text from the start of the line before the match to a little after the match. */
  readonly around: string;
};

/** The words, and the calls, that say that the 64 digits next to them are a private key. */
const PRIVATE_KEY_WORDS =
  /private[\s_-]?key|priv[_-]?key|(?:secret|signing|signer|deployer|admin|owner|wallet)[\s_-]?key|\bpk\b|\bwallet\(|\.(?:sign|addr|rememberKey|startBroadcast|broadcast)\(/i;

/**
 * Words of 3 to 8 letters that English prose uses all the time, and that no recovery phrase holds: none is one of
 * the 2048 words of BIP-39. `that`, `this` and `when` are, so they must never come here.
 */
const NOT_IN_RECOVERY_PHRASES =
  'the and for from its are was not has does did which whose were each reads read those their them than';

const FINDERS: readonly Finder[] = [
  {
    shape: 'private key block',
    pattern: /-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----/g,
  },
  {
    shape: 'API token',
    pattern:
      /(?<![A-Za-z0-9])(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{40,255}|glpat-[A-Za-z0-9_-]{20,64}|npm_[A-Za-z0-9]{36}|(?:AKIA|ASIA)[A-Z0-9]{16}|AIza[A-Za-z0-9_-]{35}|xox[abeprs]-[A-Za-z0-9-]{10,255}|sk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,255}|eyJ[A-Za-z0-9_-]{10,500}\.eyJ[A-Za-z0-9_-]{10,2000})/g,
  },
  // The path of a node provider: https://<host>/v3/<key>.
  {
    shape: 'key in a URL',
    pattern: /(?:https?|wss?):\/\/[^\s"'`<>()]{1,200}\/v\d\/[A-Za-z0-9_-]{20,128}/g,
    accepts: _hasDigit,
  },
  // The providers that put the key straight after the host, or after a word.
  {
    shape: 'key in a URL',
    pattern:
      /(?:https?|wss?):\/\/[A-Za-z0-9.-]{0,100}(?:quiknode\.pro|ankr\.com|blastapi\.io|drpc\.org|chainstack\.com|discord\.com)\/(?:[a-z0-9_-]{1,30}\/){0,4}[A-Za-z0-9_-]{20,128}/g,
    accepts: _hasDigit,
  },
  {
    shape: 'key in a URL',
    pattern: /[?&](?:api[-_]?key|access[-_]?token|auth|key|secret|token|dkey)=[A-Za-z0-9_-]{12,255}/gi,
    accepts: _hasDigit,
  },
  // https://<user>:<password>@<host>, but not a password that a variable holds.
  {
    shape: 'key in a URL',
    pattern: /\b[a-z][a-z0-9+]{1,10}:\/\/[^\s/:@"'`<>${}]{1,80}:[^\s/@"'`<>${}]{1,80}@/g,
  },
  {
    shape: 'private key',
    pattern: /(?<![0-9a-zA-Z])(?:0x)?[0-9a-fA-F]{64}(?![0-9a-zA-Z])/g,
    accepts: ({ around }: Candidate) => PRIVATE_KEY_WORDS.test(around),
  },
  {
    shape: 'recovery phrase',
    pattern: _recoveryPhrasePattern(),
  },
  // A quoted value, or a bare one as in a .env file. A bare word without a digit is the name of a variable.
  {
    shape: 'password or key given a value',
    pattern:
      /(?:passw(?:or)?d|passphrase|secret|token|api[-_]?key|private[-_]?key)["']?\s{0,3}[:=]\s{0,3}["'`]([^\s"'`${}<>]{8,255})["'`]/gi,
    accepts: _hasDigit,
  },
  {
    shape: 'password or key given a value',
    pattern: /(?:PASSWORD|PASSPHRASE|SECRET|TOKEN|API_?KEY|PRIVATE_?KEY)=([A-Za-z0-9+/_=-]{12,255})(?![A-Za-z0-9.(])/g,
    accepts: _hasDigit,
  },
  // The hosts of the team's own tools: a public reader cannot open them.
  {
    shape: 'private host',
    pattern:
      /(?<![A-Za-z0-9.-])((?:[A-Za-z0-9-]{1,63}\.){0,5}(?:firewall\.socket\.dev|notion\.so|notion\.site|slack\.com|atlassian\.net|linear\.app|docs\.google\.com|drive\.google\.com))(?![A-Za-z0-9.-])/g,
  },
  // A name or an address that only a private network resolves.
  {
    shape: 'private host',
    pattern:
      /(?:https?|wss?|ssh):\/\/((?:[A-Za-z0-9-]{1,63}\.){1,5}(?:internal|corp|lan|local|intranet)|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2})(?![A-Za-z0-9.-])/g,
  },
  {
    shape: 'personal folder',
    pattern: /(?<![A-Za-z0-9_.-])(?:\/Users\/|\/home\/|[A-Z]:\\{1,2}Users\\{1,2})[A-Za-z0-9][A-Za-z0-9._-]{0,60}/g,
  },
];

/** `.env`, but not `.env.example`; a key store; the private half of an SSH key. */
const SECRET_FILE =
  /(?:^|\/)(?:\.env(?!\.(?:example|sample|template)$)(?:\.[^/]*)?|[^/]*\.(?:pem|p12|pfx|jks|keystore|key)|id_(?:rsa|dsa|ecdsa|ed25519))$/;

/**
 * Everything in a file that looks like a secret, in the order of the lines.
 */
export function secretHitsOfFile(file: TextFile): readonly SecretHit[] {
  const { path, text } = file;
  const inName: readonly SecretHit[] = SECRET_FILE.test(path)
    ? [
        {
          shape: 'secret file',
          value: path,
          line: 1,
        },
      ]
    : [];
  const inText = FINDERS.flatMap((finder: Finder) => _hitsOf(finder, text));

  return [...inName, ..._withoutRepeats(inText)];
}

/**
 * The value as a report may print it. The logs of the CI are public, so a secret shows only its start.
 */
export function shownValue(hit: SecretHit): string {
  switch (hit.shape) {
    case 'personal folder':
    case 'private host':
    case 'private key block':
    case 'secret file':
      return hit.value;
    case 'recovery phrase':
      return `${hit.value.split(' ')[0]} … (${hit.value.split(' ').length} words)`;
    case 'key in a URL':
      return `${_hostOf(hit.value)}… (${hit.value.length} characters)`;
    case 'API token':
    case 'password or key given a value':
    case 'private key':
      return `${hit.value.slice(0, 4)}… (${hit.value.length} characters)`;
  }
}

/**
 * Twelve to 24 words of 3 to 8 letters in a row, as every BIP-39 phrase is, with none that such a phrase cannot hold.
 */
function _recoveryPhrasePattern(): RegExp {
  const word = `(?!(?:${NOT_IN_RECOVERY_PHRASES.replaceAll(' ', '|')})(?![a-z]))[a-z]{3,8}`;

  return new RegExp(`(?<![A-Za-z0-9_-])${word}(?: ${word}){11,23}(?![A-Za-z0-9_-])`, 'g');
}

function _hitsOf(finder: Finder, text: string): readonly SecretHit[] {
  return [...text.matchAll(finder.pattern)].flatMap((match: RegExpExecArray) => {
    const value = match[1] ?? match[0];
    const candidate: Candidate = {
      value,
      around: _around(text, match),
    };

    if (finder.accepts?.(candidate) === false) return [];

    return [
      {
        shape: finder.shape,
        value,
        line: _lineOf(text, match.index),
      },
    ];
  });
}

/**
 * One hit for one value on one line: `PRIVATE_KEY=0x…` is a private key, and also a key given a value.
 */
function _withoutRepeats(hits: readonly SecretHit[]): readonly SecretHit[] {
  const seen = new Set<string>();

  return hits
    .filter((hit: SecretHit) => {
      const key = `${hit.line}\n${hit.value}`;

      if (seen.has(key)) return false;

      seen.add(key);

      return true;
    })
    .sort((left: SecretHit, right: SecretHit) => left.line - right.line);
}

/**
 * At most 300 characters before the match, from the start of the line before its own.
 */
function _around(text: string, match: RegExpExecArray): string {
  const before = text.slice(Math.max(0, match.index - 300), match.index);
  const lines = before.split('\n');
  const end = text.indexOf('\n', match.index + match[0].length);
  const after = text.slice(match.index + match[0].length, end === -1 ? undefined : end);

  return `${lines.slice(-2).join('\n')}${after.slice(0, 100)}`;
}

function _lineOf(text: string, index: number): number {
  let line = 1;

  for (let at = text.indexOf('\n'); at !== -1 && at < index; at = text.indexOf('\n', at + 1)) line += 1;

  return line;
}

/**
 * A real key has a digit; a placeholder such as YOUR_API_KEY_GOES_HERE has none. The key of a URL is its end.
 */
function _hasDigit(candidate: Candidate): boolean {
  return /\d[^/=]*=*$/.test(candidate.value);
}

/**
 * The scheme and the host of a URL, without the user and the password; for a bare parameter, its name.
 */
function _hostOf(value: string): string {
  const parameter = /^[?&][^=]*=/.exec(value)?.[0];

  if (parameter !== undefined) return parameter;
  if (value.endsWith('@')) return value.slice(0, value.indexOf('//') + 2);

  return /^[a-z]+:\/\/[^/]*\//.exec(value)?.[0] ?? '';
}
