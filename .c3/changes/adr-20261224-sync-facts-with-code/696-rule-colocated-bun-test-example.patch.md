---
target: rule-colocated-bun-test
scope: block
base: rule-colocated-bun-test#n17055@v1:sha256:c90e312a9b12bd34170b16dbb6bc69c9bfae0a8c9cf80401e81cc57fa537dc2c
---

ts
// src/server/auth.test.ts
import { afterEach, describe, expect, test } from "vite-plus/test"   // REQUIRED: vite-plus/test imports
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { persistProjectUpload } from "#server/uploads.ts"      // REQUIRED: package.json imports alias, never a relative path
import { startOfflineServer } from "#server/test-helpers/offline-server.ts"

const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function startPasswordServer(options: {                   // OPTIONAL: local helper hoisted above describe
  trustProxy?: boolean
  port?: number
  dataDir?: string
  password?: string
} = {}) {
  // ...
}

describe("password auth", () => {                               // REQUIRED: describe block scoping
  test("serves the app shell to unauthenticated browser requests", async () => {  // REQUIRED: test() not it()
    // ...
  })
})
