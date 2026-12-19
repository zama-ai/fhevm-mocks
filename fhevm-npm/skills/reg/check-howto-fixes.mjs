#!/usr/bin/env node
// Each sub-rule that a live how-to lists in `fixes` exists, in the `## Rule` section of a live rule, once, and the
// list is sorted (reg-howtos): `check --rule <ID> --json` names a how-to in the "fix" item of a finding under each
// sub-rule it lists, so a wrong ID would never show it. A RETIRED how-to is left out.
//
// Usage: node .claude/skills/reg/check-howto-fixes.mjs [rules root, default rules]
// Exit 0: every fixes entry names a live sub-rule; stdout stays empty. Exit 1: one stdout line per broken entry.
// Exit 2: the root cannot be read, or it holds no how-to registry.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const roots = process.argv.slice(2).length > 0 ? process.argv.slice(2) : ["rules"];

const SUB_RULE_ID = /^([A-Z]*R-\d{2,3}[a-z]?)\.\d+$/;

/** Every `<kind>/entries` folder below `dir`. */
function entryFolders(dir, kind) {
  const found = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (!statSync(path).isDirectory()) continue;
    if (name === kind && existsSync(join(path, "entries"))) found.push(join(path, "entries"));
    else found.push(...entryFolders(path, kind));
  }
  return found;
}

/** The front matter and the text of an entry file. */
function readEntry(file) {
  const text = readFileSync(file, "utf8");
  const frontMatter = text.split("\n---")[0] ?? "";
  const field = (key) => new RegExp(`^${key}: (.*)$`, "m").exec(frontMatter)?.[1]?.trim();
  const block = /^fixes:\n((?: {2}- .*\n?)+)/m.exec(frontMatter);
  const fixes = block
    ? block[1]
        .split("\n")
        .filter(Boolean)
        .map((line) => line.replace(/^ {2}- /, "").trim())
    : [];
  return { id: field("id"), tag: field("tag"), fixes, text };
}

/** The sub-rule IDs of a rule: the bold IDs that start a paragraph of its `## Rule` section. */
function subRules(text) {
  const rule = text.split(/^## Rule$/m)[1]?.split(/^## /m)[0] ?? "";
  return new Set([...rule.matchAll(/^\*\*([A-Z]*R-\d{2,3}[a-z]?\.\d+)\*\*/gm)].map((match) => match[1]));
}

let howtoFolders;
let rules;
try {
  howtoFolders = roots.flatMap((root) => entryFolders(root, "howtos"));
  rules = new Map(
    roots.flatMap((root) =>
      entryFolders(root, "rules").flatMap((folder) =>
        readdirSync(folder)
          .filter((name) => name.endsWith(".md"))
          .map((name) => {
            const entry = readEntry(join(folder, name));
            return [entry.id, entry];
          }),
      ),
    ),
  );
} catch (error) {
  console.error(`🛑 ${roots.join(", ")} cannot be read: ${error.message}`);
  process.exit(2);
}
if (howtoFolders.length === 0) {
  console.error(`🛑 no how-to registry under ${roots.join(", ")}: nothing would be checked`);
  process.exit(2);
}

const byNumber = (left, right) => left.localeCompare(right, "en", { numeric: true });

const findings = [];
for (const folder of howtoFolders.sort()) {
  for (const file of readdirSync(folder).filter((name) => name.endsWith(".md")).sort()) {
    const howto = readEntry(join(folder, file));
    if (howto.tag === "RETIRED") continue;

    const seen = new Set();
    for (const fix of howto.fixes) {
      if (seen.has(fix)) findings.push(`${howto.id}: fixes ${fix} twice`);
      seen.add(fix);

      const ruleId = SUB_RULE_ID.exec(fix)?.[1];
      if (ruleId === undefined) {
        findings.push(`${howto.id}: fixes ${fix}, which is no sub-rule ID: list sub-rules, such as ${fix}.1`);
        continue;
      }
      const rule = rules.get(ruleId);
      if (rule === undefined) findings.push(`${howto.id}: fixes ${fix}, whose rule ${ruleId} does not exist`);
      else if (rule.tag === "RETIRED") findings.push(`${howto.id}: fixes ${fix}, whose rule ${ruleId} is retired`);
      else if (!subRules(rule.text).has(fix)) findings.push(`${howto.id}: fixes ${fix}, which ${ruleId} does not have`);
    }

    const sorted = [...howto.fixes].sort(byNumber);
    if (sorted.join("\n") !== howto.fixes.join("\n")) {
      findings.push(`${howto.id}: fixes is not sorted: ${sorted.join(", ")}`);
    }
  }
}

for (const finding of findings) console.log(finding);
if (findings.length > 0) process.exit(1);
console.error(`✅ ${String(howtoFolders.length)} how-to registries: every fixes entry names a live sub-rule`);
