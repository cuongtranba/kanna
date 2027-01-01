import { act, type ReactNode } from "react"
import { describe, expect, test } from "vite-plus/test"
import type { ChatStateTimings, KannaStatus } from "#shared/types.ts"
import { renderForLoopCheck } from "#client/lib/testing/renderForLoopCheck.tsx"
import { ChatNavbar } from "#client/components/chat-ui/ChatNavbar.tsx"
import { TooltipProvider } from "#client/components/ui/tooltip.tsx"
import { useFollowedSessionsStore } from "#client/stores/followedSessionsStore.ts"
import { ChatTabScopedStore } from "#client/stores/chatTabScopedStore.ts"

function baseProps() {
  return {
    onNewChat: () => {},
    currentChatId: "chat-1",
  }
}

function mounted(ui: ReactNode) {
  return renderForLoopCheck(
    <ChatTabScopedStore.Provider init={undefined}>
      <TooltipProvider>{ui}</TooltipProvider>
    </ChatTabScopedStore.Provider>,
  )
}

function silenceButton(label: string): HTMLButtonElement | null {
  return document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
}

describe("ChatNavbar new session", () => {
  test("names the button the way the rail does", async () => {
    const r = await mounted(<ChatNavbar {...baseProps()} />)
    try {
      expect(document.querySelector('[aria-label="New session"]')).not.toBeNull()
    } finally {
      await r.cleanup()
    }
  })
})

describe("ChatNavbar silence", () => {
  test("a chat that is not silenced shows no bell in the bar, because silencing lives in More actions", async () => {
    const r = await mounted(<ChatNavbar {...baseProps()} silent={false} onToggleSilent={() => {}} />)
    try {
      expect(r.loopWarnings).toEqual([])
      expect(silenceButton("Silence notifications")).toBeNull()
      expect(silenceButton("Unsilence notifications")).toBeNull()
      expect(document.querySelectorAll('button[aria-label="More actions"]').length).toBe(2)
    } finally {
      await r.cleanup()
    }
  })

  test("a silenced chat shows the Silenced note as a pressed button", async () => {
    const r = await mounted(<ChatNavbar {...baseProps()} silent={true} onToggleSilent={() => {}} />)
    try {
      expect(r.loopWarnings).toEqual([])
      const note = silenceButton("Unsilence notifications")
      expect(note?.textContent).toBe("Silenced")
      expect(note?.querySelector("svg.lucide-bell-off")).not.toBeNull()
      expect(note?.getAttribute("aria-pressed")).toBe("true")
    } finally {
      await r.cleanup()
    }
  })

  test("pressing the Silenced note toggles silence", async () => {
    let called = 0
    const r = await mounted(<ChatNavbar {...baseProps()} silent={true} onToggleSilent={() => { called++ }} />)
    try {
      silenceButton("Unsilence notifications")?.click()
      expect(called).toBe(1)
    } finally {
      await r.cleanup()
    }
  })

  test("a silence request in flight shows a busy note before the chat reads as silenced", async () => {
    const r = await mounted(<ChatNavbar {...baseProps()} silent={false} silentPending onToggleSilent={() => {}} />)
    try {
      const note = silenceButton("Silence notifications")
      expect(note?.getAttribute("aria-busy")).toBe("true")
      expect(note?.disabled).toBe(true)
    } finally {
      await r.cleanup()
    }
  })

  test("no Silenced note when the chat cannot be silenced", async () => {
    const r = await mounted(<ChatNavbar {...baseProps()} silent={true} />)
    try {
      expect(silenceButton("Unsilence notifications")).toBeNull()
    } finally {
      await r.cleanup()
    }
  })
})

describe("ChatNavbar session status", () => {
  function timingsAt(derivedAtMs: number): ChatStateTimings {
    return {
      derivedAtMs,
      stateEnteredAt: 0,
      activeSessionStartedAt: 0,
      chatCreatedAt: 0,
      cumulativeMs: { idle: 0, starting: 0, running: derivedAtMs, waiting_for_user: 0, failed: 0 },
      lastTurnDurationMs: null,
    }
  }

  async function statusText(status: KannaStatus): Promise<string | null> {
    const r = await mounted(<ChatNavbar {...baseProps()} timings={timingsAt(22_000)} status={status} />)
    try {
      expect(r.loopWarnings).toEqual([])
      return document.querySelector("[data-session-status]")?.textContent ?? null
    } finally {
      await r.cleanup()
    }
  }

  test("a resting chat shows no status", async () => {
    expect(await statusText("idle")).toBeNull()
  })

  test("a running chat shows its state and the time in it", async () => {
    expect(await statusText("running")).toBe("Running0:22")
  })

  test("a chat that needs you shows its state and the wait", async () => {
    expect(await statusText("waiting_for_user")).toBe("Needs you0:22")
  })

  test("a failed chat shows its state without a timer", async () => {
    expect(await statusText("failed")).toBe("Failed")
  })

  test("the status opens Session activity with the time in the state and the totals", async () => {
    const r = await mounted(<ChatNavbar {...baseProps()} timings={timingsAt(22_000)} status="running" turnDurationsMs={[4_000]} />)
    try {
      const status = document.querySelector<HTMLButtonElement>("[data-session-status]")
      expect(status?.getAttribute("aria-expanded")).toBe("false")
      await act(async () => { status?.click() })
      const activity = document.querySelector('[role="dialog"][aria-label="Session activity"]')
      expect(activity?.textContent).toContain("Running for 22s")
      expect(activity?.textContent).toContain("2 turns")
      expect(activity?.textContent).toContain("Running in total22s")
      expect(status?.getAttribute("aria-expanded")).toBe("true")
    } finally {
      await r.cleanup()
    }
  })
})

describe("ChatNavbar checkout", () => {
  const project = { localPath: "/Users/x/repo/kanna", onToggleRightSidebar: () => {} }

  test("the branch sits in the bar as the way into its changes", async () => {
    const r = await mounted(<ChatNavbar {...baseProps()} {...project} gitStatus="ready" branchName="feat/header" />)
    try {
      expect(document.querySelector('button[aria-label="Changes on feat/header"]')?.textContent).toBe("feat/header")
    } finally {
      await r.cleanup()
    }
  })

  test("a folder without a repository offers the Git setup by name", async () => {
    const r = await mounted(<ChatNavbar {...baseProps()} {...project} hasGitRepo={false} />)
    try {
      const buttons = [...document.querySelectorAll("header button")].map((button) => button.textContent)
      expect(buttons).toContain("Set up Git")
    } finally {
      await r.cleanup()
    }
  })
})

describe("ChatNavbar following pill", () => {
  test("hidden when chat is not followed, no render loop", async () => {
    useFollowedSessionsStore.getState().setFollowed([])
    const r = await renderForLoopCheck(
      <ChatTabScopedStore.Provider init={undefined}>
        <TooltipProvider>
          <ChatNavbar {...baseProps()} />
        </TooltipProvider>
      </ChatTabScopedStore.Provider>,
    )
    try {
      expect(r.loopWarnings).toEqual([])
      expect(r.thrown).toBeNull()
      const text = document.body.textContent ?? ""
      expect(text).not.toContain("following")
    } finally {
      await r.cleanup()
    }
  })

  test("shown when the active chat is followed, no render loop", async () => {
    useFollowedSessionsStore.getState().setFollowed(["chat-1"])
    const r = await renderForLoopCheck(
      <ChatTabScopedStore.Provider init={undefined}>
        <TooltipProvider>
          <ChatNavbar {...baseProps()} />
        </TooltipProvider>
      </ChatTabScopedStore.Provider>,
    )
    try {
      expect(r.loopWarnings).toEqual([])
      expect(r.thrown).toBeNull()
      const text = document.body.textContent ?? ""
      expect(text).toContain("following")
    } finally {
      await r.cleanup()
      useFollowedSessionsStore.getState().setFollowed([])
    }
  })
})
