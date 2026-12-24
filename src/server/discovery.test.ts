import { afterEach, describe, expect, test } from "vite-plus/test"
import { mkdtempSync, mkdirSync, rmSync, utimesSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import {
  ClaudeProjectDiscoveryAdapter,
  CodexProjectDiscoveryAdapter,
  discoverProjects,
  type ProjectDiscoveryAdapter,
} from "#server/discovery.adapter.ts"

const tempDirs: string[] = []

function makeTempDir() {
  const directory = mkdtempSync(path.join(tmpdir(), "kanna-discovery-"))
  tempDirs.push(directory)
  return directory
}

function encodeClaudeProjectPath(localPath: string) {
  return `-${localPath.replace(/\//g, "-")}`
}

afterEach(() => {
  for (const directory of tempDirs.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

describe("project discovery", () => {
  test("Claude adapter decodes saved project paths", () => {
    const homeDir = makeTempDir()
    const projectDir = path.join(homeDir, "workspace", "alpha-project")
    const claudeProjectsDir = path.join(homeDir, ".claude", "projects")
    const projectMarkerDir = path.join(claudeProjectsDir, encodeClaudeProjectPath(projectDir))

    mkdirSync(projectDir, { recursive: true })
    mkdirSync(projectMarkerDir, { recursive: true })
    utimesSync(projectMarkerDir, new Date("2026-03-16T10:00:00.000Z"), new Date("2026-03-16T10:00:00.000Z"))

    const projects = new ClaudeProjectDiscoveryAdapter().scan(homeDir)

    expect(projects).toEqual([
      {
        provider: "claude",
        localPath: projectDir,
        title: "alpha-project",
        modifiedAt: new Date("2026-03-16T10:00:00.000Z").getTime(),
      },
    ])
  })

  test("Codex adapter reads cwd from session metadata and ignores stale or invalid entries", () => {
    const homeDir = makeTempDir()
    const sessionsDir = path.join(homeDir, ".codex", "sessions", "2026", "03", "16")
    const liveProjectDir = path.join(homeDir, "workspace", "kanna")
    const missingProjectDir = path.join(homeDir, "workspace", "missing-project")
    mkdirSync(liveProjectDir, { recursive: true })
    mkdirSync(sessionsDir, { recursive: true })

    writeFileSync(path.join(homeDir, ".codex", "session_index.jsonl"), [
      JSON.stringify({
        id: "session-live",
        updated_at: "2026-03-16T23:05:58.940134Z",
      }),
      JSON.stringify({
        id: "session-missing",
        updated_at: "2026-03-16T20:05:58.940134Z",
      }),
      JSON.stringify({
        id: "session-relative",
        updated_at: "2026-03-16T21:05:58.940134Z",
      }),
    ].join("\n"))

    writeFileSync(path.join(sessionsDir, "rollout-2026-03-16T23-05-52-session-live.jsonl"), [
      JSON.stringify({
        timestamp: "2026-03-16T23:05:52.000Z",
        type: "session_meta",
        payload: {
          id: "session-live",
          cwd: liveProjectDir,
        },
      }),
    ].join("\n"))

    writeFileSync(path.join(sessionsDir, "rollout-2026-03-16T20-05-52-session-missing.jsonl"), [
      JSON.stringify({
        timestamp: "2026-03-16T20:05:52.000Z",
        type: "session_meta",
        payload: {
          id: "session-missing",
          cwd: missingProjectDir,
        },
      }),
    ].join("\n"))

    writeFileSync(path.join(sessionsDir, "rollout-2026-03-16T21-05-52-session-relative.jsonl"), [
      JSON.stringify({
        timestamp: "2026-03-16T21:05:52.000Z",
        type: "session_meta",
        payload: {
          id: "session-relative",
          cwd: "./relative-path",
        },
      }),
    ].join("\n"))

    const projects = new CodexProjectDiscoveryAdapter().scan(homeDir)

    expect(projects).toEqual([
      {
        provider: "codex",
        localPath: liveProjectDir,
        title: "kanna",
        modifiedAt: Date.parse("2026-03-16T23:05:58.940134Z"),
      },
    ])
  })

  test("Codex adapter falls back to session timestamps and config projects when session index misses CLI entries", () => {
    const homeDir = makeTempDir()
    const sessionsDir = path.join(homeDir, ".codex", "sessions", "2026", "03", "16")
    const cliProjectDir = path.join(homeDir, "workspace", "codex-test-2")
    const configOnlyProjectDir = path.join(homeDir, "workspace", "config-only")
    mkdirSync(cliProjectDir, { recursive: true })
    mkdirSync(configOnlyProjectDir, { recursive: true })
    mkdirSync(sessionsDir, { recursive: true })

    writeFileSync(path.join(homeDir, ".codex", "session_index.jsonl"), "")
    writeFileSync(path.join(homeDir, ".codex", "config.toml"), [
      `personality = "pragmatic"`,
      `[projects."${configOnlyProjectDir}"]`,
      `trust_level = "trusted"`,
    ].join("\n"))

    writeFileSync(path.join(sessionsDir, "rollout-2026-03-16T23-42-24-cli-session.jsonl"), [
      JSON.stringify({
        timestamp: "2026-03-17T03:42:25.751Z",
        type: "session_meta",
        payload: {
          id: "cli-session",
          timestamp: "2026-03-17T03:42:24.578Z",
          cwd: cliProjectDir,
          originator: "codex-tui",
          source: "cli",
        },
      }),
    ].join("\n"))

    const projects = new CodexProjectDiscoveryAdapter().scan(homeDir)

    expect(projects.map((project) => project.localPath).sort()).toEqual([
      cliProjectDir,
      configOnlyProjectDir,
    ].sort())
    expect(projects.find((project) => project.localPath === cliProjectDir)?.modifiedAt).toBe(
      Date.parse("2026-03-17T03:42:25.751Z")
    )
  })

  test("Codex adapter reads a session_meta line longer than one read chunk and re-reads changed files", () => {
    const homeDir = makeTempDir()
    const sessionsDir = path.join(homeDir, ".codex", "sessions", "2026", "03", "16")
    const firstProjectDir = path.join(homeDir, "workspace", "first")
    const secondProjectDir = path.join(homeDir, "workspace", "second")
    mkdirSync(firstProjectDir, { recursive: true })
    mkdirSync(secondProjectDir, { recursive: true })
    mkdirSync(sessionsDir, { recursive: true })
    writeFileSync(path.join(homeDir, ".codex", "session_index.jsonl"), "")

    const sessionFile = path.join(sessionsDir, "rollout-2026-03-16T23-05-52-long-meta.jsonl")
    const writeSession = (cwd: string, mtime: Date) => {
      writeFileSync(sessionFile, [
        JSON.stringify({
          timestamp: "2026-03-16T23:05:52.000Z",
          type: "session_meta",
          payload: {
            id: "long-meta",
            cwd,
            base_instructions: "x".repeat(200 * 1024),
          },
        }),
        JSON.stringify({ type: "response_item", payload: { text: "y".repeat(100 * 1024) } }),
      ].join("\n"))
      utimesSync(sessionFile, mtime, mtime)
    }

    writeSession(firstProjectDir, new Date("2026-03-16T23:10:00.000Z"))
    expect(new CodexProjectDiscoveryAdapter().scan(homeDir).map((project) => project.localPath)).toEqual([
      firstProjectDir,
    ])

    writeSession(secondProjectDir, new Date("2026-03-16T23:20:00.000Z"))
    expect(new CodexProjectDiscoveryAdapter().scan(homeDir).map((project) => project.localPath)).toEqual([
      secondProjectDir,
    ])
  })

  test("Codex adapter skips a session file that Codex compressed away after it was listed", () => {
    const homeDir = makeTempDir()
    const projectDir = path.join(homeDir, "workspace", "kept")
    mkdirSync(projectDir, { recursive: true })
    const keptFile = path.join(homeDir, "rollout-kept.jsonl")
    writeFileSync(keptFile, JSON.stringify({ type: "session_meta", payload: { id: "kept", cwd: projectDir } }))
    const vanishedFile = path.join(homeDir, "rollout-vanished.jsonl")

    const projects = new CodexProjectDiscoveryAdapter(() => [vanishedFile, keptFile]).scan(homeDir)

    expect(projects.map((project) => project.localPath)).toEqual([projectDir])
  })

  test("discoverProjects de-dupes provider results by normalized path and keeps the newest timestamp", () => {
    const adapters: ProjectDiscoveryAdapter[] = [
      {
        provider: "claude",
        scan() {
          return [
            {
              provider: "claude",
              localPath: "/tmp/project",
              title: "Claude Project",
              modifiedAt: 10,
            },
          ]
        },
      },
      {
        provider: "codex",
        scan() {
          return [
            {
              provider: "codex",
              localPath: "/tmp/project",
              title: "Codex Project",
              modifiedAt: 20,
            },
            {
              provider: "codex",
              localPath: "/tmp/other-project",
              title: "Other Project",
              modifiedAt: 15,
            },
          ]
        },
      },
    ]

    expect(discoverProjects("/unused-home", adapters)).toEqual([
      {
        localPath: "/tmp/project",
        title: "Codex Project",
        modifiedAt: 20,
        discoveredByProviders: ["claude", "codex"],
      },
      {
        localPath: "/tmp/other-project",
        title: "Other Project",
        modifiedAt: 15,
        discoveredByProviders: ["codex"],
      },
    ])
  })
})
