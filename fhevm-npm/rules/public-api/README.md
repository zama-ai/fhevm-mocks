# Public API

Public API rules govern the machine-checked API reference declarations and executable example regions of published SDK
products.

## The model

- **API reference** (PUBAPID-01): every published API product declares its promised surface in a PUBAPID-01 API
  reference, held equal to source (PUBAPIR-01).
- **Example region** (PUBAPID-02): every reference example quotes a runnable `// [!region ...]` test that calls or
  names the documented API item (PUBAPIR-02).

## How-tos

- **Scaffold missing `@fhevm/forge` API reference files** (PUBAPIH-01).

## Verify

- `@fhevm/hardhat-plugin-v3` has no reference or parity check yet (`PUBAPII-01`).
