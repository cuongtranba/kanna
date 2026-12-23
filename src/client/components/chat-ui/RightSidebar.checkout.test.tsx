import { afterEach, expect, test } from "vite-plus/test"
import { act, createElement, type ComponentProps, type ReactElement } from "react"
import { createRoot, type Root } from "react-dom/client"
import { renderClientMarkup, type ClientRenderResult } from "#client/lib/testing/renderClientMarkup.tsx"
import { useDiffCommitStore } from "#client/stores/diffCommitStore.ts"
import { useRightSidebarStore } from "#client/stores/rightSidebarStore.ts"
import { TooltipProvider } from "#client/components/ui/tooltip.tsx"
import { RightSidebar } from "#client/components/chat-ui/RightSidebar.tsx"
import type { CheckoutIdentity } from "#client/lib/checkoutOwner.ts"

const MAIN_CHECKOUT = "p-app@/work/app"
const WORKTREE = "p-app@/work/.kanna-worktrees/app/feature-x"

const CHECKOUTS: Record<string, CheckoutIdentity> = {
  [MAIN_CHECKOUT]: { ownerKey: MAIN_CHECKOUT, repoLabel: "app · work", worktreeName: null, path: "/work/app" },
  [WORKTREE]: { ownerKey: WORKTREE, repoLabel: "app · work", worktreeName: "feature-x", path: "/work/.kanna-worktrees/app/feature-x" },
}

let rendered: ClientRenderResult | null = null

afterEach(async () => {
  await rendered?.cleanup()
  rendered = null
  useDiffCommitStore.setState({ checkedPathsByProjectId: {} })
  useRightSidebarStore.setState({ projectUi: {}, projects: {} })
})

const unused = async (): Promise<never> => {
  throw new Error("not exercised")
}

function sidebarProps(ownerKey: string | null): ComponentProps<typeof RightSidebar> {
  return {
    projectId: "p-app",
    checkout: ownerKey === null ? null : CHECKOUTS[ownerKey] ?? null,
    diffs: {
      status: "ready",
      branchName: "feature-x",
      defaultBranchName: "main",
      files: [{ path: "src/app.ts", changeType: "modified", isUntracked: false, additions: 1, deletions: 1, patchDigest: "d1" }],
      branchHistory: { entries: [] },
    },
    editorLabel: "Cursor",
    diffRenderMode: "unified",
    wrapLines: false,
    fileActions: {
      onOpenFile: async () => {},
      onOpenInFinder: async () => {},
      onDiscardFile: async () => {},
      onIgnoreFile: async () => {},
      onIgnoreFolder: async () => {},
      onCopyFilePath: async () => {},
      onCopyRelativePath: async () => {},
    },
    onLoadPatch: async () => "",
    onListBranches: async () => ({ recent: [], local: [], remote: [], pullRequests: [], pullRequestsStatus: "unavailable" as const }),
    onCheckoutBranch: async () => {},
    onCreateBranch: async () => {},
    onGenerateCommitMessage: async () => ({ subject: "", body: "" }),
    onPreviewMergeBranch: unused,
    onMergeBranch: unused,
    onInitializeGit: unused,
    onGetGitHubPublishInfo: unused,
    onCheckGitHubRepoAvailability: unused,
    onSetupGitHub: unused,
    onCommit: async () => null,
    onSyncWithRemote: async () => null,
    onDiffRenderModeChange: () => {},
    onWrapLinesChange: () => {},
  }
}

async function show(ownerKey: string): Promise<HTMLElement> {
  await rendered?.cleanup()
  rendered = await renderClientMarkup(createElement(TooltipProvider, null, createElement(RightSidebar, sidebarProps(ownerKey))))
  const changesTab = [...rendered.container.querySelectorAll("button")].find((node) => node.textContent === "Changes")
  if (changesTab) {
    await act(async () => {
      changesTab.dispatchEvent(new MouseEvent("click", { bubbles: true }))
    })
  }
  return rendered.container
}

function stageToggle(container: HTMLElement): HTMLButtonElement {
  const toggle = [...container.querySelectorAll("button[aria-checked]")].find((node) => /all files/.test(node.getAttribute("aria-label") ?? ""))
  if (!(toggle instanceof HTMLButtonElement)) throw new Error("no stage toggle")
  return toggle
}

function commitMessage(container: HTMLElement): HTMLInputElement | HTMLTextAreaElement {
  const field = container.querySelector('[placeholder="Commit message (override)"]')
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) throw new Error("no commit message field")
  return field
}

async function typeCommitMessage(container: HTMLElement, value: string): Promise<void> {
  const field = commitMessage(container)
  await act(async () => {
    const prototype = field instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype
    Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(field, value)
    field.dispatchEvent(new Event("input", { bubbles: true }))
  })
}

test("excluding a file from a commit in one checkout leaves it included in another checkout of the same project", async () => {
  const main = await show(MAIN_CHECKOUT)
  await act(async () => {
    stageToggle(main).dispatchEvent(new MouseEvent("click", { bubbles: true }))
  })
  expect(stageToggle(main).getAttribute("aria-checked")).toBe("false")

  const worktree = await show(WORKTREE)
  expect(stageToggle(worktree).getAttribute("aria-checked")).toBe("true")

  const mainAgain = await show(MAIN_CHECKOUT)
  expect(stageToggle(mainAgain).getAttribute("aria-checked")).toBe("false")
})

test("a commit message typed for one checkout is not offered in another checkout", async () => {
  const main = await show(MAIN_CHECKOUT)
  await typeCommitMessage(main, "fix: main checkout only")

  const worktree = await show(WORKTREE)
  expect(commitMessage(worktree).value).toBe("")

  const mainAgain = await show(MAIN_CHECKOUT)
  expect(commitMessage(mainAgain).value).toBe("fix: main checkout only")
})

interface DeferredCommit {
  checkout: string
  args: Parameters<ComponentProps<typeof RightSidebar>["onCommit"]>[0]
  resolve: (ok: boolean) => void
}

interface LiveSidebar {
  container: HTMLElement
  show: (ownerKey: string) => Promise<void>
  unmount: () => Promise<void>
}

async function mountLive(commits: DeferredCommit[]): Promise<LiveSidebar> {
  const container = document.createElement("div")
  document.body.appendChild(container)
  let root: Root | null = null
  const element = (ownerKey: string): ReactElement => createElement(TooltipProvider, null, createElement(RightSidebar, {
    ...sidebarProps(ownerKey),
    onCommit: (args) => new Promise((resolve) => {
      commits.push({ checkout: ownerKey, args, resolve: (ok) => resolve(ok
        ? { ok: true, snapshotChanged: true, mode: args.mode, branchName: "feature-x", pushed: false }
        : { ok: false, title: "Commit failed", message: "hook rejected the commit", mode: args.mode, phase: "commit" }) })
    }),
  }))
  const show = async (ownerKey: string) => {
    await act(async () => {
      root ??= createRoot(container)
      root.render(element(ownerKey))
    })
    const changesTab = [...container.querySelectorAll("button")].find((node) => node.textContent === "Changes")
    if (changesTab) {
      await act(async () => {
        changesTab.dispatchEvent(new MouseEvent("click", { bubbles: true }))
      })
    }
  }
  return {
    container,
    show,
    unmount: async () => {
      await act(async () => root?.unmount())
      container.remove()
    },
  }
}

function commitButton(container: HTMLElement): HTMLButtonElement {
  const button = [...container.querySelectorAll("button")].find((node) => /^Commit/.test(node.textContent?.trim() ?? ""))
  if (!(button instanceof HTMLButtonElement)) throw new Error("no commit button")
  return button
}

test("a commit still running in checkout A lands on A only, after the panel moved to checkout B with the same file names", async () => {
  const commits: DeferredCommit[] = []
  const live = await mountLive(commits)
  try {
    await live.show(MAIN_CHECKOUT)
    await typeCommitMessage(live.container, "fix: main checkout")
    await act(async () => {
      commitButton(live.container).dispatchEvent(new MouseEvent("click", { bubbles: true }))
    })
    expect(commits.map((commit) => [commit.checkout, commit.args.summary, commit.args.paths])).toEqual([[MAIN_CHECKOUT, "fix: main checkout", ["src/app.ts"]]])

    await live.show(WORKTREE)
    await typeCommitMessage(live.container, "fix: worktree")
    expect(commitButton(live.container).disabled).toBe(false)

    await act(async () => commits[0]?.resolve(true))
    expect(commitMessage(live.container).value).toBe("fix: worktree")
    expect(stageToggle(live.container).getAttribute("aria-checked")).toBe("true")

    await live.show(MAIN_CHECKOUT)
    expect(commitMessage(live.container).value).toBe("")
  } finally {
    await live.unmount()
  }
})

test("a commit that fails in checkout A after switching to B keeps A's message and leaves B untouched", async () => {
  const commits: DeferredCommit[] = []
  const live = await mountLive(commits)
  try {
    await live.show(MAIN_CHECKOUT)
    await typeCommitMessage(live.container, "fix: main checkout")
    await act(async () => {
      commitButton(live.container).dispatchEvent(new MouseEvent("click", { bubbles: true }))
    })
    await live.show(WORKTREE)
    await act(async () => commits[0]?.resolve(false))
    expect(commitMessage(live.container).value).toBe("")
    await live.show(MAIN_CHECKOUT)
    expect(commitMessage(live.container).value).toBe("fix: main checkout")
  } finally {
    await live.unmount()
  }
})

test("the panel names the repository and checkout a commit will land in, beside the branch", async () => {
  const worktree = await show(WORKTREE)
  expect(worktree.querySelector("[data-checkout-label]")?.textContent).toContain("app · work")
  expect(worktree.querySelector("[data-checkout-label]")?.textContent).toContain("worktree feature-x")
  const main = await show(MAIN_CHECKOUT)
  expect(main.querySelector("[data-checkout-label]")?.textContent).toContain("main checkout")
})

test("while a session's checkout is still loading the panel offers no git actions", async () => {
  rendered = await renderClientMarkup(createElement(TooltipProvider, null, createElement(RightSidebar, sidebarProps(null))))
  expect(rendered.container.querySelector('[role="status"]')?.textContent).toContain("Loading this session's checkout")
  expect(rendered.container.querySelector('[placeholder="Commit message (override)"]')).toBeNull()
  expect([...rendered.container.querySelectorAll("button")].some((node) => /^Commit|Push to GitHub/.test(node.textContent?.trim() ?? ""))).toBe(false)
})

test("opening the panel on a checkout that already has changes lists them instead of the branch history", async () => {
  rendered = await renderClientMarkup(createElement(TooltipProvider, null, createElement(RightSidebar, sidebarProps(MAIN_CHECKOUT))))
  await act(async () => {})
  expect(rendered.container.textContent).not.toContain("No recent commits")
  expect(stageToggle(rendered.container).getAttribute("aria-label")).toMatch(/all files/)
})
