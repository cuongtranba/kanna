import type { z } from "zod"
import type {
  beaconConfigSchema,
  beaconMintResultSchema,
  beaconPatchSchema,
  beaconUpdateResultSchema,
} from "#shared/beacon-config.schema.ts"
import type { BeaconOs } from "#shared/beacon-protocol.ts"

export type BeaconConfig = z.output<typeof beaconConfigSchema>

export interface BeaconInput {
  label: string
  publicKey: string
  os: BeaconOs
}

export type BeaconPatch = z.output<typeof beaconPatchSchema>

export type BeaconMintResult = z.output<typeof beaconMintResultSchema>

export type BeaconUpdateResult = z.output<typeof beaconUpdateResultSchema>
