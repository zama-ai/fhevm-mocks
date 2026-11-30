import assert from 'node:assert/strict';
import test from 'node:test';

import { unreadableTreeMessage } from '../base/sync-vendored.ts';
import { PinnedTreeDownloadError, pinnedTreeCacheRoot } from '../base/vendored-download.ts';

const source = {
  repository: 'https://github.com/zama-ai/fhevm',
  commit: '4322b501d2a24373a2bf2849d4e2d425541cf45e',
  from: 'host-contracts/contracts',
};

test('a failed download is reported as it is, with no hint about the cache it never reached', () => {
  const message = unreadableTreeMessage(source, new PinnedTreeDownloadError('cannot download it'));

  assert.equal(
    message,
    'unable to read https://github.com/zama-ai/fhevm at 4322b501d2a24373a2bf2849d4e2d425541cf45e: cannot download it',
  );
});

test('any other failure to read the tree names the download cache, which a pruned temp directory can empty', () => {
  const message = unreadableTreeMessage(source, new Error('host-contracts/contracts does not exist'));

  assert.equal(
    message,
    'unable to read https://github.com/zama-ai/fhevm at 4322b501d2a24373a2bf2849d4e2d425541cf45e: ' +
      'host-contracts/contracts does not exist. If this looks like the pinned tree is empty, the download cache ' +
      `was probably pruned: delete ${pinnedTreeCacheRoot()} and run again.`,
  );
});
