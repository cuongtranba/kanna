---
target: c3-238
scope: insert
base: c3-238#n15730@v1:sha256:9b98eba2a81f883b175bebb556f90509a7b7338f45c105bf6355cfce41be19be
---
| Child processes | OUT | The plugin compiler and each plugin's server half are this same executable started in another role through roleCommand; only installing a plugin's own npm packages runs Bun from PATH | c3-201 | src/server/plugins/plugin-build.adapter.ts, src/server/plugins/plugin-service-io.adapter.ts |
