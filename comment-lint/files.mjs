// The kinds of files whose comments are read. The ESLint configuration and the scripts of this folder share this list.

const EXTENSIONS = {
  typescript: ['ts', 'tsx', 'mts', 'cts'],
  javascript: ['js', 'mjs', 'cjs', 'jsx'],
  solidity: ['sol'],
  hash: ['yml', 'yaml', 'sh', 'bash', 'zsh', 'mk', 'toml', 'py'],
};
const HASH_NAMES = ['Makefile', 'makefile', 'GNUmakefile', 'Dockerfile'];

/** The patterns of each kind, for `files` in the ESLint configuration. */
export const files = {
  ...Object.fromEntries(
    Object.entries(EXTENSIONS).map(([kind, extensions]) => [kind, extensions.map((extension) => `**/*.${extension}`)]),
  ),
};
files.hash.push(...HASH_NAMES.map((name) => `**/${name}`));

/** The kind of a file, or undefined when its comments are not read. */
export function kindOf(path) {
  const name = path.split('/').at(-1);
  if (HASH_NAMES.includes(name)) return 'hash';
  const extension = /\.([^.]+)$/.exec(name)?.[1];
  return Object.keys(EXTENSIONS).find((kind) => EXTENSIONS[kind].includes(extension));
}
