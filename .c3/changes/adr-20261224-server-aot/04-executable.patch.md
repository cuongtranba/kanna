---
target: c3-201
scope: insert
base: c3-201#n13720@v1:sha256:c5de7915a3025d034a74ac4eb6ad7e75ff17051b6fbbcc2cfecc2c617d517a35
---
| Server executable | OUT | One program with four roles: supervisor, server child, plugin compiler and plugin host. Compiled on each platform's own runner, installed from its npm tarballs and driven before a release may publish any of them; the launcher is published last | c3-238 | src/server/executable.adapter.ts, scripts/build-server.ts, scripts/verify-server-executable.ts |
