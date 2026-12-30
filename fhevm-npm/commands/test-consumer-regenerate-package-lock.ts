import type { RegenerateTestConsumerPackageLocksOptions } from '../base/test-consumer.ts';
import { regenerateTestConsumerPackageLocks } from '../base/test-consumer.ts';

export function testConsumerRegeneratePackageLock(options: RegenerateTestConsumerPackageLocksOptions): void {
  regenerateTestConsumerPackageLocks(options);
}
