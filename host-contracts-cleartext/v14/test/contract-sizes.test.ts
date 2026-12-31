import type { DeployableContractSize } from '../internal/checkContractSizes.ts';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import {
  assessContractSizes,
  assessForgeDeployPaths,
  assessForgeFiles,
  checkContractSizes,
  EIP_170_RUNTIME_SIZE_LIMIT,
} from '../internal/checkContractSizes.ts';

function _contract(sourcePath: string, runtimeSize: number): DeployableContractSize {
  return {
    sourcePath,
    contractName: 'TestContract',
    runtimeSize,
  };
}

const VM_IMPORT = 'import {VmSafe} from "forge-std/Vm.sol";\n';

void test('rejects an EIP-170 overflow outside the Forge files', () => {
  const report = assessContractSizes([_contract('pkg/src/contracts/Deployable.sol', EIP_170_RUNTIME_SIZE_LIMIT + 1)]);

  assert.equal(report.violations.length, 1);
  assert.equal(report.allowedOverflows.length, 0);
});

void test('allows every CleartextForge*.sol to exceed EIP-170, and no other name', () => {
  const report = assessContractSizes([
    _contract('pkg/src/cleartext/CleartextForgeACL.sol', EIP_170_RUNTIME_SIZE_LIMIT + 1),
    _contract('pkg/src/cleartext/CleartextForgeArithmetic.sol', EIP_170_RUNTIME_SIZE_LIMIT + 1),
    _contract('pkg/src/cleartext/CleartextForgeFHEVMExecutor.sol', EIP_170_RUNTIME_SIZE_LIMIT + 1),
    _contract('pkg/src/cleartext/CleartextForgeHCULimit.sol', EIP_170_RUNTIME_SIZE_LIMIT + 1),
    _contract('pkg/src/cleartext/CleartextForgeFuture.sol', EIP_170_RUNTIME_SIZE_LIMIT + 1),
    _contract('pkg/src/cleartext/CleartextHCULimit.sol', EIP_170_RUNTIME_SIZE_LIMIT + 1),
    _contract('pkg/src/cleartext/MyCleartextForgeX.sol', EIP_170_RUNTIME_SIZE_LIMIT + 1),
    _contract('pkg/src/cleartext/CleartextFHEVMExecutor.sol', EIP_170_RUNTIME_SIZE_LIMIT),
  ]);

  assert.deepEqual(
    report.allowedOverflows.map(({ sourcePath }: DeployableContractSize) => sourcePath),
    [
      'pkg/src/cleartext/CleartextForgeACL.sol',
      'pkg/src/cleartext/CleartextForgeArithmetic.sol',
      'pkg/src/cleartext/CleartextForgeFHEVMExecutor.sol',
      'pkg/src/cleartext/CleartextForgeHCULimit.sol',
      'pkg/src/cleartext/CleartextForgeFuture.sol',
    ],
  );
  assert.deepEqual(
    report.violations.map(({ sourcePath }: DeployableContractSize) => sourcePath),
    ['pkg/src/cleartext/CleartextHCULimit.sol', 'pkg/src/cleartext/MyCleartextForgeX.sol'],
  );
});

void test('a Forge file is named CleartextForge*.sol and imports forge-std/Vm.sol, and no other file does either', () => {
  const violations = assessForgeFiles([
    {
      sourcePath: 'pkg/src/cleartext/CleartextForgeACL.sol',
      content: `pragma solidity ^0.8.24;\n${VM_IMPORT}`,
    },
    {
      sourcePath: 'pkg/src/cleartext/CleartextForgePlain.sol',
      content: 'import "forge-std/Vm.sol";\n',
    },
    {
      sourcePath: 'pkg/src/cleartext/CleartextHCULimit.sol',
      content: 'pragma solidity ^0.8.24;\n',
    },
    {
      sourcePath: 'pkg/src/cleartext/CleartextLeaky.sol',
      content: VM_IMPORT,
    },
    {
      sourcePath: 'pkg/src/cleartext/CleartextForgeHollow.sol',
      content: 'pragma solidity ^0.8.24;\n',
    },
  ]);

  assert.deepEqual(violations, [
    'pkg/src/cleartext/CleartextLeaky.sol imports forge-std/Vm.sol, so it must be named CleartextForge*.sol: ' +
      'only a Forge file may use the Forge VM',
    'pkg/src/cleartext/CleartextForgeHollow.sol is named CleartextForge*.sol, so it must import forge-std/Vm.sol: ' +
      'the name exempts it from the EIP-170 limit, which only a Forge file may be',
  ]);
});

void test('a Forge file is never named on a path that deploys on a chain or ships to users', () => {
  const violations = assessForgeDeployPaths([
    // Allowed: the Forge VM installers, the tests, and build output of create2-deploy.
    {
      sourcePath: 'pkg/forge/src/LibForgeFhevmStack.sol',
      content: 'CLEARTEXT_FORGE_ACL_CREATION_CODE',
    },
    {
      sourcePath: 'test/forge/ForkForgeVariantUpgrade.t.sol',
      content: 'FhevmHostContracts.CleartextForgeACL',
    },
    {
      sourcePath: 'create2-deploy/.out-test-create2-precompute/build/CleartextForgeACL.json',
      content: '{}',
    },
    // A non-Forge name on a real-chain path is fine.
    {
      sourcePath: 'pkg/forge/script/DeployLocalStack.s.sol',
      content: 'CLEARTEXT_HCU_LIMIT_CREATION_CODE',
    },
    // Forbidden: a broadcast script, a create2 script, the published TypeScript, a template by its name.
    {
      sourcePath: 'pkg/forge/script/DeployLocalStack.s.sol',
      content: '_create(CLEARTEXT_FORGE_ACL_CREATION_CODE)',
    },
    {
      sourcePath: 'create2-deploy/ts/deploy.ts',
      content: "import { CleartextForgeHCULimit } from './x';",
    },
    {
      sourcePath: 'pkg/ts/deploy.ts',
      content: "const name = 'CleartextForgeArithmetic';",
    },
    {
      sourcePath: 'pkg/templates/CleartextForgeACL.json',
      content: '{}',
    },
  ]);

  assert.deepEqual(violations, [
    'pkg/forge/script/DeployLocalStack.s.sol names CLEARTEXT_FORGE_ACL_CREATION_CODE: a Forge file is deployed only in ' +
      'the Forge in-memory VM or on anvil, never by a path that deploys on a chain or ships to users',
    'create2-deploy/ts/deploy.ts names CleartextForgeHCULimit: a Forge file is deployed only in the Forge in-memory ' +
      'VM or on anvil, never by a path that deploys on a chain or ships to users',
    'pkg/ts/deploy.ts names CleartextForgeArithmetic: a Forge file is deployed only in the Forge in-memory VM or on ' +
      'anvil, never by a path that deploys on a chain or ships to users',
    'pkg/templates/CleartextForgeACL.json names CleartextForgeACL: a Forge file is deployed only in the Forge ' +
      'in-memory VM or on anvil, never by a path that deploys on a chain or ships to users',
  ]);
});

////////////////////////////////////////////////////////////////////////////////
// The size check refuses to pass on an incomplete out/
////////////////////////////////////////////////////////////////////////////////

/**
 * A Forge artifact as `forge build` writes it, with its compilation target and bytecode.
 */
function _fullArtifact(sourcePath: string, contractName: string): string {
  return JSON.stringify({
    metadata: { settings: { compilationTarget: { [sourcePath]: contractName } } },
    deployedBytecode: { object: '0x6000' },
  });
}

/**
 * A package root with the given sources under pkg/src and artifacts under out/.
 */
function _packageWith(sources: readonly string[], artifacts: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), 'host-contracts-sizes-'));
  for (const source of sources) {
    mkdirSync(dirname(join(root, source)), { recursive: true });
    writeFileSync(join(root, source), 'pragma solidity ^0.8.24;\n');
  }
  mkdirSync(join(root, 'out'), { recursive: true });
  for (const [path, content] of Object.entries(artifacts)) {
    mkdirSync(dirname(join(root, 'out', path)), { recursive: true });
    writeFileSync(join(root, 'out', path), content);
  }
  return root;
}

const FORGE_SOURCE = 'pkg/src/cleartext/CleartextForgeACL.sol';
const PLAIN_SOURCE = 'pkg/src/contracts/Plain.sol';

void test('the size check reads a complete out/, Forge files included', () => {
  const root = _packageWith([FORGE_SOURCE, PLAIN_SOURCE], {
    'CleartextForgeACL.sol/CleartextForgeACL.json': _fullArtifact(FORGE_SOURCE, 'CleartextForgeACL'),
    'Plain.sol/Plain.json': _fullArtifact(PLAIN_SOURCE, 'Plain'),
  });
  try {
    const report = checkContractSizes(join(root, 'out'), root);

    assert.deepEqual(
      report.contracts.map(({ sourcePath }: DeployableContractSize) => sourcePath),
      [FORGE_SOURCE, PLAIN_SOURCE],
    );
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
});

void test('the size check refuses an out/ whose artifacts have no bytecode, as forge lint leaves them', () => {
  const root = _packageWith([FORGE_SOURCE, PLAIN_SOURCE], {
    'CleartextForgeACL.sol/CleartextForgeACL.json': JSON.stringify({
      abi: [],
      id: 0,
    }),
    'Plain.sol/Plain.json': _fullArtifact(PLAIN_SOURCE, 'Plain'),
  });
  try {
    assert.throws(() => checkContractSizes(join(root, 'out'), root), {
      message:
        "1 artifact(s) of pkg/src have no bytecode (CleartextForgeACL.sol/CleartextForgeACL.json), as a 'forge lint' " +
        "run leaves them. Rebuild with 'forge build --skip test', then check again.",
    });
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
});

void test('the size check refuses to pass when a Forge file has no measured bytecode, or when there is none', () => {
  const missing = _packageWith([FORGE_SOURCE, PLAIN_SOURCE], {
    'Plain.sol/Plain.json': _fullArtifact(PLAIN_SOURCE, 'Plain'),
  });
  const none = _packageWith([PLAIN_SOURCE], { 'Plain.sol/Plain.json': _fullArtifact(PLAIN_SOURCE, 'Plain') });
  try {
    assert.throws(() => checkContractSizes(join(missing, 'out'), missing), {
      message: `No bytecode was measured for ${FORGE_SOURCE}. Rebuild with 'forge build --skip test', then check again.`,
    });
    assert.throws(() => checkContractSizes(join(none, 'out'), none), {
      message: 'Found no Forge file (CleartextForge*.sol) under pkg/src; refusing to pass without checking one.',
    });
  } finally {
    rmSync(missing, {
      recursive: true,
      force: true,
    });
    rmSync(none, {
      recursive: true,
      force: true,
    });
  }
});
