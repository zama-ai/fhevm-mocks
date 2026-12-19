#!/usr/bin/env node
// Each prompt file, `<book>/checks/<sub-rule ID>.prompt.md`, names a sub-rule in the `## Rule` section of a live rule,
// and its front matter says `freshSubagent: true` or `false` before the prompt itself: `check --rule <ID> --json`
// returns it as a "prompt" item of that sub-rule, so a wrong name would never show it.
//
// Usage: node .claude/skills/reg/check-prompts.mjs [rules root, default rules]
// Exit 0: every prompt file holds; stdout stays empty. Exit 1: one stdout line per broken file.
// Exit 2: the root cannot be read, or it holds no prompt file.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const roots = process.argv.slice(2).length > 0 ? process.argv.slice(2) : ["rules"];

const PROMPT_NAME = /^(([A-Z]*R-\d{2,3}[a-z]?)\.\d+)\.prompt\.md$/;

/** Every folder named `name` below `dir`. */
function foldersNamed(dir, name) {
  const found = [];
  for (const child of readdirSync(dir)) {
    const path = join(dir, child);
    if (!statSync(path).isDirectory()) continue;
    if (child === name) found.push(path);
    else found.push(...foldersNamed(path, name));
  }
  return found;
}

/** The front matter of an entry or a prompt, the text after it, and the field `key` of the front matter. */
function readFile(file) {
  const text = readFileSync(file, "utf8");
  const [frontMatter = "", ...rest] = text.split("\n---");
  const field = (key) => new RegExp(`^${key}: (.*)$`, "m").exec(frontMatter)?.[1]?.trim();
  return { field, text, body: rest.join("\n---") };
}

/** The sub-rule IDs of a rule: the bold IDs that start a paragraph of its `## Rule` section. */
function subRules(text) {
  const rule = text.split(/^## Rule$/m)[1]?.split(/^## /m)[0] ?? "";
  return new Set([...rule.matchAll(/^\*\*([A-Z]*R-\d{2,3}[a-z]?\.\d+)\*\*/gm)].map((match) => match[1]));
}

let prompts;
let rules;
try {
  prompts = roots
    .flatMap((root) =>
      foldersNamed(root, "checks").flatMap((folder) =>
        readdirSync(folder)
          .filter((name) => name.endsWith(".prompt.md"))
          .map((name) => join(folder, name)),
      ),
    )
    .sort();
  rules = new Map(
    roots.flatMap((root) =>
      foldersNamed(root, "rules")
        .map((folder) => join(folder, "entries"))
        .filter((folder) => existsSync(folder))
        .flatMap((folder) =>
          readdirSync(folder)
            .filter((name) => name.endsWith(".md"))
            .map((name) => {
              const entry = readFile(join(folder, name));
              return [entry.field("id"), entry];
            }),
        ),
    ),
  );
} catch (error) {
  console.error(`🛑 ${roots.join(", ")} cannot be read: ${error.message}`);
  process.exit(2);
}
if (prompts.length === 0) {
  console.error(`🛑 no prompt file under ${roots.join(", ")}: nothing would be checked`);
  process.exit(2);
}

const findings = [];
for (const file of prompts) {
  const shown = (roots.length === 1 ? relative(roots[0], file) : file).split(sep).join("/");
  const name = PROMPT_NAME.exec(file.split(sep).at(-1));
  if (name === null) {
    findings.push(`${shown}: the name is not <sub-rule ID>.prompt.md`);
    continue;
  }

  const [, subRule, ruleId] = name;
  const rule = rules.get(ruleId);
  if (rule === undefined) findings.push(`${shown}: names ${subRule}, whose rule ${ruleId} does not exist`);
  else if (rule.field("tag") === "RETIRED") findings.push(`${shown}: names ${subRule}, whose rule ${ruleId} is retired`);
  else if (!subRules(rule.text).has(subRule)) findings.push(`${shown}: names ${subRule}, which ${ruleId} does not have`);

  const prompt = readFile(file);
  const fresh = prompt.field("freshSubagent");
  if (fresh !== "true" && fresh !== "false") {
    findings.push(`${shown}: the front matter has no freshSubagent: true or false`);
  } else if (prompt.body.trim() === "") {
    findings.push(`${shown}: holds no prompt after its front matter`);
  }
}

for (const finding of findings) console.log(finding);
if (findings.length > 0) process.exit(1);
console.error(`✅ ${String(prompts.length)} prompt files: each names a live sub-rule, and says who runs it`);
