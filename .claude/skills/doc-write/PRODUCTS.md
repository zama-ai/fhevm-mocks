# Products with a reference

The `doc-write` and `doc-review` skills read this table for the paths and the commands of each product. Commands run
from the workspace root unless they say otherwise.

## `@fhevm/forge` (forge-fhevm-std)

| What                 | Where                                                                                                                                                                                                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Rule of the product  | `rules/forge-fhevm-std/rules/entries/FR-44.md`                                                                                                                                                                                                                     |
| Sources read         | Every file of `pkg/src` outside a folder whose name starts with `_`, minus `FORGE_STD_UNDOCUMENTED_SOURCES`: `forgeStdApiSources` in `fhevm-npm/base/forge-std-api.ts`                                                                                             |
| Marker in the source | `/// @custom:api <group>.<name>` on each overload, custom error and constant, `/// @custom:api types.<Name>` on a struct or an enum, and no other NatSpec in a public file (FR-44)                                                                                 |
| Reference            | `foundry/forge-fhevm-std/reference/<group>/<name>.json`, `reference/types/<Name>.json`                                                                                                                                                                             |
| Schemas              | `reference/function.schema.json`, `reference/type.schema.json`, `reference/error.schema.json`, `reference/constant.schema.json`                                                                                                                                    |
| Flags                | `reference/flags.json`, rendered into `docs/reference/flags.md`                                                                                                                                                                                                    |
| Group titles         | `reference/groups.json`                                                                                                                                                                                                                                            |
| Scaffold             | `./fhevm-npm-cli sync forge-std-doc`                                                                                                                                                                                                                               |
| Check                | `./fhevm-npm-cli sync forge-std-doc --check`, also run by `make check-forge-std-doc`                                                                                                                                                                               |
| Record a review      | `./fhevm-npm-cli sync forge-std-doc --accept <id> [<id>...]`                                                                                                                                                                                                       |
| Examples             | `foundry/forge-fhevm-std/test/examples/<group>/<File>.t.sol`                                                                                                                                                                                                       |
| Run the examples     | `cd foundry/forge-fhevm-std && FHEVM_SKIP_RPC_TESTS=true forge test --match-path 'test/examples/*/*'`                                                                                                                                                              |
| Doc site             | `foundry/forge-fhevm-std/docs-site/`. In that folder: `npm run generate` writes the pages and needs no install; `npm ci` once installs the site, ask the user first; `npm run dev` serves it on http://localhost:5173 and never exits, so run it in the background |

## `@fhevm/hardhat-plugin-v3`

No reference yet ([NR-94](../../../rules/fhevm-npm/rules/entries/NR-94.md) lists it). Its rule, its marker, its reader,
its check and its site are not decided. Do not start its reference before its rule exists.
