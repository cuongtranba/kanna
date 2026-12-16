import { describe, expect, test } from "vite-plus/test"
import { mkdirSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { requireStartableProject } from "./project-start-guard"
import { realFolderPath } from "./project-paths-io.adapter"

describe("requireStartableProject", () => {
  test("a folder that disappears while the presence refresh is awaited is refused, not started", async () => {
    const root = mkdtempSync(join(tmpdir(), "kanna-start-recheck-"))
    try {
      const folder = join(root, "rail")
      mkdirSync(folder)
      const removeDuringRefresh = async () => { rmSync(folder, { recursive: true }) }

      await expect(requireStartableProject({ title: "rail", localPath: folder }, realFolderPath, removeDuringRefresh))
        .rejects.toThrow(`No session can start in rail: ${folder} is missing or is not a folder.`)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
