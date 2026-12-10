// Run: npm run generate:fhetest-fixtures [-- --check]
//
// Must run BEFORE `forge build`: the fixture it writes is a compile input of the fork tests. With --check it writes
// nothing and exits 1 when test/shared/FHETestFixtures.sol is not what fhetest-deployments.json and
// internal/fhevm-chain-aliases.json give.

import { generateFheTestFixtures } from '../generateFheTestFixtures.ts';

const args = process.argv.slice(2);
const unknown = args.filter((arg: string) => arg !== '--check');

if (unknown.length > 0) {
  console.error(`generateFheTestFixtures: unknown argument(s): ${unknown.join(' ')}`);
  process.exit(2);
}

const status = generateFheTestFixtures({
  check: args.includes('--check'),
});

if (status === 'different') {
  console.error(
    '❌ test/shared/FHETestFixtures.sol is not what fhetest-deployments.json gives. Run ' +
      '`npm run generate:fhetest-fixtures`, and edit fhetest-deployments.json, never the generated file.',
  );
  process.exitCode = 1;
} else {
  console.log(`✅ test/shared/FHETestFixtures.sol ${status === 'written' ? 'written' : 'is up to date'}`);
}
