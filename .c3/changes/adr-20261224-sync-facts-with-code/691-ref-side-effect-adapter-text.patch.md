---
target: ref-side-effect-adapter
scope: block
base: ref-side-effect-adapter#n16886@v1:sha256:5aa1e96710d55d819a07cc66555f8aef7cc11804fab27c0cbd874a5c87f1d48f
---

Files matching `src/server/**/*.adapter.ts` (or `src/server/adapters/**`, a glob kept for a directory that no longer exists) are the only exempt globs in the `no-restricted-imports` + `no-restricted-globals` override in `lint.config.ts`. Tests, `__fixtures__`, and `test-helpers` are also exempt.
