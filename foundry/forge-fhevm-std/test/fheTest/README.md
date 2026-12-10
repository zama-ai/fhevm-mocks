### Addresses

[`fhetest-deployments.json`](../../../../fhetest-deployments.json), at the workspace root, is the one place where the
address, the sender and the deploy and seed blocks of each deployment are written. The fork suites read them from
`test/shared/FHETestFixtures.sol`, which `npm run generate:fhetest-fixtures` generates from that file: never edit it by
hand. Three checks hold the file:

- `make check-fhetest-deployments` proves each block on chain: no code before `deployedAtBlock` and code at it, and
  a seeded value missing before `seededAtBlock` and every seeded value at it. It needs an archive RPC.
- `fhevm-npm check fhetest-consistency`, in `check-pre`, checks that each entry names a host of
  `fhevm-chains.config.json` with its chain id, and that every block that `ALL_TESTS.json` pins for a forge-std
  fork test is at or after the `seededAtBlock` of its chain.
- `make check-fhetest-fixtures`, in `check-pre`, checks that `FHETestFixtures.sol` is what the file gives.

### Running the fork suites against it

A freshly deployed fixture does not exist at the blocks `ForkBlocks` hands out, which counts back
from the head — the suites then fail with `Contract 0x… does not exist on active fork`, and stay
that way for a few hours of chain time. `FHEVM_FORK_FIXTURE_FLOOR` floors the fork blocks at the
fixture instead of waiting:

```sh
export FHEVM_FORK_FIXTURE_FLOOR=$(./test/fheTest/fixture-floor.sh)
make ci
```

`fixture-floor.sh` asks the chain for the deploy block rather than trusting the `deployedAtBlock` of
`fhetest-deployments.json`, and prints `0` — the value that means "no floor" — once the fixture is old enough not to need one. So
the line is safe to leave in a profile, and safe across a redeploy.

### Redeploying

1. Change `CONTRACT_NAME` in `FHETest.sol`, so the new contract is distinguishable from the old one on chain.
2. Deploy: `./deploy.sh --dry-run` first; then `./deploy.sh --account <name>` (a foundry keystore in
   `~/.foundry/keystores`; the password is asked for once), or `PRIVATE_KEY=0x… ./deploy.sh`.
3. Write the new entry in `fhetest-deployments.json`: the address and the sender that `deploy.sh` prints, the new
   `contractName`, the block of the creation transaction (`deployedAtBlock`) and the first block where every seeded
   value is there, which is the block of the `initFheTest` transaction (`seededAtBlock`).
4. Run `npm run generate:fhetest-fixtures`, then, at the workspace root,
   `./fhevm-npm-cli check fhetest-deployments --chain <host>` to prove the blocks of that entry. It needs an archive
   RPC of that chain only. `make check-fhetest-deployments` proves every entry, with an archive RPC for each chain.

### BSC Testnet

The installed `@fhevm/solidity` (0.14.9 or later) knows chain 97, and `FHETest` inherits `ZamaMultiChainConfig`,
which routes it:

```sh
./deploy.sh --network bsc-testnet --account <name> --dry-run
./deploy.sh --network bsc-testnet --account <name>
```

The recorded BSC Testnet deployment predates 0.14.9: it was compiled against
`zama-config/release-0.14.x/ZamaConfig.sol`, fhevm `release/0.14.x`'s copy, vendored from zama-ai/fhevm#4714.
`--zama-config release-0.14.x` rebuilds that bytecode, through foundry.toml's `zama-config-release-0-14-x` profile.
The RPC is `BNB_SMART_CHAIN_TESTNET_RPC_URL` (`SEPOLIA_RPC_URL` for Sepolia), from the environment or else
from the repository's `.env`; without either, a publicnode default.

### BSC

BSC is a mainnet: the deployment and the seeding spend real BNB. The installed `@fhevm/solidity` (0.14.9 or
later) knows chain 56:

```sh
./deploy.sh --network bsc --account <name> --dry-run
./deploy.sh --network bsc --account <name>
```

The recorded BSC deployment predates 0.14.9: it was compiled against `zama-config/main/ZamaConfig.sol`, fhevm
`main`'s copy, vendored from zama-ai/fhevm#5258. `--zama-config main` rebuilds that bytecode, through foundry.toml's
`zama-config-main` profile; `release-0.14.x` has no chain 56 and is refused. The RPC is `BNB_SMART_CHAIN_RPC_URL`,
resolved the same way.

### Ethereum mainnet

Ethereum mainnet is a mainnet too: the deployment and the seeding spend real ETH. The installed
`@fhevm/solidity` knows chain 1, so no `--zama-config` is needed.

```sh
./deploy.sh --network mainnet --account <name> --dry-run
./deploy.sh --network mainnet --account <name>
```

The RPC is `MAINNET_RPC_URL`, resolved the same way.
