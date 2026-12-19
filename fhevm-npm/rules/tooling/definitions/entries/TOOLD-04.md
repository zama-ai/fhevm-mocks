---
id: TOOLD-04
tag: EVOLVING
group: Tooling
name: Test port registry
short: The JSON file named by `npm-manifest.json#tooling.testPorts.configPath` at the workspace root, mapping each port-owning group to a `[first, last]` JSON integer range and named ports.
---

The test port registry file named by `npm-manifest.json#tooling.testPorts.configPath` at the TOPOD-01 workspace root.
Each entry under `groups` holds `range` (a 2-element JSON integer array `[first, last]`, both endpoints inclusive) and
`ports` (an object mapping `<name>` to an integer TCP port) for local test nodes. OS-assigned ephemeral ports (`0`) and
unaggregated generator nodes are not listed.
