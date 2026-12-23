import { afterEach, expect, test } from "vite-plus/test"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import "#client/lib/testing/setupHappyDom.ts"
import type { TranscriptMessageOf } from "#shared/types.ts"
import { AccountInfoMessage } from "#client/components/messages/AccountInfoMessage.tsx"

const mounted: Array<{ root: Root; container: HTMLElement }> = []

afterEach(() => {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount())
    container.remove()
  }
})

function accountMessage(): TranscriptMessageOf<"account_info"> {
  return {
    id: "account-1",
    kind: "account_info",
    accountInfo: { email: "dev@example.com", subscriptionType: "max", tokenSource: "claude-max" },
    timestamp: "2026-12-16T09:00:00.000Z",
  }
}

async function mount() {
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  mounted.push({ root, container })
  await act(async () => {
    root.render(<AccountInfoMessage message={accountMessage()} />)
  })
  return container
}

test("the compact account line is one focusable disclosure that names the account and its source", async () => {
  const container = await mount()
  const toggle = container.querySelector("button")

  expect(toggle?.getAttribute("aria-expanded")).toBe("false")
  expect(toggle?.textContent).toContain("Account")
  expect(toggle?.textContent).toContain("dev@example.com")
  expect(toggle?.textContent).toContain("Claude Max")
  toggle?.focus()
  expect(document.activeElement).toBe(toggle)
})

test("opening the account line reveals the plan and email details", async () => {
  const container = await mount()
  const toggle = container.querySelector("button")
  expect(container.textContent).not.toContain("Plan")

  await act(async () => { toggle?.click() })

  expect(toggle?.getAttribute("aria-expanded")).toBe("true")
  const details = container.querySelector("dl")?.textContent ?? ""
  expect(details).toContain("Plan")
  expect(details).toContain("max")
  expect(details).toContain("dev@example.com")
})
