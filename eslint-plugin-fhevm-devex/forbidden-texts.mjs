// The texts that eslint.base.mjs refuses in the comments and the strings, for the rule `forbidden-text`.

/**
 * A generation name in a comment: `v13`, `v13.0`, `v14.1` (below 1.0, `v<minor>` and an optional patch), or `v1.0`,
 * `v1.1` (from 1.0 on, `v<major>.<minor>`). The same names as fhevm-npm/base/generation-names.ts, plus the patch
 * suffix a comment adds when it names a release of a generation.
 *
 * The guards keep it to whole words: `updateV13ToV14`, `v13BootstrapConfig`, Node `v22.23.5` and a tag such as
 * `v0.14.4` do not match. Hardhat `v2`/`v3` and extraData `v1`/`v2` carry no minor, so they do not match either.
 *
 * Backticks mark a number written on purpose: a value the code reads, such as a path or a package name (R-05, case 4),
 * or a past fact about one release, such as "`v14` added no contract" (R-05, case 3). A generated file is fixed at its
 * source (R-05, case 1), and the copy may name its own generation, as the cleartext-config faces do.
 */
export const generationNumber = {
  pattern: String.raw`(?<![A-Za-z0-9_$.])v(?:1\d(?:\.\d+)?|[1-9]\.\d+)(?![A-Za-z0-9_])`,
  in: ['comments'],
  allowInBackticks: true,
  skipGeneratedFiles: true,
  message:
    "'{{name}}' names a generation by its number. Write the notation (`<vN>`, `<vN-1>`, `<N>`), or, for a " +
    'value the code needs or a past fact about one release, put the name in backticks: `{{name}}` (R-05).',
  refuses: ['Deploy a fresh v13 stack.', 'v14.0', 'The first release from 1.0 on is v1.0.'],
  accepts: ['From <vN-1> to <vN>.', '`v14` added it.', 'updateV13ToV14', 'Node v22.23.5', 'tag v0.14.4', 'Hardhat v3'],
};

/**
 * A reference to a rule: the ID of an entry of the rule books in `rules/`, such as NR-41, FR-19a or R-05, or the file
 * `rules.md`. A longer word that ends like an ID, such as `ERR-05`, does not match.
 */
export const ruleReference = {
  pattern: String.raw`(?<![A-Za-z0-9_-])(?:(?:NR|FR|QAR|R)-\d{2,3}[a-z]?|rules\.md)(?![A-Za-z0-9_])`,
  ignoreCase: true,
  in: ['comments', 'strings'],
  message:
    "'{{name}}' names an internal rule, which the reader of published code cannot open. State the reason in one " +
    'sentence instead (R-01).',
  refuses: ['Frozen (R-04).', 'See FR-19a.', 'As rules/global/RULES.md says.'],
  accepts: ['ERR-05', 'X_NR-41', 'EIP-170', 'See coding-rules.md.'],
};
