import { expect, test } from "vite-plus/test"
import { answerEvents } from "#server/test-helpers/fake-openai.ts"
import { harnessLifecycle } from "#server/test-helpers/chatgpt-harness.ts"

const harnesses = harnessLifecycle()
const THREE_HOURS_MS = 3 * 60 * 60_000

test("a new sign-in through the loopback redirect connects, stores 0600 credentials and keeps one host ID across instances", async () => {
  const h = await harnesses.start()

  const report = await h.signIn()
  const status = await h.advisor.status()
  const reopened = await h.newAdvisor().status()

  expect(report.code).toBe(0)
  expect(status.profiles).toMatchObject([{ email: "owner@example.test", state: "plan_usage_enabled" }])
  expect(status.hostId).toMatch(/^urn:uuid:[0-9a-f-]{36}$/)
  expect(reopened.hostId).toBe(status.hostId)
  expect(await h.authFileMode()).toBe(0o600)
  expect(h.advisor.toolsVisible()).toBe(true)
})

test("a callback address pasted into the terminal completes the sign-in when the browser redirect never reaches the loopback catcher", async () => {
  const h = await harnesses.start()

  const report = await h.signInByPaste((callbackUrl) => [`  ${callbackUrl}  `])

  expect(report.code).toBe(0)
  expect(report.log.some((line) => line.includes("/auth/callback?... address"))).toBe(true)
  expect((await h.advisor.status()).profiles).toMatchObject([{ email: "owner@example.test", state: "plan_usage_enabled" }])
})

test("a pasted address that is blank, not a redirect or from an older sign-in is warned about and the next valid paste still connects", async () => {
  const h = await harnesses.start()
  let code = ""

  const report = await h.signInByPaste((callbackUrl) => {
    const landed = new URL(callbackUrl)
    code = landed.searchParams.get("code") ?? ""
    landed.searchParams.set("state", "an-older-attempt")
    return ["", "not an address", landed.toString(), callbackUrl]
  })

  expect(report.code).toBe(0)
  expect(report.warn).toHaveLength(2)
  expect(report.warn.join("\n")).not.toContain(code)
  expect(h.fake.requestsTo("/token")).toHaveLength(1)
  expect((await h.advisor.status()).profiles).toMatchObject([{ state: "plan_usage_enabled" }])
})

test("the authorize and token requests carry the documented PKCE and agent-host parameters", async () => {
  const h = await harnesses.start()

  await h.signIn()
  const hostId = (await h.advisor.status()).hostId
  const authorize = h.fake.requestsTo("/authorize")[0]?.query ?? {}
  const exchange = new URLSearchParams(h.fake.requestsTo("/token")[0]?.body ?? "")

  expect(authorize).toMatchObject({
    client_id: "dynamic_agent_client",
    agent_name_hint: "Kanna",
    ext_agent_host_id: hostId,
    response_type: "code",
    code_challenge_method: "S256",
    resource: h.fake.endpoints.resource,
  })
  expect(authorize.redirect_uri).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/)
  expect(authorize.scope?.split(" ")).toContain("chatgpt.tokens.use.direct")
  expect(authorize.id_token_hint).toBeUndefined()
  expect(Object.fromEntries(exchange)).toMatchObject({
    grant_type: "authorization_code",
    client_id: "oaiapp_fake",
    redirect_uri: authorize.redirect_uri,
    resource: h.fake.endpoints.resource,
  })
  expect(exchange.get("code_verifier")?.length).toBeGreaterThan(42)
})

test("denying consent stops the sign-in without any token exchange", async () => {
  const h = await harnesses.start({ denyAuthorize: true })

  const report = await h.signIn()

  expect(report.code).toBe(1)
  expect(h.fake.requestsTo("/token")).toEqual([])
  expect((await h.advisor.status()).profiles).toEqual([])
  expect(h.advisor.toolsVisible()).toBe(false)
})

test("a sign-in without the plan-usage scope hides the tools, answers plan_usage_disabled and asks for consent again", async () => {
  const h = await harnesses.start({ scope: "openid profile email offline_access resource.invoke" })

  await h.signIn()
  const asked = await h.ask()

  expect((await h.advisor.status()).profiles).toMatchObject([{ state: "plan_usage_disabled" }])
  expect(h.advisor.toolsVisible()).toBe(false)
  expect(asked).toMatchObject({ isError: true, body: { status: "plan_usage_disabled" } })
  expect(h.fake.requestsTo("/v1/responses")).toEqual([])

  h.fake.behavior.scope = "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct"
  await h.signIn()
  expect(h.fake.requestsTo("/authorize")[1]?.query.prompt).toBe("consent")
  expect(h.advisor.toolsVisible()).toBe(true)
})

test("an ID token for another nonce or audience is rejected and nothing is stored", async () => {
  const h = await harnesses.start({ idTokenNonce: "someone-elses-nonce" })
  const wrongNonce = await h.signIn()
  h.fake.behavior.idTokenNonce = null
  h.fake.behavior.idTokenAudience = "oaiapp_other_app"
  const wrongAudience = await h.signIn()

  expect([wrongNonce.code, wrongAudience.code]).toEqual([1, 1])
  expect((await h.advisor.status()).profiles).toEqual([])
})

test("re-authorizing with another client_id or another account is rejected and every stored profile is untouched", async () => {
  const h = await harnesses.start({ clientId: "oaiapp_a", sub: "user-a" })
  await h.signIn()
  Object.assign(h.fake.behavior, { clientId: "oaiapp_b", sub: "user-b" })
  await h.signIn(["--new"])
  const before = await h.authState()

  h.fake.behavior.callbackClientId = "oaiapp_intruder"
  const otherClient = await h.signIn()
  h.fake.behavior.callbackClientId = null
  h.fake.behavior.sub = "user-c"
  const otherAccount = await h.signIn()

  expect(before.profiles.map((profile) => profile.clientId)).toEqual(["oaiapp_a", "oaiapp_b"])
  expect([otherClient.code, otherAccount.code]).toEqual([1, 1])
  expect(await h.authState()).toEqual(before)
})

test("two concurrent asks on an expired access token refresh exactly once and persist the rotated refresh token", async () => {
  const h = await harnesses.start({ responses: { kind: "events", events: answerEvents("ok") } })
  await h.signIn()
  const original = (await h.authState()).profiles[0]?.refreshToken
  h.clock.now += THREE_HOURS_MS
  const hold = h.fake.holdRefresh()

  const first = h.ask()
  const second = h.ask()
  await hold.started
  hold.release()
  const answers = await Promise.all([first, second])
  const refreshes = () => h.fake.requestsTo("/token").filter((request) => request.body.includes("grant_type=refresh_token"))
  const rotated = (await h.authState()).profiles[0]?.refreshToken
  h.clock.now += THREE_HOURS_MS
  const afterRestart = await h.newAdvisor().ask({ prompt: "again", model: "gpt-test-1" })

  expect(answers.map((answer) => answer.body.status)).toEqual(["completed", "completed"])
  expect(refreshes()).toHaveLength(2)
  expect(rotated).not.toBe(original)
  expect(refreshes()[1]?.body).toContain(encodeURIComponent(rotated ?? ""))
  expect(afterRestart.status).toBe("completed")
})

test("a terminal refresh error asks for sign-in again, clears the tokens and keeps the registration", async () => {
  const h = await harnesses.start()
  await h.signIn()
  const registered = (await h.authState()).profiles[0]
  h.clock.now += THREE_HOURS_MS
  h.fake.behavior.refreshFailure = { status: 400, code: "refresh_token_reused" }

  const first = await h.ask()
  const second = await h.ask()
  const after = (await h.authState()).profiles[0]

  expect(first.body.status).toBe("reauth_required")
  expect(second.body.status).toBe("not_connected")
  expect(after).toEqual({ ...registered, accessToken: null, refreshToken: null, expiresAt: null })
  expect((await h.advisor.status()).profiles).toMatchObject([{ state: "reauth_required" }])
})

test("a refresh outage keeps the credentials so the next ask can try again", async () => {
  const h = await harnesses.start({ responses: { kind: "events", events: answerEvents("ok") } })
  await h.signIn()
  const signedIn = await h.authState()
  h.clock.now += THREE_HOURS_MS
  h.fake.behavior.refreshFailure = { status: 503, code: "temporarily_unavailable" }

  const outage = await h.ask()
  const keptDuringOutage = await h.authState()
  h.fake.behavior.refreshFailure = null
  const recovered = await h.ask()

  expect(outage).toMatchObject({ isError: true, body: { status: "error" } })
  expect(keptDuringOutage).toEqual(signedIn)
  expect(recovered.body.status).toBe("completed")
})

test("logging out revokes the refresh token and the next ask is not_connected", async () => {
  const h = await harnesses.start()
  await h.signIn()
  const refreshToken = (await h.authState()).profiles[0]?.refreshToken ?? ""

  const outcome = await h.advisor.logout()
  const asked = await h.ask()

  expect(outcome).toEqual({ ok: true, signedOut: true })
  expect(Object.fromEntries(new URLSearchParams(h.fake.requestsTo("/revoke")[0]?.body ?? ""))).toEqual({
    token: refreshToken,
    token_type_hint: "refresh_token",
    client_id: "oaiapp_fake",
  })
  expect(asked.body.status).toBe("not_connected")
  expect((await h.advisor.status()).profiles).toHaveLength(1)
})

test("a revoke that keeps failing is retried three times and the tokens are kept", async () => {
  const h = await harnesses.start({ revokeStatuses: [503, 503, 503] })
  await h.signIn()
  const signedIn = await h.authState()

  const outcome = await h.advisor.logout()

  expect(outcome.ok).toBe(false)
  expect(h.fake.requestsTo("/revoke")).toHaveLength(3)
  expect(await h.authState()).toEqual(signedIn)
})
