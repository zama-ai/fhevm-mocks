import type { Project } from '../project.mts';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { loadProject } from '../project.mts';

export const SOLC = '0.8.24';

/**
 * Writes a Foundry project in a temporary folder. `files` gives the content of each path.
 */
export function writeProject(files: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), 'solidity-rules-test-'));
  const all = {
    'foundry.toml': `[profile.default]\nsrc = "src"\nsolc_version = "${SOLC}"\n`,
    ...files,
  };
  for (const [path, content] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }

  return root;
}

/**
 * A project whose only source is `src/A.sol`.
 */
export function projectOf(source: string): Project {
  return loadProject(writeProject({ 'src/A.sol': `pragma solidity ^0.8.24;\n${source}` }));
}
