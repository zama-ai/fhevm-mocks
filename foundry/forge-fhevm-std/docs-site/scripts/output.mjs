// Writes the build output of a generator while the dev server watches the folder.
//
// Deleting the folder, then writing it again, makes the watcher of `vocs dev` scan a folder that was just
// deleted, and the server exits. So this writes every file first, rewriting only the files whose text
// changed, then deletes the files that are no longer generated, and the folders that end up empty.

import { existsSync, mkdirSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';

/**
 * Makes `root` hold exactly `files`, a map from a path relative to `root`, written with `/`, to its text.
 * A file for which `keep` answers true is another generator's output: it is left as it is.
 */
export function writeTree(root, files, keep = () => false) {
  for (const [path, text] of files) {
    const file = join(root, path);
    if (existsSync(file) && readFileSync(file, 'utf8') === text) continue;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  if (!existsSync(root)) return;
  const prune = (folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      const key = relative(root, path).split(sep).join('/');
      if (entry.isDirectory()) {
        if (keep(`${key}/`)) continue;
        prune(path);
        if (readdirSync(path).length === 0) rmdirSync(path);
      } else if (!files.has(key) && !keep(key)) {
        unlinkSync(path);
      }
    }
  };
  prune(root);
}
