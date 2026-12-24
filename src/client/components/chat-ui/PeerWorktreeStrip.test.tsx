import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, test } from "vite-plus/test"
import { PeerWorktreeStrip } from "#client/components/chat-ui/PeerWorktreeStrip.tsx"
import type { ResolvedProjectBinding } from "#shared/types.ts"

const makeBinding = (overrides: Partial<ResolvedProjectBinding> = {}): ResolvedProjectBinding => ({
  projectId: "proj-1",
  projectTitle: "My Project",
  worktreePath: "/home/user/project",
  role: "primary",
  projectStatus: "active",
  ...overrides,
})

describe("PeerWorktreeStrip", () => {
  test("renders nothing when bindings has 0 entries", () => {
    const html = renderToStaticMarkup(
      createElement(PeerWorktreeStrip, { bindings: [], provider: null, onOpenPath: () => undefined })
    )
    expect(html).toBe("")
  })

  test("renders nothing when bindings has exactly 1 entry", () => {
    const html = renderToStaticMarkup(
      createElement(PeerWorktreeStrip, {
        bindings: [makeBinding()],
        provider: null,
        onOpenPath: () => undefined,
      })
    )
    expect(html).toBe("")
  })

  test("renders basename labels for each binding when 2+ entries", () => {
    const bindings: ResolvedProjectBinding[] = [
      makeBinding({ worktreePath: "/home/user/backend", role: "primary" }),
      makeBinding({ worktreePath: "/home/user/frontend", role: "additional" }),
    ]
    const html = renderToStaticMarkup(
      createElement(PeerWorktreeStrip, { bindings, provider: null, onOpenPath: () => undefined })
    )
    expect(html).toContain(">backend<")
    expect(html).toContain(">frontend<")
  })

  test("primary binding shows filled dot (●), additional shows open circle (○)", () => {
    const bindings: ResolvedProjectBinding[] = [
      makeBinding({ worktreePath: "/home/user/backend", role: "primary" }),
      makeBinding({ worktreePath: "/home/user/frontend", role: "additional" }),
    ]
    const html = renderToStaticMarkup(
      createElement(PeerWorktreeStrip, { bindings, provider: null, onOpenPath: () => undefined })
    )
    expect(html).toContain("●")
    expect(html).toContain("○")
  })

  test("missing peer binding renders with line-through class", () => {
    const bindings: ResolvedProjectBinding[] = [
      makeBinding({ worktreePath: "/home/user/backend", role: "primary" }),
      makeBinding({ worktreePath: "/home/user/missing-proj", role: "additional", projectStatus: "missing" }),
    ]
    const html = renderToStaticMarkup(
      createElement(PeerWorktreeStrip, { bindings, provider: null, onOpenPath: () => undefined })
    )
    expect(html).toContain("line-through")
  })

  test("codex provider shows 'codex: cwd-only' label", () => {
    const bindings: ResolvedProjectBinding[] = [
      makeBinding({ worktreePath: "/home/user/backend", role: "primary" }),
      makeBinding({ worktreePath: "/home/user/frontend", role: "additional" }),
    ]
    const html = renderToStaticMarkup(
      createElement(PeerWorktreeStrip, { bindings, provider: "codex", onOpenPath: () => undefined })
    )
    expect(html).toContain("codex: cwd-only")
  })
})
