---
target: c3-241
scope: insert
base: c3-241#n15551@v1:sha256:f23ecf942db099167169e6825e30330063504187c26c2dbba8d5fd76219c56a0
---
| adr-20261222-beacon-aot | adr | The canonical command-line asset is the ahead-of-time build, and a JIT build of the same version ships beside it as the rollback | must follow | The updater installs only the canonical asset; a build never falls back from one kind to the other |
