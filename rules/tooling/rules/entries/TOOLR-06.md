---
id: TOOLR-06
tag: GAP
group: Tooling
short: Every local test node port is allocated in `test-ports.config.json`, with non-overlapping ranges and exact source parity.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - TOOLI-10
---

## Rule

Terms: TOPOD-01 workspace root, GENED-02 live generation, GENED-04 rotation, TOOLD-04 test port registry.

Scope: TOOLD-04 and every test or script starting a local test node in `{param:root}`.

**TOOLR-06.1** TOOLD-04 (`{param:root}/test-ports.config.json`) conforms to
`fhevm-npm/schemas/test-ports.config.schema.json` and contains exactly `shared`, `foundry/forge-fhevm-std`, and every
GENED-02 live generation (current and previous, keyed by workspace-relative path without leading `./`), with no missing
or extra groups. At a GENED-04 rotation, the incoming generation gains a new group above all existing ranges, the
outgoing generation keeps its range and drops removed suites, and the retired generation's group is removed.

**TOOLR-06.2** Every group's `range` (`[first, last]`) has `first <= last`, groups are ordered by strictly increasing
non-overlapping ranges, every port lies within its group's range, and ports within each group are ordered by strictly
increasing integer with no duplicates. Each current GENED-02 generation allocates ports contiguously from `first`
(`first + index`, with no gaps) within `[first, last]`.

**TOOLR-06.3** `shared` holds `{ "anvil-default": <ANVIL_PORT> }` matching `export const ANVIL_PORT = <port>;` in
`common/src/constants.ts`. `foundry/forge-fhevm-std` matches the `--port <port>` of every `test:<name>` script
invoking `with-anvil.sh` in `foundry/forge-fhevm-std/package.json` in both directions.

**TOOLR-06.4** For every current GENED-02 generation, every test under `test/**/*.ts` reads its port with a literal
`testPort('<name>')` call (never a numeric literal port other than the value of `ANVIL_PORT` or ephemeral `0`, never a
dynamic `testPort(...)`, and never `startAnvil({ port: ... })` or `spawn('anvil', ...)` without `testPort('<name>')`
except ephemeral `0`), and every port in the group is read by exactly one `testPort('<name>')` call site across
`test/**/*.ts`.

**TOOLR-06.5** For every frozen previous GENED-02 generation, the ports used under `test/**/*.ts` (numeric literal
ports other than the value of `ANVIL_PORT`, or `testPort('<name>')`) match the ports recorded in its group in both
directions.
