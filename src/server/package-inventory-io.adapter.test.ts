import { describe, test, expect } from "vite-plus/test"
import { mkdtemp, rm, writeFile, mkdir, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { readPackageInventory, type PackageInventoryHost } from "#server/package-inventory-io.adapter.ts"

const V3_LOCK = {
  version: 3,
  skills: {
    "test-skill": {
      source: "owner/repo",
      sourceType: "github",
      sourceUrl: "https://github.com/owner/repo",
      skillPath: "/fake/.agents/skills/test-skill",
      skillFolderHash: "deadbeef1234",
      installedAt: "2026-01-10T00:00:00.000Z",
      updatedAt: "2026-01-15T00:00:00.000Z",
      pluginName: "test-skill",
    },
  },
}

const NO_PLUGIN_CLI: PackageInventoryHost["run"] = async () => ({ stdout: "", stderr: "command not found", exitCode: 127 })

async function withTempHome<T>(fn: (tempHome: string) => Promise<T>): Promise<T> {
  const tempHome = await mkdtemp(path.join(tmpdir(), "kanna-pkg-test-"))
  try {
    return await fn(tempHome)
  } finally {
    await rm(tempHome, { recursive: true, force: true })
  }
}

function readInventoryOf(tempHome: string, run = NO_PLUGIN_CLI) {
  return readPackageInventory({ env: { HOME: tempHome }, run })
}

async function installHangingCli(tempHome: string): Promise<string> {
  const bin = path.join(tempHome, "bin")
  await mkdir(bin)
  for (const cli of ["claude", "codex"]) {
    await writeFile(path.join(bin, cli), "#!/bin/sh\nexec sleep 60\n", { mode: 0o755 })
  }
  return bin
}

describe("readPackageInventory", () => {
  test("reads skill packages from lock file", async () => {
    await withTempHome(async (tempHome) => {
      const agentsDir = path.join(tempHome, ".agents")
      const skillsDir = path.join(agentsDir, "skills")
      await mkdir(skillsDir, { recursive: true })

      const lockPath = path.join(agentsDir, ".skill-lock.json")
      await writeFile(lockPath, JSON.stringify(V3_LOCK), "utf8")

      const snapshot = await readInventoryOf(tempHome)

      const skillPkg = snapshot.packages.find((p) => p.name === "test-skill")
      expect(skillPkg).toBeDefined()
      expect(skillPkg!.kind).toBe("skill")
      expect(skillPkg!.source).toBe("owner/repo")
      expect(skillPkg!.revision).toBe("deadbeef1234")
      expect(snapshot.readAt).toBeGreaterThan(0)
    })
  })

  test("detects agent presence via symlinks", async () => {
    await withTempHome(async (tempHome) => {
      const agentsDir = path.join(tempHome, ".agents")
      const skillsDir = path.join(agentsDir, "skills")
      const realSkillDir = path.join(skillsDir, "linked-skill")
      await mkdir(realSkillDir, { recursive: true })

      const lockPath = path.join(agentsDir, ".skill-lock.json")
      const lock = {
        version: 3,
        skills: {
          "linked-skill": {
            source: "owner/repo",
            skillPath: realSkillDir,
          },
        },
      }
      await writeFile(lockPath, JSON.stringify(lock), "utf8")

      const claudeSkillsDir = path.join(tempHome, ".claude", "skills")
      await mkdir(claudeSkillsDir, { recursive: true })
      await symlink(realSkillDir, path.join(claudeSkillsDir, "linked-skill"))

      const snapshot = await readInventoryOf(tempHome)
      const pkg = snapshot.packages.find((p) => p.name === "linked-skill")
      expect(pkg).toBeDefined()
      expect(pkg!.agents).toContain("claude-code")
    })
  })

  test("returns empty skill packages when lock file is absent", async () => {
    await withTempHome(async (tempHome) => {
      const snapshot = await readInventoryOf(tempHome)
      const skillPkgs = snapshot.packages.filter((p) => p.kind === "skill")
      expect(skillPkgs).toHaveLength(0)
      const skillErrors = snapshot.errors.filter((e) => e.kind === "skill")
      expect(skillErrors).toHaveLength(0)
    })
  })

  test("snapshot includes readAt timestamp", async () => {
    await withTempHome(async (tempHome) => {
      const before = Date.now()
      const snapshot = await readInventoryOf(tempHome)
      const after = Date.now()
      expect(snapshot.readAt).toBeGreaterThanOrEqual(before)
      expect(snapshot.readAt).toBeLessThanOrEqual(after)
    })
  })

  test("lists skills, Claude plugins and Codex plugins side by side", async () => {
    await withTempHome(async (tempHome) => {
      await mkdir(path.join(tempHome, ".agents"), { recursive: true })
      await writeFile(path.join(tempHome, ".agents", ".skill-lock.json"), JSON.stringify(V3_LOCK), "utf8")

      const snapshot = await readInventoryOf(tempHome, async ([cli]) => ({
        stdout: cli === "claude"
          ? JSON.stringify([{ id: "reviewer@market", scope: "user" }])
          : JSON.stringify({ installed: [{ id: "linter" }] }),
        stderr: "",
        exitCode: 0,
      }))

      expect(snapshot.packages.map((p) => [p.kind, p.name])).toEqual([
        ["skill", "test-skill"],
        ["claude-plugin", "reviewer@market"],
        ["codex-plugin", "linter"],
      ])
      expect(snapshot.errors).toEqual([])
    })
  })

  test("a plugin CLI that never answers is stopped at the deadline and the installed-plugins file is read instead", async () => {
    await withTempHome(async (tempHome) => {
      const bin = await installHangingCli(tempHome)
      await mkdir(path.join(tempHome, ".claude", "plugins"), { recursive: true })
      await writeFile(
        path.join(tempHome, ".claude", "plugins", "installed_plugins.json"),
        JSON.stringify({ "reviewer@market": [{ scope: "user", version: "1.0.0" }] }),
        "utf8",
      )

      const snapshot = await readPackageInventory({
        env: { HOME: tempHome, PATH: `${bin}:/usr/bin:/bin` },
        pluginListDeadlineMs: 200,
      })

      expect(snapshot.packages.map((p) => [p.kind, p.name])).toEqual([["claude-plugin", "reviewer@market"]])
    })
  })
})
