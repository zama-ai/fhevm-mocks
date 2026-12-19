---
id: TOOLD-01
tag: STABLE
group: Tooling
name: Solution-style tsconfig
short: 'A `tsconfig*.json` whose effective config has `"files": []`, a non-empty `references` array, and no non-empty `include`.'
---

A `tsconfig*.json` whose effective configuration (including any inherited `extends`) has `"files": []`, a non-empty
`references` array, and `include` absent or empty. Project mode (`tsc -p` or bare `tsc`) loads it, checks zero files,
and exits 0; only build mode (`tsc -b`) walks its references.
