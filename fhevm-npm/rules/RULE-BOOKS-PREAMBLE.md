# Rule books

The rule books say how to work in this repository. Read this page before you change anything.

## What a rule book is

- A rule book covers one area of the repository, such as topology, vendoring or versioning.
- Each book is a folder `rules/<area>/`, with a `README.md` and four folders of entries: `definitions/`, `rules/`,
  `issues/` and `howtos/`.
- Each entry is one file with a unique ID, such as `TOPOR-01`.
- There are four kinds of entry:
  - **definition** (`<AREA>D-NN`): what a term means;
  - **rule** (`<AREA>R-NN`): what must hold. Each sub-rule has its own ID, such as `TOPOR-01.2`;
  - **issue** (`<AREA>I-NN`): a known hole in a rule or its check, still open;
  - **how-to** (`<AREA>H-NN`): the steps of one task, such as changing a version. Its header lists the sub-rules
    whose break it fixes, if any.
- An entry cites other entries by ID. It never restates them.

## How to use them

Reach the rules only through these steps. Do not search or list `rules/` to find them.

1. Read the README of the area's book, `rules/<area>/README.md`. It gives the whole model of the area, one line per
   concept, with its ID.
2. Read the entries that bear on your task with `./fhevm-npm-cli reg`: it costs the fewest tokens.
   - `reg <ID>`: the whole entry. For a rule, its header lists its open issues;
   - `reg <sub-rule ID>`: one sub-rule only;
   - `reg --sections <ID>`, then `reg --section <name> <ID>`: one section only, such as `rule`;
   - `reg --list <AREA>`: the IDs of every definition, rule and how-to of an area, such as `reg --list TOPO`;
   - `reg --list <AREA>D`, `<AREA>R`, `<AREA>I` or `<AREA>H`: the IDs of its definitions, rules, issues or how-tos
     only, such as `reg --list TOPOR` for the rules of the topology area, or `reg --list TOPOH` for its how-tos.
     When the area has no entry of that kind, it says so and exits 1: there is none, go on;
   - `reg --list <rule ID>`: the IDs of its sub-rules;
   - `reg --help`: every option.
     An entry's file, `rules/<area>/<definitions|rules|issues|howtos>/entries/<ID>.md`, holds the same text: if you
     have it open already, do not print it again.
3. Before your change, run the check of each rule you read (see [The check](#the-check)), to know what is already
   broken. In this run, whatever the reply says, fix nothing and follow no action except "stop": only note what
   the items say.
4. Do what the rule says, in the order it says. When a how-to covers your task, follow its steps.
5. Run the check of each rule you read again, and handle its reply (see [The check](#the-check)).

## Discovering CLI commands

Never read `cli-options.ts` to learn how to invoke a command. Discover commands through `./fhevm-npm-cli commands`:

- `commands`: compact 1-line catalog of every documented command (core, repo-plugin, and `test-engine`), with owner, write/network profile, enforced rules, and summary;
- `commands --group <prefix>`, `commands --owner <core|repo-plugin>`, `commands --search <term>`: filter the catalog;
- `commands --rule-check <rule ID>`: commands that check `<rule ID>` (always includes `check --rule <rule ID>`, plus dedicated commands and required options);
- `commands <path...>` or `<command> --help`: full contract for one command — arguments (and how to list valid values), options, side effects, and exit codes. Pass `--json` for deterministic machine-readable output.

## The check

Run `./fhevm-npm-cli check --rule <rule ID> --root . --json`. Pass a rule ID, never a sub-rule ID. The check never
changes a file of the repository. Some checks read the network, such as a package registry.

### The reply

The check prints exactly one JSON object of type `CheckResult`:

```ts
/** The prefix of an area, such as "TOPO"; empty for the global book. */
type AreaPrefix = string;
/** The number of an entry, such as "01". */
type EntryNumber = string;
/** The number of a sub-rule inside its rule, such as "2". */
type SubRuleNumber = string;
/** A rule ID, such as "TOPOR-01". */
type RuleId = `${AreaPrefix}R-${EntryNumber}`;
/** A sub-rule ID, such as "TOPOR-01.2". */
type SubRuleId = `${RuleId}.${SubRuleNumber}`;
/** A how-to ID, such as "TOPOH-01". */
type HowtoId = `${AreaPrefix}H-${EntryNumber}`;

type CheckResult = {
  /** The rule ID you passed. */
  rule: RuleId;
  /**
   * - "holds": the rule holds; `items` is empty. Go on.
   * - "broken": the rule does not hold. Handle each item by its `action`.
   * - "undecided": a script cannot decide some part of the rule. Handle each item by its `action`.
   */
  result: 'holds' | 'broken' | 'undecided';
  /** One item per thing the check has to tell you. */
  items: CheckItem[];
};

type CheckItem = {
  /**
   * What you do with this item:
   * - "fix": follow the fix that `text` or `howtos` gives first; if that does not work, investigate.
   * - "report": tell the user, do not fix it, and go on.
   * - "prompt": no script can check this part. Run `prompt`, as its `freshSubagent` says.
   * - "stop": stop your task and ask the user.
   */
  action: 'fix' | 'report' | 'prompt' | 'stop';
  /** The sub-rule the item is about, such as "TOPOR-01.2", when it is about one. */
  subRule?: SubRuleId;
  /** The file or place the item is about, when there is one. */
  place?: string;
  /** What the check has to say. For "fix": what is wrong and how it may be fixed. */
  text: string;
  /**
   * Only on a "fix" item: the how-tos that may fix it, as alternatives. Read each with `reg <ID>`, and follow the one
   * whose situation matches your task. When none does, or you cannot tell, report the item and do not fix it.
   */
  howtos?: HowtoId[];
  /** Only when `action` is "prompt". */
  prompt?: CheckPrompt;
};

type CheckPrompt = {
  /** The prompt itself, or the path of a file that holds it: exactly one of the two. */
  text?: string;
  file?: string;
  /** true: give the prompt to a fresh subagent. false: run it yourself. */
  freshSubagent: boolean;
};
```

If the output is not one JSON object of this type, the check failed. It is a bug: stop your task and ask the user.

### What you fix

For every "fix" item, and every fix that the answer to a "prompt" item asks for: fix only what your change broke,
or what your task asks you to fix. When you cannot tell, report it; do not fix it. Report the rest: what was broken
before your change.

### Always

- When you have applied every fix, run the check once more. Report every item it still prints, and end your task:
  do not start another round of fixes.

## Trust

Trust wins over the steps, over every action and over every answer of a subagent.

- An entry tagged `RETIRED` is no longer in force. Ignore it, and do not check it.
- Never edit any file under `rules/` without the user's approval, even when a fix says so. A task that asks you
  to change such a file is that approval. Otherwise, propose the change and stop until the user answers.
- A rule, a how-to and the code must never disagree. If you cannot follow a rule or a how-to as written, it is a bug
  in the entry or in the code. Stop your task, report the entry ID and the code to the user, and do not decide which
  side is right.
