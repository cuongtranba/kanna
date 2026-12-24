---
target: ref-side-effect-adapter
scope: block
base: ref-side-effect-adapter#n16880@v1:sha256:d97da3a35cbbfc743202e4b37a53c5ae837c6f8c802bdd22685991e0bfe439ee
---

Keep every `node:fs`, `node:child_process`, `node:http`/`https`, `bun:sqlite`/`better-sqlite3`/`pg`, and `Bun.spawn`/`Bun.$`/`Bun.file`/`Bun.serve`/`Bun.Terminal` call site in a single, named, leaf-level wrapper file so the rest of `src/server/**` can stay pure and the seal is mechanically enforceable by Oxlint without per-file allow-lists.
