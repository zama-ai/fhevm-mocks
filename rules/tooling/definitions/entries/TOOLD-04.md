---
id: TOOLD-04
tag: EVOLVING
group: Tooling
name: Test port registry
short: The file `test-ports.config.json` at the workspace root, mapping each port-owning group to a `[first, last]` JSON integer range and named ports.
---

`test-ports.config.json` at the TOPOD-01 workspace root. Each entry under `groups` holds `range` (a 2-element JSON
integer array `[first, last]`, both endpoints inclusive) and `ports` (an object mapping `<name>` to an integer TCP
port) for local test nodes. OS-assigned ephemeral ports (`0`) and generator nodes (such as `generate:genesis`) are not
listed.
