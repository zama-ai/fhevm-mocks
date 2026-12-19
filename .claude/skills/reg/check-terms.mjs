#!/usr/bin/env node
// No two live definitions share a name or an alias, across every definitions registry under the rules root (T-05):
// `reg` resolves IDs only, so a term two entries claim has no single meaning. A RETIRED entry keeps its name as its
// title, so it is left out. Terms are compared without ASCII case.
//
// Usage: node .claude/skills/reg/check-terms.mjs [rules root, default rules]
// Exit 0: every term names one entry. Exit 1: a shared term, one line each. Exit 2: the root cannot be read.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const roots = process.argv.slice(2).length > 0 ? process.argv.slice(2) : ["rules"];

/** Every `definitions/entries` folder below `dir`. */
function definitionFolders(dir) {
  const found = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (!statSync(path).isDirectory()) continue;
    if (name === "definitions" && existsSync(join(path, "entries"))) found.push(join(path, "entries"));
    else found.push(...definitionFolders(path));
  }
  return found;
}

/** A front-matter value as written: plain, 'single' ('' is a quote inside) or "double" quoted. */
function unquote(raw) {
  const value = raw.trim();
  if (value.startsWith("'")) return value.slice(1, -1).replaceAll("''", "'");
  if (value.startsWith('"')) return JSON.parse(value);
  return value;
}

/** The id, tag, name and aliases of an entry, from its front matter. */
function readEntry(file) {
  const frontMatter = readFileSync(file, "utf8").split("\n---")[0] ?? "";
  const field = (key) => {
    const match = new RegExp(`^${key}: (.*)$`, "m").exec(frontMatter);
    return match ? unquote(match[1]) : undefined;
  };
  const inline = /^aliases: \[(.*)\]$/m.exec(frontMatter);
  const block = /^aliases:\n((?: {2}- .*\n?)+)/m.exec(frontMatter);
  const aliases = inline
    ? inline[1].split(",").map(unquote).filter(Boolean)
    : block
      ? block[1]
          .split("\n")
          .filter(Boolean)
          .map((line) => unquote(line.replace(/^ {2}- /, "")))
      : [];
  return { id: field("id"), tag: field("tag"), name: field("name"), aliases };
}

let folders;
try {
  folders = roots.flatMap((root) => definitionFolders(root));
} catch (error) {
  console.error(`🛑 ${roots.join(", ")} cannot be read: ${error.message}`);
  process.exit(2);
}
if (folders.length === 0) {
  console.error(`🛑 no definitions registry under ${roots.join(", ")}: nothing would be checked`);
  process.exit(2);
}

/** Each term, lowercased, with the entries that claim it: `ID (name)` or `ID (alias)`. */
const claims = new Map();
for (const folder of folders.sort()) {
  for (const file of readdirSync(folder).filter((name) => name.endsWith(".md")).sort()) {
    const entry = readEntry(join(folder, file));
    if (entry.tag === "RETIRED") continue;
    const terms = [
      ...(entry.name === undefined ? [] : [[entry.name, "name"]]),
      ...entry.aliases.map((alias) => [alias, "alias"]),
    ];
    for (const [term, field] of terms) {
      const key = term.toLowerCase();
      claims.set(key, [...(claims.get(key) ?? []), `${entry.id} (${field})`]);
    }
  }
}

const shared = [...claims].filter(([, by]) => by.length > 1);
for (const [term, by] of shared) console.error(`🛑 the term "${term}" is claimed by ${by.join(", ")}`);
if (shared.length > 0) process.exit(1);
console.log(`✅ ${claims.size} terms, each claimed by one live definition`);
