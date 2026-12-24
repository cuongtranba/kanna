import { z } from "zod"
import { BEACON_OSES } from "#shared/beacon-protocol.ts"

export const beaconScopeSchema = z.object({
  exec: z.boolean(),
  execAllowlist: z.array(z.string()).readonly(),
  autoRunScripts: z.boolean(),
  trustedScriptHashes: z.array(z.string()).readonly(),
  readRoots: z.array(z.string()).readonly(),
  writeRoots: z.array(z.string()).readonly(),
  perCallTimeoutMs: z.number(),
  outputByteCap: z.number(),
  maxConcurrent: z.number(),
})

export const beaconOsSchema = z.enum(BEACON_OSES)

export const beaconConfigSchema = z.object({
  id: z.string(),
  label: z.string(),
  alias: z.string().optional(),
  publicKey: z.string(),
  os: beaconOsSchema,
  scope: beaconScopeSchema,
  enabled: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export const beaconMintResultSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), code: z.string(), expiresAt: z.number() }),
  z.object({ ok: z.literal(false), error: z.string() }),
])

export const beaconUpdateResultSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), error: z.string() }),
])

export const beaconPatchSchema = z.object({
  label: z.string().optional(),
  alias: z.string().nullable().optional(),
  scope: beaconScopeSchema.optional(),
  enabled: z.boolean().optional(),
})

