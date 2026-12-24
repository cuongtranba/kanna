---
target: ref-colocated-bun-test
scope: block
base: ref-colocated-bun-test#n16718@v1:sha256:204230c9bf4b3023a04bc01ec288a4f42d08f49974e6b1bdf452e01ea28850e9
---

Keeps tests visible and close to behavior. Vitest shares vite.config.ts with the client build and isolates each file in its own worker, and running it under Bun keeps `bun:sqlite`, `Bun.serve`, `Bun.Terminal` and `Bun.spawn` available to server tests. Plain `bun test` was rejected: its single process let module mocks and leaked React roots affect unrelated files, and it cannot share the Vite config. Vitest under Node was rejected because Node does not provide those Bun APIs. The ref id keeps its historical `bun-test` spelling because many component facts cite it.
