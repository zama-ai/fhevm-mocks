import type { PrepareTestConsumerOptions } from '../base/test-consumer.ts';
import { prepareTestConsumer } from '../base/test-consumer.ts';

export function testConsumer(options: PrepareTestConsumerOptions): void {
  prepareTestConsumer(options);
}
