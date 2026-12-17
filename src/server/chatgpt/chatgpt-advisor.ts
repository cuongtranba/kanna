import { randomUUID } from "node:crypto"
import { CHATGPT_USAGE_SETTINGS_HINT, CHATGPT_USAGE_SETTINGS_URL } from "#shared/chatgpt/usage-settings.ts"
import type { ChatGptLoginOutcome, ChatGptLogoutResult, ChatGptOverview, ChatGptProfileState } from "#shared/chatgpt/types.schema.ts"
import { createKeyedLanes } from "#server/serial-lane.ts"
import {
  createChatGptCredentialStore,
  hasTokens,
  planUsageEnabled,
  selectedProfile,
  upsertProfile,
  withoutTokens,
  type ChatGptAuthState,
  type ChatGptCredentialStore,
  type ChatGptProfile,
} from "#server/chatgpt/chatgpt-credentials.ts"
import {
  CHATGPT_DEFAULT_PORT,
  CHATGPT_ENDPOINTS,
  CHATGPT_SIGN_IN_STEPS,
  type ChatGptEndpoints,
} from "#server/chatgpt/chatgpt-endpoints.ts"
import { finishLogin, isAccessTokenFresh, refreshProfile, revokeRefreshToken, startLogin, type LoginAttempt } from "#server/chatgpt/chatgpt-oauth.ts"
import { askChatGpt, listChatGptModels, type ChatGptApiCall } from "#server/chatgpt/chatgpt-responses.ts"
import { failure, isFailure, type ChatGptAskResult, type ChatGptFailure, type ChatGptModelsResult } from "#server/chatgpt/chatgpt-result.ts"

const ASK_TIMEOUT_MS = 300_000
const MODELS_TIMEOUT_MS = 30_000
const STORE_LANE = "auth-store"

export interface ChatGptLoginStart {
  authorizeUrl: string
  redirectUri: string
  port: number
  reauthorizing: boolean
}

export interface ChatGptStatus extends ChatGptOverview {
  hostId: string
  usageSettings: string
}

export interface ChatGptAskInput {
  prompt: string
  model?: string
}

export interface ChatGptAdvisor {
  toolsVisible(): boolean
  overview(): ChatGptOverview
  subscribe(listener: () => void): () => void
  status(): Promise<ChatGptStatus>
  beginLogin(options: { newAccount: boolean; port?: number }): Promise<ChatGptLoginStart>
  completeLogin(callbackUrl: string): Promise<ChatGptLoginOutcome>
  select(profileId: string): Promise<boolean>
  logout(): Promise<ChatGptLogoutResult>
  listModels(signal?: AbortSignal): Promise<ChatGptModelsResult>
  ask(input: ChatGptAskInput, signal?: AbortSignal): Promise<ChatGptAskResult>
}

export interface ChatGptAdvisorOptions {
  store: ChatGptCredentialStore
  fetchFn?: typeof fetch
  endpoints?: ChatGptEndpoints
  now?: () => number
  newHostId?: () => string
  wait?: (ms: number) => Promise<void>
  askTimeoutMs?: number
}

function stateOf(profile: ChatGptProfile): ChatGptProfileState {
  if (!hasTokens(profile)) return "reauth_required"
  return planUsageEnabled(profile) ? "plan_usage_enabled" : "plan_usage_disabled"
}

export function openChatGptAdvisor(dataDir: string): ChatGptAdvisor {
  return createChatGptAdvisor({ store: createChatGptCredentialStore(dataDir) })
}

export function createChatGptAdvisor(deps: ChatGptAdvisorOptions): ChatGptAdvisor {
  const { store } = deps
  const endpoints = deps.endpoints ?? CHATGPT_ENDPOINTS
  const now = deps.now ?? Date.now
  const env = { endpoints, fetchFn: deps.fetchFn ?? fetch, now }
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const lanes = createKeyedLanes()
  let pending: LoginAttempt | null = null
  let lastLogin: ChatGptOverview["lastLogin"] = null
  const listeners = new Set<() => void>()

  function notify(): void {
    for (const listener of listeners) listener()
  }

  function overview(): ChatGptOverview {
    const state = store.auth.loadSync()
    return {
      selectedProfileId: state.selectedProfileId,
      profiles: state.profiles.map((profile) => ({
        id: profile.id,
        email: profile.email ?? null,
        state: stateOf(profile),
        accessTokenExpiresAt: profile.expiresAt,
      })),
      loginPending: pending !== null,
      lastLogin,
    }
  }

  async function hostId(): Promise<string> {
    const existing = await store.host.load()
    if (existing !== null) return existing.hostId
    await store.host.createOnce({ hostId: `urn:uuid:${(deps.newHostId ?? randomUUID)()}` })
    return (await store.host.load())?.hostId ?? ""
  }

  function update(change: (state: ChatGptAuthState) => ChatGptAuthState): Promise<ChatGptAuthState> {
    return lanes.run(STORE_LANE, async () => {
      const next = change(await store.auth.load())
      await store.auth.save(next)
      notify()
      return next
    })
  }

  function replaceProfile(profile: ChatGptProfile): Promise<ChatGptAuthState> {
    return update((state) => upsertProfile(state, profile, false))
  }

  async function accessToken(): Promise<{ token: string } | ChatGptFailure> {
    const selectedId = selectedProfile(await store.auth.load())?.id
    if (selectedId === undefined) return failure("not_connected", `ChatGPT is not connected. To connect it, ${CHATGPT_SIGN_IN_STEPS}.`)
    return lanes.run(selectedId, async () => {
      const profile = (await store.auth.load()).profiles.find((candidate) => candidate.id === selectedId)
      if (profile === undefined || !hasTokens(profile) || profile.accessToken === null) {
        return failure("not_connected", `ChatGPT is not connected. To connect it, ${CHATGPT_SIGN_IN_STEPS}.`)
      }
      if (!planUsageEnabled(profile)) {
        return failure("plan_usage_disabled", `ChatGPT plan usage was not granted for this sign-in. To fix it, ${CHATGPT_SIGN_IN_STEPS}, sign in again and approve plan usage.`)
      }
      if (isAccessTokenFresh(profile, now())) return { token: profile.accessToken }
      const refreshed = await refreshProfile(profile, env)
      if (refreshed.kind === "refreshed") {
        await replaceProfile(refreshed.profile)
        return { token: refreshed.profile.accessToken ?? "" }
      }
      if (refreshed.kind === "reauth_required") {
        await replaceProfile(withoutTokens(profile))
        return failure("reauth_required", `The ChatGPT sign-in expired. To sign in again, ${CHATGPT_SIGN_IN_STEPS}.`)
      }
      return failure("error", refreshed.message)
    })
  }

  async function apiCall(timeoutMs: number, signal: AbortSignal | undefined): Promise<ChatGptApiCall | ChatGptFailure> {
    const credential = await accessToken()
    if (!("token" in credential)) return credential
    return { fetchFn: env.fetchFn, apiBase: endpoints.apiBase, accessToken: credential.token, timeoutMs, signal }
  }

  async function listModels(signal?: AbortSignal): Promise<ChatGptModelsResult> {
    const call = await apiCall(MODELS_TIMEOUT_MS, signal)
    return "status" in call ? call : listChatGptModels(call)
  }

  async function resolveModel(requested: string | undefined, signal: AbortSignal | undefined): Promise<string | ChatGptFailure> {
    if (requested !== undefined) return requested
    const listed = await listModels(signal)
    if (isFailure(listed)) return listed
    return listed.models[0]?.slug ?? failure("error", "ChatGPT lists no models for this account.")
  }

  return {
    toolsVisible() {
      const profile = selectedProfile(store.auth.loadSync())
      return profile !== null && planUsageEnabled(profile)
    },
    overview,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    async status() {
      return {
        hostId: await hostId(),
        ...overview(),
        usageSettings: `${CHATGPT_USAGE_SETTINGS_HINT}: ${CHATGPT_USAGE_SETTINGS_URL}`,
      }
    },
    async beginLogin(options) {
      const retained = options.newAccount ? null : selectedProfile(await store.auth.load())
      const port = options.port ?? CHATGPT_DEFAULT_PORT
      const started = startLogin({
        endpoints,
        hostId: await hostId(),
        port,
        retained,
        forceConsent: retained !== null && !planUsageEnabled(retained),
      })
      pending = started.attempt
      lastLogin = null
      notify()
      return { authorizeUrl: started.url, redirectUri: started.attempt.redirectUri, port, reauthorizing: retained !== null }
    },
    async completeLogin(callbackUrl) {
      const attempt = pending
      if (attempt === null) return { kind: "expired" }
      const result = await finishLogin(attempt, callbackUrl, env)
      if (result.kind === "unknown_state") return { kind: "expired" }
      pending = null
      if (result.kind === "rejected") {
        lastLogin = { kind: "failed", message: result.message }
        notify()
        return lastLogin
      }
      const connected = {
        kind: "connected" as const,
        profileId: result.profile.id,
        email: result.profile.email ?? null,
        planUsage: planUsageEnabled(result.profile),
      }
      await update((state) => upsertProfile(state, result.profile, true))
      lastLogin = connected
      notify()
      return connected
    },
    async select(profileId) {
      const state = await update((current) =>
        current.profiles.some((profile) => profile.id === profileId) ? { ...current, selectedProfileId: profileId } : current,
      )
      return state.selectedProfileId === profileId
    },
    async logout() {
      const profile = selectedProfile(await store.auth.load())
      if (profile === null) return { ok: true, signedOut: false }
      return lanes.run(profile.id, async () => {
        const latest = (await store.auth.load()).profiles.find((candidate) => candidate.id === profile.id) ?? profile
        const revoked = await revokeRefreshToken(latest, env, wait)
        if (!revoked.ok) return revoked
        await replaceProfile(withoutTokens(latest))
        return { ok: true, signedOut: true }
      })
    },
    listModels,
    async ask(input, signal) {
      const call = await apiCall(deps.askTimeoutMs ?? ASK_TIMEOUT_MS, signal)
      if ("status" in call) return call
      const model = await resolveModel(input.model, signal)
      if (typeof model !== "string") return model
      return askChatGpt(call, model, input.prompt)
    },
  }
}
