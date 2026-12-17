import { createHash } from "node:crypto"
import { z } from "zod"
import { safeJsonParse } from "#shared/json.ts"
import { createSecretDocumentStore, type SecretDocumentStore } from "#server/secret-json-store.adapter.ts"
import { PLAN_USAGE_SCOPE } from "#server/chatgpt/chatgpt-endpoints.ts"

const profileSchema = z.object({
  id: z.string(),
  clientId: z.string(),
  sub: z.string(),
  email: z.string().optional(),
  idToken: z.string(),
  accessToken: z.string().nullable(),
  refreshToken: z.string().nullable(),
  expiresAt: z.number().nullable(),
  scope: z.array(z.string()),
})

const authStateSchema = z.object({
  selectedProfileId: z.string().nullable(),
  profiles: z.array(profileSchema),
})

const hostFileSchema = z.object({ hostId: z.string() })

export type ChatGptProfile = z.output<typeof profileSchema>
export type ChatGptAuthState = z.output<typeof authStateSchema>
export type ChatGptHostFile = z.output<typeof hostFileSchema>

export interface ChatGptCredentialStore {
  auth: SecretDocumentStore<ChatGptAuthState>
  host: SecretDocumentStore<ChatGptHostFile | null>
}

export function emptyAuthState(): ChatGptAuthState {
  return { selectedProfileId: null, profiles: [] }
}

export function createChatGptCredentialStore(dataDir: string): ChatGptCredentialStore {
  return {
    auth: createSecretDocumentStore(dataDir, "chatgpt-auth.json", (text) => authStateSchema.parse(safeJsonParse(text)), emptyAuthState),
    host: createSecretDocumentStore(dataDir, "chatgpt-host.json", (text) => hostFileSchema.parse(safeJsonParse(text)), () => null),
  }
}

export function profileIdOf(clientId: string, sub: string): string {
  return createHash("sha256").update(`${clientId}\n${sub}`).digest("hex").slice(0, 16)
}

export function hasTokens(profile: ChatGptProfile): boolean {
  return profile.accessToken !== null && profile.refreshToken !== null
}

export function planUsageEnabled(profile: ChatGptProfile): boolean {
  return hasTokens(profile) && profile.scope.includes(PLAN_USAGE_SCOPE)
}

export function selectedProfile(state: ChatGptAuthState): ChatGptProfile | null {
  return state.profiles.find((profile) => profile.id === state.selectedProfileId) ?? null
}

export function withoutTokens(profile: ChatGptProfile): ChatGptProfile {
  return { ...profile, accessToken: null, refreshToken: null, expiresAt: null }
}

export function upsertProfile(state: ChatGptAuthState, profile: ChatGptProfile, select: boolean): ChatGptAuthState {
  const profiles = state.profiles.some((existing) => existing.id === profile.id)
    ? state.profiles.map((existing) => (existing.id === profile.id ? profile : existing))
    : [...state.profiles, profile]
  return { selectedProfileId: select ? profile.id : state.selectedProfileId, profiles }
}
