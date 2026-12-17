import type { HookInput } from "@anthropic-ai/claude-agent-sdk"
import { describe, expect, test } from "vite-plus/test"
import { homedir } from "node:os"
import { join } from "node:path"
import { FULL_ACCESS_HARNESS, WORKSPACE_HARNESS } from "#shared/harness-profile.ts"
import { buildBoundaryGuardMatcher, claudeWorkingDirectories, type BoundaryFs } from "#server/claude-boundary.ts"
import { confinedBoundary, workspaceBoundary, type HarnessBoundary } from "#server/harness-boundary.ts"

const PROJECT = "/work/app"
const PROJECT_REAL = "/data/app"
const WORKTREES = "/work/.kanna-worktrees/app"
const CARD = "/work/.kanna-worktrees/app/card-1"
const STACK = "/work/lib"

const projectLinkedElsewhereFs: BoundaryFs = {
  realpath: (p) => {
    if (p === PROJECT || p.startsWith(`${PROJECT}/`)) return PROJECT_REAL + p.slice(PROJECT.length)
    return p
  },
  exists: () => true,
}

function preToolUse(toolName: string, toolInput: Record<string, string>, cwd: string): HookInput {
  return {
    hook_event_name: "PreToolUse",
    tool_name: toolName,
    tool_input: toolInput,
    tool_use_id: "tu-1",
    session_id: "s1",
    transcript_path: "/tmp/t",
    cwd,
  }
}

async function decisionFor(boundary: HarnessBoundary, toolName: string, toolInput: Record<string, string>, cwd: string) {
  const [hook] = buildBoundaryGuardMatcher(boundary, projectLinkedElsewhereFs).hooks
  const output = await hook(preToolUse(toolName, toolInput, cwd), "tu-1", { signal: new AbortController().signal })
  return "hookSpecificOutput" in output && output.hookSpecificOutput?.hookEventName === "PreToolUse"
    ? output.hookSpecificOutput.permissionDecision
    : undefined
}

function cardWorkspace(): HarnessBoundary {
  const boundary = workspaceBoundary(WORKSPACE_HARNESS, { projectRoot: PROJECT, cwd: CARD, additionalDirectories: [STACK] })
  if (boundary === null) throw new Error("a workspace harness has a boundary")
  return boundary
}

describe("claudeWorkingDirectories", () => {
  test("a workspace boundary makes every write root a working directory and turns on Claude Code's own write block", () => {
    const dirs = claudeWorkingDirectories(cardWorkspace(), CARD, [STACK], projectLinkedElsewhereFs)

    expect([...dirs.additionalDirectories].sort()).toEqual([PROJECT, WORKTREES, STACK].sort())
    expect(dirs.settings?.permissions?.blockWritesOutsideWorkingDirectories).toBe(true)
    expect([...(dirs.settings?.permissions?.workingDirectoriesAsGiven ?? [])].sort()).toEqual(
      [PROJECT_REAL, WORKTREES, CARD, STACK].sort(),
    )
  })

  test("an unbounded or path-confined session keeps its own directories and gets no write setting", () => {
    const unbounded = claudeWorkingDirectories(undefined, PROJECT, [STACK], projectLinkedElsewhereFs)
    const confined = claudeWorkingDirectories(confinedBoundary(FULL_ACCESS_HARNESS, [STACK]), PROJECT, [], projectLinkedElsewhereFs)

    expect(unbounded).toEqual({ additionalDirectories: [STACK], settings: null })
    expect(confined).toEqual({ additionalDirectories: [], settings: null })
  })
})

describe("buildBoundaryGuardMatcher", () => {
  test("a workspace session's writes are left to Claude Code, so its plan file and auto memory are not refused", async () => {
    const boundary = cardWorkspace()

    for (const target of [
      join(homedir(), ".claude", "plans", "quiet-river.md"),
      join(homedir(), ".claude", "projects", "-work-app", "memory", "MEMORY.md"),
      join(CARD, "src", "a.ts"),
    ]) {
      expect(await decisionFor(boundary, "Write", { file_path: target }, CARD)).toBeUndefined()
    }
  })

  test("a path-confined session is still refused a write outside its allowed paths", async () => {
    const boundary = confinedBoundary(FULL_ACCESS_HARNESS, [STACK])

    expect(await decisionFor(boundary, "Write", { file_path: join(STACK, "ok.ts") }, PROJECT)).toBeUndefined()
    expect(await decisionFor(boundary, "Write", { file_path: join(homedir(), ".claude", "plans", "x.md") }, PROJECT)).toBe("deny")
  })
})
