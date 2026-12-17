import { afterEach, describe, expect, test } from "vite-plus/test"
import { act } from "react"
import type { ChatGptLoginOutcome, ChatGptOverview } from "#shared/chatgpt/types.schema.ts"
import { renderClientMarkup } from "#client/lib/testing/renderClientMarkup.tsx"
import { waitFor } from "#client/lib/testing/waitFor.ts"
import { useChatGptStore } from "#client/stores/chatGptStore.ts"
import { ChatGptSection, type ChatGptCommands } from "#client/app/ChatGptSection.tsx"

const STORE_INITIAL = useChatGptStore.getInitialState()

const REDIRECT_URI = "http://127.0.0.1:1457/auth/callback"
const SESSION = { authorizeUrl: "https://auth.example/authorize?state=abc", redirectUri: REDIRECT_URI, callbackListening: true, reauthorizing: false }
const CONNECTED: ChatGptOverview = {
  selectedProfileId: "p1",
  profiles: [
    { id: "p1", email: "owner@example.test", state: "plan_usage_enabled", accessTokenExpiresAt: null },
    { id: "p2", email: "other@example.test", state: "plan_usage_disabled", accessTokenExpiresAt: null },
  ],
  loginPending: false,
  lastLogin: null,
}

afterEach(() => {
  useChatGptStore.setState(STORE_INITIAL)
})

function commandsAnswering(outcome: ChatGptLoginOutcome, pasted: string[]): ChatGptCommands {
  return {
    startLogin: async () => SESSION,
    completeLogin: async (callbackUrl) => {
      pasted.push(callbackUrl)
      return outcome
    },
    select: async () => true,
    logout: async () => ({ ok: true, signedOut: true }),
  }
}

function type(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value)
  input.dispatchEvent(new Event("input", { bubbles: true }))
}

function button(container: HTMLElement, text: string): HTMLButtonElement | undefined {
  return [...container.querySelectorAll("button")].find((candidate) => candidate.textContent === text)
}

describe("ChatGptSection", () => {
  test("lists each account with its plan-usage state and points to ChatGPT Settings → Usage when plan usage was not granted", async () => {
    useChatGptStore.getState().setOverview(CONNECTED)

    const rendered = await renderClientMarkup(<ChatGptSection commands={commandsAnswering({ kind: "expired" }, [])} />)

    expect(rendered.container.textContent).toContain("owner@example.test")
    expect(rendered.container.textContent).toContain("Plan usage on")
    expect(rendered.container.textContent).toContain("Plan usage off")
    expect(rendered.container.textContent).toContain("Plan usage was not granted")
    expect(rendered.container.querySelector("a[href='https://chatgpt.com/#settings']")).not.toBeNull()
    await rendered.cleanup()
  })

  test("a redirect address pasted while the sign-in waits is sent to the server and an expired answer is explained", async () => {
    const pasted: string[] = []
    useChatGptStore.getState().setOverview({ ...CONNECTED, loginPending: true })
    useChatGptStore.getState().beginSession({ ...SESSION, callbackListening: false })
    const landed = `${REDIRECT_URI}?code=abc&state=old`

    const rendered = await renderClientMarkup(<ChatGptSection commands={commandsAnswering({ kind: "expired" }, pasted)} />)
    const input = rendered.container.querySelector<HTMLInputElement>("input[aria-label='Redirect URL']")
    await act(async () => type(input!, landed))
    await act(async () => button(rendered.container, "Complete")?.click())
    await waitFor(() => pasted.length === 1, 2000, "the pasted address to reach completeLogin")
    await waitFor(() => rendered.container.textContent?.includes("another or an already used sign-in") === true, 2000, "the expired notice")

    expect(pasted).toEqual([landed])
    expect(rendered.container.textContent).toContain("copy the full address from the address bar")
    await rendered.cleanup()
  })

  test("a sign-in finished by the server's loopback listener replaces the waiting panel with the connected account without any click", async () => {
    useChatGptStore.getState().setOverview({ ...CONNECTED, profiles: [], selectedProfileId: null, loginPending: true })
    useChatGptStore.getState().beginSession(SESSION)

    const rendered = await renderClientMarkup(<ChatGptSection commands={commandsAnswering({ kind: "expired" }, [])} />)
    expect(rendered.container.querySelector("ol[aria-label='Sign in with OAuth']")).not.toBeNull()
    await act(async () =>
      useChatGptStore.getState().setOverview({
        ...CONNECTED,
        lastLogin: { kind: "connected", profileId: "p1", email: "owner@example.test", planUsage: true },
      }),
    )

    expect(rendered.container.querySelector("ol[aria-label='Sign in with OAuth']")).toBeNull()
    expect(rendered.container.textContent).toContain("Signed in as owner@example.test")
    await rendered.cleanup()
  })
})
