import { defineConfig } from './fhevm-npm/engine/plugins/contract.ts';
import { fhevmMocksPlugin } from './repo-plugins/fhevm-mocks/index.ts';

export default defineConfig({
  plugins: [fhevmMocksPlugin],
});
