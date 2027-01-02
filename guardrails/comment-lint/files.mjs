// The kinds of files whose comments are read. The ESLint configuration and the scripts of this folder share this list.

const EXTENSIONS = {
  typescript: ['ts', 'tsx', 'mts', 'cts'],
  javascript: ['js', 'mjs', 'cjs', 'jsx'],
  // Solidity is read without a parser, so a template of a Solidity file is read too.
  solidity: ['sol', 'sol.template'],
  hash: ['yml', 'yaml', 'sh', 'bash', 'zsh', 'mk', 'toml', 'py'],
};
const HASH_NAMES = ['Makefile', 'makefile', 'GNUmakefile', 'Dockerfile'];

const patternsOf = (extensions) => extensions.map((extension) => `**/*.${extension}`);

/** The patterns of each kind, for `files` in the ESLint configuration. */
export const files = {
  typescript: patternsOf(EXTENSIONS.typescript),
  javascript: patternsOf(EXTENSIONS.javascript),
  solidity: patternsOf(EXTENSIONS.solidity),
  hash: [...patternsOf(EXTENSIONS.hash), ...HASH_NAMES.map((name) => `**/${name}`)],
};

/** The kind of a file, or undefined when its comments are not read. */
export function kindOf(path) {
  const name = path.split('/').at(-1);
  if (HASH_NAMES.includes(name)) return 'hash';
  return Object.keys(EXTENSIONS).find((kind) => EXTENSIONS[kind].some((extension) => name.endsWith(`.${extension}`)));
}
