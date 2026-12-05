import { z } from "zod"

export const chatGptProfileStateSchema = z.enum(["plan_usage_enabled", "plan_usage_disabled", "reauth_required"])

const connectedSchema = z.object({ kind: z.literal("connected"), profileId: z.string(), email: z.string().nullable(), planUsage: z.boolean() })
const failedSchema = z.object({ kind: z.literal("failed"), message: z.string() })

export const chatGptLoginOutcomeSchema = z.discriminatedUnion("kind", [connectedSchema, failedSchema, z.object({ kind: z.literal("expired") })])

export const chatGptOverviewSchema = z.object({
  selectedProfileId: z.string().nullable(),
  profiles: z.array(
    z.object({
      id: z.string(),
      email: z.string().nullable(),
      state: chatGptProfileStateSchema,
      accessTokenExpiresAt: z.number().nullable(),
    }),
  ),
  loginPending: z.boolean(),
  lastLogin: z.discriminatedUnion("kind", [connectedSchema, failedSchema]).nullable(),
})

export const chatGptLoginStartResultSchema = z.object({
  authorizeUrl: z.string(),
  redirectUri: z.string(),
  callbackListening: z.boolean(),
  reauthorizing: z.boolean(),
})

export const chatGptSelectResultSchema = z.object({ ok: z.boolean() })

export const chatGptLogoutResultSchema = z.union([
  z.object({ ok: z.literal(true), signedOut: z.boolean() }),
  z.object({ ok: z.literal(false), message: z.string() }),
])

export type ChatGptProfileState = z.output<typeof chatGptProfileStateSchema>
export type ChatGptLoginOutcome = z.output<typeof chatGptLoginOutcomeSchema>
export type ChatGptOverview = z.output<typeof chatGptOverviewSchema>
export type ChatGptLoginStartResult = z.output<typeof chatGptLoginStartResultSchema>
export type ChatGptLogoutResult = z.output<typeof chatGptLogoutResultSchema>

export const EMPTY_CHATGPT_OVERVIEW: ChatGptOverview = { selectedProfileId: null, profiles: [], loginPending: false, lastLogin: null }
