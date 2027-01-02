// Runs the style (style-config.mjs) on the files you name, or on the lines you changed.
//
//   node eslint-plugin-fhevm-devex/lint-style.mjs <file or folder>...   every line of these files
//   node eslint-plugin-fhevm-devex/lint-style.mjs --changed [path]...   only the uncommitted lines
//
// The other options are in guardrails/typescript-lint/lint-style.mjs, which does the work.

import { join } from 'node:path';

import { run } from '../guardrails/typescript-lint/lint-style.mjs';
import { ROOT } from './owners.mjs';

process.exitCode = await run(process.argv.slice(2), {
  root: ROOT,
  config: join(ROOT, 'eslint-plugin-fhevm-devex/style-config.mjs'),
});
