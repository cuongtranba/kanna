import { beforeEach, describe, expect, test } from "vite-plus/test"
import { createElement, useState } from "react"
import { act } from "react"
import { clickOn, mountElement } from "#client/lib/testing/mountView.tsx"
import { TooltipProvider } from "#client/components/ui/tooltip.tsx"
import { SharePopover, SharePopoverBody } from "#client/components/share/SharePopover.tsx"
import { ShareButton } from "#client/components/share/ShareButton.tsx"
import type { ShareSummary } from "#shared/session-share/types.ts"

const FIXED_NOW = 1_700_000_000_000

const MOCK_SUMMARY: ShareSummary = {
  tokenId: "tok-1",
  chatId: "c1",
  url: "https://example.com/share/tok-1",
  expiresAt: FIXED_NOW + 3_600_000 * 24,
  createdAt: FIXED_NOW,
  revoked: false,
}

async function mountBody(props: {
  chatId: string
  shares: readonly ShareSummary[]
  onMint?: (chatId: string) => Promise<void>
  onRevoke?: (tokenId: string) => Promise<void>
}) {
  return mountElement(
    createElement(SharePopoverBody, {
      chatId: props.chatId,
      shares: props.shares,
      now: FIXED_NOW,
      onMint: props.onMint ?? (async () => { }),
      onRevoke: props.onRevoke ?? (async () => { }),
    }),
  )
}

describe("SharePopoverBody", () => {
  beforeEach(() => {
    document.body.innerHTML = ""
  })

  test("renders Create share link button when no shares exist", async () => {
    const { container } = await mountBody({ chatId: "c1", shares: [] })
    const html = container.innerHTML
    expect(html).toContain("Create share link")
    expect(html).toContain("No active share links")
  })

  test("Mint click calls onMint with chatId", async () => {
    const calls: string[] = []
    const { container } = await mountBody({
      chatId: "c1",
      shares: [],
      onMint: async (chatId: string) => { calls.push(chatId) },
    })
    const btn = container.querySelector("button[data-share-mint]") as HTMLButtonElement | null
    expect(btn).not.toBeNull()
    await clickOn(btn!)
    expect(calls).toEqual(["c1"])
  })

  test("Mint disables the button while in flight and re-enables it after settle", async () => {
    let release: (() => void) | undefined
    const inFlight = new Promise<void>((resolve) => { release = resolve })
    const { container } = await mountBody({
      chatId: "c1",
      shares: [],
      onMint: async () => inFlight,
    })
    const btn = () => container.querySelector("button[data-share-mint]") as HTMLButtonElement
    expect(btn().disabled).toBe(false)

    await clickOn(btn())
    expect(btn().disabled).toBe(true)
    expect(container.innerHTML).toContain("Creating…")

    await act(async () => { release!(); await inFlight })
    expect(btn().disabled).toBe(false)
    expect(container.innerHTML).toContain("Create share link")
  })

  test("Mint re-enables the button when onMint rejects", async () => {
    const { container } = await mountBody({
      chatId: "c1",
      shares: [],
      onMint: async () => { throw new Error("mint failed") },
    })
    const btn = () => container.querySelector("button[data-share-mint]") as HTMLButtonElement
    await clickOn(btn())
    expect(btn().disabled).toBe(false)
  })

  test("Renders active share with copy + revoke + expiry text", async () => {
    const { container } = await mountBody({
      chatId: "c1",
      shares: [MOCK_SUMMARY],
    })
    const html = container.innerHTML
    expect(html).toContain("https://example.com/share/tok-1")
    expect(html).toContain("Copy")
    expect(html).toContain("Revoke")
    expect(html).toContain("Expires in")
  })

  test("links that are revoked or past their expiry are not offered as active", async () => {
    const { container } = await mountBody({
      chatId: "c1",
      shares: [
        { ...MOCK_SUMMARY, tokenId: "expired", url: "https://example.com/share/expired", expiresAt: FIXED_NOW },
        { ...MOCK_SUMMARY, tokenId: "revoked", url: "https://example.com/share/revoked", revoked: true },
        MOCK_SUMMARY,
      ],
    })
    expect([...container.querySelectorAll("code")].map((code) => code.textContent)).toEqual([MOCK_SUMMARY.url])
  })

  test("Trigger click toggles popover open (regression: asChild composition)", async () => {
    let openState = false
    const setOpen = (next: boolean) => { openState = next }
    function Harness() {
      const [open, setOpenInner] = useState(false)
      return createElement(SharePopover, {
        chatId: "c1",
        shares: [],
        open,
        onOpenChange: (next: boolean) => {
          setOpenInner(next)
          setOpen(next)
        },
        trigger: createElement(ShareButton),
        onMint: async () => { },
        onRevoke: async () => { },
      })
    }
    const { container } = await mountElement(createElement(TooltipProvider, null, createElement(Harness)))
    const btn = container.querySelector("button[aria-label='Public link']") as HTMLButtonElement | null
    expect(btn).not.toBeNull()
    await clickOn(btn!)
    expect(openState).toBe(true)
  })

  test("Revoke click calls onRevoke with tokenId", async () => {
    const calls: string[] = []
    const { container } = await mountBody({
      chatId: "c1",
      shares: [MOCK_SUMMARY],
      onRevoke: async (tokenId: string) => { calls.push(tokenId) },
    })
    const btn = container.querySelector("button[data-share-revoke]") as HTMLButtonElement | null
    expect(btn).not.toBeNull()
    await clickOn(btn!)
    expect(calls).toEqual(["tok-1"])
  })
})
