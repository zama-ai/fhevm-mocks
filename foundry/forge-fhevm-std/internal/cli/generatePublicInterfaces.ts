// Run: npm run generate:public-interfaces
//
// Must run AFTER generate:forge-payload: it reads the host interfaces that one writes.

import { writePublicInterfaces } from '../generatePublicInterfaces.ts';

const result = writePublicInterfaces();

console.log(`  interfaces   ${String(result.interfaces)}`);
console.log(`  declarations ${String(result.declarations)}`);
