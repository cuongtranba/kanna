import { afterEach, expect, test } from "vite-plus/test"
import { z } from "zod"
import {
  chatGptLoginOutcomeSchema,
  chatGptLoginStartResultSchema,
  chatGptLogoutResultSchema,
  chatGptOverviewSchema,
  chatGptSelectResultSchema,
} from "#shared/chatgpt/types.schema.ts"
import type { ClientCommand } from "#shared/protocol.ts"
import { DEFAULT_KEYBINDINGS } from "#shared/types.ts"
import { createTestEventStore } from "#server/storage/test-helpers.ts"
import { freeLoopbackPort, harnessLifecycle, type ChatGptHarness } from "#server/test-helpers/chatgpt-harness.ts"
import { waitFor } from "#server/test-helpers/wait-for.ts"
import { createWsRouter } from "#server/ws-router.ts"

const harnesses = harnessLifecycle()
const routers: ReturnType<typeof createWsRouter>[] = []

afterEach(() => {
  for (const router of routers.splice(0)) router.dispose()
})

const pushedOverview = z.object({
  type: z.literal("snapshot"),
  snapshot: z.object({ type: z.literal("chatgpt"), data: chatGptOverviewSchema }),
})

class FakeWebSocket {
  readonly sent: unknown[] = []
  readonly data = { subscriptions: new Map(), protectedDraftChatIds: new Set<string>() }

  send(message: string) {
    this.sent.push(JSON.parse(message))
  }
}

async function startSettings(h: ChatGptHarness) {
  const store = createTestEventStore(`/chatgpt-settings-${crypto.randomUUID()}`)
  await store.initialize()
  const router = createWsRouter({
    store,
    agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map(), chatgpt: h.advisor } as never,
    terminals: { getSnapshot: () => null, onEvent: () => () => {} } as never,
    keybindings: { getSnapshot: () => ({ bindings: DEFAULT_KEYBINDINGS, warning: null, filePathDisplay: "" }), onChange: () => () => {} } as never,
    refreshDiscovery: async () => [],
    getDiscoveredProjects: () => [],
    machineDisplayName: "Local Machine",
    updateManager: null,
    pushManager: { getPreferences: () => ({ globalEnabled: true, mutedProjectPaths: [], mutedChatIds: [] }) } as never,
    chatgptLoginPort: await freeLoopbackPort(),
  })
  routers.push(router)
  const ack = async (command: ClientCommand) => {
    const envelope = await router.dispatchCommand(command)
    if (envelope.type !== "ack") throw new Error(`${command.type} was not acknowledged: ${JSON.stringify(envelope)}`)
    return envelope.result
  }
  return {
    router,
    start: async (newAccount = false) => chatGptLoginStartResultSchema.parse(await ack({ type: "chatgpt.startLogin", newAccount })),
    complete: async (callbackUrl: string) => chatGptLoginOutcomeSchema.parse(await ack({ type: "chatgpt.completeLogin", callbackUrl })),
    status: async () => chatGptOverviewSchema.parse(await ack({ type: "chatgpt.status" })),
    select: async (profileId: string) => chatGptSelectResultSchema.parse(await ack({ type: "chatgpt.select", profileId })),
    logout: async () => chatGptLogoutResultSchema.parse(await ack({ type: "chatgpt.logout" })),
  }
}

async function browserLandingAfterApproving(authorizeUrl: string): Promise<string> {
  const response = await fetch(authorizeUrl, { redirect: "manual" })
  return response.headers.get("location") ?? ""
}

test("a redirect address pasted into Settings connects the account and no command result carries a token", async () => {
  const h = await harnesses.start()
  const settings = await startSettings(h)

  const started = await settings.start()
  const outcome = await settings.complete(`  ${await browserLandingAfterApproving(started.authorizeUrl)}  `)
  const status = await settings.status()
  const reauthorizing = await settings.start()
  const profile = (await h.authState()).profiles[0]

  expect(outcome).toMatchObject({ kind: "connected", email: "owner@example.test", planUsage: true })
  expect(status).toMatchObject({
    loginPending: false,
    profiles: [{ email: "owner@example.test", state: "plan_usage_enabled" }],
    lastLogin: { kind: "connected" },
  })
  expect(reauthorizing.reauthorizing).toBe(true)
  const everything = JSON.stringify([started, outcome, status, reauthorizing])
  for (const secret of [profile.accessToken, profile.refreshToken, profile.idToken]) {
    expect(secret).not.toBeNull()
    expect(everything).not.toContain(secret ?? "")
  }
  expect(reauthorizing.authorizeUrl).not.toContain("id_token_hint")
})

test("when the browser reaches the server's loopback listener the open Settings page is pushed the connected account", async () => {
  const h = await harnesses.start()
  const settings = await startSettings(h)
  const page = new FakeWebSocket()
  settings.router.handleOpen(page as never)
  await settings.router.handleMessage(page as never, JSON.stringify({ v: 1, type: "subscribe", id: "chatgpt-sub", topic: { type: "chatgpt" } }))

  const started = await settings.start()
  await fetch(started.authorizeUrl)
  await waitFor(() => page.sent.some((message) => pushedOverview.safeParse(message).data?.snapshot.data.profiles.length === 1), 5000, "the pushed chatgpt snapshot")

  const latest = page.sent.flatMap((message) => pushedOverview.safeParse(message).data?.snapshot.data ?? []).at(-1)
  expect(started.callbackListening).toBe(true)
  expect(latest).toMatchObject({ loginPending: false, lastLogin: { kind: "connected" }, profiles: [{ state: "plan_usage_enabled" }] })
})

test("an address from an older sign-in attempt is answered expired and leaves no account", async () => {
  const h = await harnesses.start()
  const settings = await startSettings(h)

  const older = await settings.start()
  const olderLanding = await browserLandingAfterApproving(older.authorizeUrl)
  await settings.start()
  const outcome = await settings.complete(olderLanding)

  expect(outcome).toEqual({ kind: "expired" })
  expect(await settings.status()).toMatchObject({ profiles: [], loginPending: true })
})

test("a pasted address that is not a sign-in redirect is refused without spending the waiting attempt", async () => {
  const h = await harnesses.start()
  const settings = await startSettings(h)

  const started = await settings.start()
  const refused = await settings.complete("not an address")
  const outcome = await settings.complete(await browserLandingAfterApproving(started.authorizeUrl))

  expect(refused.kind).toBe("failed")
  expect(outcome.kind).toBe("connected")
})

test("selecting an unknown account is refused and signing out keeps the account listed as needing sign-in", async () => {
  const h = await harnesses.start()
  const settings = await startSettings(h)
  const started = await settings.start()
  await settings.complete(await browserLandingAfterApproving(started.authorizeUrl))

  const unknown = await settings.select("no-such-profile")
  const loggedOut = await settings.logout()

  expect(unknown).toEqual({ ok: false })
  expect(loggedOut).toEqual({ ok: true, signedOut: true })
  expect(await settings.status()).toMatchObject({ profiles: [{ state: "reauth_required" }] })
})
