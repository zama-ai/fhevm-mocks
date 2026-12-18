---
freshSubagent: false
---

Judge LIVER-02.4 on the changes your task made to `foundry/forge-fhevm-std/`.

1. When your task did not edit `foundry/forge-fhevm-std/pkg/src/StdFhevmChains.sol`,
   `foundry/forge-fhevm-std/internal/chain-aliases/`, or
   `foundry/forge-fhevm-std/internal/cli/generateStdFhevmChains.ts`, report "LIVER-02.4: nothing in scope" and stop.
2. It is a case when an override or fallback (`setChain`, hardcoded alias, or hardcoded RPC URL) was added for a chain
   `forge-std` does not know, or when a private `<ALIAS>_RPC_URL` or `[rpc_endpoints]` URL entered
   `StdFhevmChains.sol`.

Report one line per case, "LIVER-02.4 <file>: <reason>", or "LIVER-02.4 holds" when you find none.
