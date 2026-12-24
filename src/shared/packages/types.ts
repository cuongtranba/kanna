import type { z } from "zod"
import type {
  packageApplyResultsSchema,
  packageInventorySnapshotSchema,
  packageUpdateSnapshotSchema,
} from "#shared/commands/results/packages.ts"
import { oneOf } from "#shared/vocab.ts"

export const PACKAGE_KINDS = ["skill", "claude-plugin", "codex-plugin"] as const
export type PackageKind = (typeof PACKAGE_KINDS)[number]
export const isPackageKind = oneOf(PACKAGE_KINDS)
export type PackageId = string

export type InstalledPackage = PackageInventorySnapshot["packages"][number]

export type PackageInventorySnapshot = z.output<typeof packageInventorySnapshotSchema>

export interface PackageUpdateChecker {
  kind: PackageKind
  check(pkgs: readonly InstalledPackage[], signal: AbortSignal): Promise<PackageUpdateStatus[]>
}

export type UpdateAvailability = PackageUpdateStatus["availability"]

export type PackageUpdateStatus = PackageUpdateEntry["update"]

export type PackageUpdateEntry = PackageUpdateSnapshot["packages"][number]

export type PackageAutoApplyHistoryEntry = PackageUpdateSnapshot["autoApplyHistory"][number]

export type PackageUpdateSnapshot = z.output<typeof packageUpdateSnapshotSchema>

export type PackageApplyResult = z.output<typeof packageApplyResultsSchema>[number]

export interface PackageUpdateApplier {
  kind: PackageKind
  apply(pkg: PackageUpdateEntry, signal: AbortSignal): Promise<PackageApplyResult>
}
