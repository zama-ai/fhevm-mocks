/**
 * Normalizes a manifest package key to canonical `./...` form (matching `npm-manifest.json#packages` keys),
 * preserving `.` for the workspace root (including `./`), stripping trailing slashes, and stripping leading `/`
 * before prepending `./`.
 */
export function normalizeManifestKey(key: string): string {
  const trimmed = key.replace(/\/+$/, '');
  if (trimmed === '' || trimmed === '.') return trimmed === '.' ? '.' : key;
  if (trimmed.startsWith('./')) return trimmed;
  return `./${trimmed.replace(/^\/+/, '')}`;
}
