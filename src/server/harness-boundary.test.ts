import { describe, expect, test } from "vite-plus/test"
import { join } from "node:path"
import { FULL_ACCESS_HARNESS, NEW_PROJECT_HARNESS } from "../shared/harness-profile"
import { boundaryRefusal, confinedBoundary, workspaceBoundary } from "./harness-boundary"

describe("harness boundary", () => {
  test("a full-access project has no boundary at all", () => {
    expect(workspaceBoundary(FULL_ACCESS_HARNESS, { projectRoot: "/work/app", cwd: "/work/app", additionalDirectories: [] })).toBeNull()
  })

  test("a workspace boundary can write the project, its Kanna worktrees, the chat's checkout and its stack roots, and nothing else", () => {
    const boundary = workspaceBoundary(NEW_PROJECT_HARNESS, {
      projectRoot: "/work/app",
      cwd: "/work/.kanna-worktrees/app/card-1",
      additionalDirectories: ["/work/lib"],
    })

    expect([...(boundary?.writeRoots ?? [])].sort()).toEqual(
      ["/work/app", join("/work", ".kanna-worktrees", "app"), "/work/.kanna-worktrees/app/card-1", "/work/lib"].sort(),
    )
    expect(boundary?.readRoots).toBeNull()
  })

  test("an allowlisted project passes its domains on, an open one leaves the network unrestricted", () => {
    const paths = { projectRoot: "/work/app", cwd: "/work/app", additionalDirectories: [] }

    const listed = workspaceBoundary({ ...NEW_PROJECT_HARNESS, network: "allowlist", allowedDomains: ["github.com"] }, paths)
    const open = workspaceBoundary(NEW_PROJECT_HARNESS, paths)

    expect(listed?.allowedDomains).toEqual(["github.com"])
    expect(open?.allowedDomains).toBeNull()
  })

  test("a path-confined subagent is bound to its paths for writes and reads, whatever the project allows", () => {
    const boundary = confinedBoundary(FULL_ACCESS_HARNESS, ["/work/app/src"])

    expect(boundary.writeRoots).toEqual(["/work/app/src"])
    expect(boundary.readRoots).toEqual(["/work/app/src"])
    expect(boundary.allowedDomains).toBeNull()
  })

  test("Antigravity is refused inside any boundary, because it approves every request itself, and allowed without one", () => {
    const boundary = workspaceBoundary(NEW_PROJECT_HARNESS, { projectRoot: "/work/app", cwd: "/work/app", additionalDirectories: [] })

    expect(boundaryRefusal(boundary, "antigravity")).toContain("Harness boundary")
    expect(boundaryRefusal(confinedBoundary(FULL_ACCESS_HARNESS, ["/work/app"]), "antigravity")).not.toBeNull()
    expect(boundaryRefusal(boundary, "claude")).toBeNull()
    expect(boundaryRefusal(null, "antigravity")).toBeNull()
  })
})
