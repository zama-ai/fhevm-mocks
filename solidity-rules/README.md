# Solidity rules

Checks for Solidity sources that the compiler and `forge lint` do not make. This folder names no project: **every value is in the configuration of each Foundry project.** It is a copy, so do not edit it in the repository.

It needs Node 22.18 or later, and Foundry: `forge` downloads the version of solc, and `storage-location` uses `cast`. The type check also needs the packages `typescript` and `@types/node`.

## Configure it

Write one `solidity-rules.config.mts` at the root of each Foundry project, beside `foundry.toml`. This one is for a token that runs behind a proxy. Adapt the paths of the two imports to the place of your project:

```ts
import type { SolidityRulesConfig } from '../solidity-rules/check.mts';
import type { ContractSelector } from '../solidity-rules/rules.mts';

/** The contracts that are deployed behind a proxy. */
const upgradeable: ContractSelector = {
  files: /^src\//,
  extendsFrom: /\/UUPSUpgradeable\.sol$/,
};

export default {
  checks: [
    {
      name: 'write-checks-its-caller',
      rule: 'required-modifier',
      options: {
        functions: {
          files: /^src\//,
          visibility: ['public', 'external'],
          stateMutability: ['nonpayable', 'payable'],
        },
        modifiers: ['onlyOwner', 'onlyMinter'],
      },
      why: 'Anyone can call a public function. Without a check of the caller, a stranger can change the balances.',
      exceptions: [
        {
          reason: 'Any holder may call it: it moves only the tokens of the caller.',
          elements: ['Token.transfer(address,uint256)'],
        },
      ],
    },
    {
      name: 'implementation-is-locked',
      rule: 'constructor-calls',
      options: { contracts: upgradeable, function: '_disableInitializers' },
      why: 'The contract behind the proxy has its own address. Without this call, anyone can initialize it there.',
    },
    {
      name: 'source-never-imports-tests',
      rule: 'import-boundary',
      options: { files: /^src\//, allowed: /^(?:src|lib)\// },
      why: 'The published package has no `test/` folder, so such an import fails for every user.',
    },
  ],
} satisfies SolidityRulesConfig;
```

| Field | What it is |
| --- | --- |
| `name` | The name of the check, in the report |
| `rule`, `options` | One of the rules below, and its values. A path is relative to the project |
| `why` | What breaks without the check. The report gives it to the person or the agent that breaks it |
| `profile` | The Foundry profile whose `src` folder is checked. Without it, the one that `FOUNDRY_PROFILE` names, or the default one. **The sources of another profile need their own check** |
| `exceptions` | What breaks the check and is accepted, with the reason. Write each element as the report names it |

Beside `checks`, the field `solc` gives the version of the compiler. It is needed only when `foundry.toml` gives none: without a version, the command stops. The script then gives this version to `forge`, in the variable `FOUNDRY_SOLC`.

A check fails when it examines nothing, or when an exception matches nothing any more. So a folder that moves cannot turn a check off in silence.

### Choose the checks

**Do not copy the example, and invent no reason.** For each contract that is deployed or published, look for the answers in the code, the tests and the documentation. Ask the person who decides for the others.

| Question | If yes |
| --- | --- |
| Can a function change the state, and must only some callers use it? | `required-modifier`, with one exception for each function that is open to everyone |
| Does the contract run behind a proxy? | `constructor-calls` for `_disableInitializers`, `required-modifier` for `_authorizeUpgrade`, and `storage-location` if it declares ERC-7201 storage |
| Does it replace another contract, or run on its storage? | `no-state-variable`, and `override-calls-super` |
| Is a folder published or copied without the rest? | `import-boundary` |
| Do users inherit from the contract or call its library? | `function-visibility`, `underscore-is-private`, `function-shape`, `forbidden-type`, `parameter-name` |
| Does a program read a constant or an error text? | `required-constant`, `require-message` |
| Must each function of a group have the same modifier, for its gas or a lock? | `required-modifier`. A `view` function cannot have a modifier that changes the state: select the others with `stateMutability` |
| Does a rule book or a style guide say something about the contracts? | For each sentence, look for a rule below |

Then run it. **For each element that it reports, decide:** a bug to report, an exception with its reason, or an option that is too wide. Never add an exception only to make it pass.

Last, break the code on purpose in a private copy, once for each check, and see it fail.

## The rules

The types of the options are in [rules.mts](rules.mts).

| Rule | It reports |
| --- | --- |
| `required-modifier` | A function that has none of the `modifiers` |
| `function-visibility` | A function whose visibility is not `allowed` |
| `underscore-is-private` | A function whose name starts with `_` and that is not private. It accepts a virtual function or an override |
| `function-shape` | A function without the given `visibility`, `virtual` and `emptyBody` |
| `forbidden-type` | A function that takes or returns a `type` |
| `parameter-name` | A parameter of this `type` whose name does not match `name` |
| `require-message` | A `require` whose text does not match `format` |
| `no-state-variable` | A contract that declares a state variable. Constants and immutables are accepted |
| `required-constant` | A contract without this public `constant` |
| `override-calls-super` | A function that overrides another one that has code, and does not call `super` |
| `constructor-calls` | A contract that can be deployed, and whose constructor does not call this `function` |
| `storage-location` | ERC-7201 storage whose address does not match its name, or that two contracts share |
| `import-boundary` | An import of a file that is not `allowed` |

### What they do not see

**These cases pass in silence.** Look at them yourself, and cover them with a test:

- **`receive` and `fallback`:** the rules on functions skip them, `required-modifier` too.
- **A function inherited from a dependency:** a check reads only the files of `src`. If a contract inherits a public `burn` from `lib/`, no check sees that it is open to everyone.
- **A function outside a contract.**
- **A check of the caller that is not a modifier,** such as a `require` in the body: `required-modifier` reports it, so it needs an exception with its reason.
- **The text of a `require` in a modifier or a constructor, and of a `revert("...")`:** `require-message` skips them.

## Run it

On every pull request, with the folder of each Foundry project:

```sh
node solidity-rules/cli.mts <folder>...
npx tsc -p solidity-rules
node --test 'solidity-rules/test/*.test.mts'
```

**Keep the type check:** Node removes the types of a configuration without reading them, so a wrong option would do nothing, in silence.
