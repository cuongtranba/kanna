import type { RunVariables } from "#shared/run-environments/settings.ts"
import path from "node:path"
import type { AgentProvider } from "#shared/core-types.ts"
import type { HarnessProfile } from "#shared/harness-profile.ts"
import { HARNESS_TRAITS, PROVIDER_RUN_TRAITS } from "#shared/run-environments/provider-traits.ts"
import { cardWorktreeDir } from "#server/board-start-work.ts"

export interface HarnessBoundary {
  readonly kind: "workspace" | "paths"
  readonly writeRoots: readonly string[]
  readonly readRoots: readonly string[] | null
  readonly allowedDomains: readonly string[] | null
}

export interface WorkspacePaths {
  projectRoot: string
  cwd: string
  additionalDirectories: readonly string[]
}

export function workspaceBoundary(profile: HarnessProfile, paths: WorkspacePaths): HarnessBoundary | null {
  if (profile.boundary === "full") return null
  return {
    kind: "workspace",
    writeRoots: [
      ...new Set([
        paths.projectRoot,
        path.resolve(paths.projectRoot, cardWorktreeDir(paths.projectRoot)),
        paths.cwd,
        ...paths.additionalDirectories,
      ]),
    ],
    readRoots: null,
    allowedDomains: profile.network === "allowlist" ? profile.allowedDomains : null,
  }
}

export function confinedBoundary(profile: HarnessProfile, allowedPaths: readonly string[]): HarnessBoundary {
  return {
    kind: "paths",
    writeRoots: allowedPaths,
    readRoots: allowedPaths,
    allowedDomains: profile.boundary === "workspace" && profile.network === "allowlist" ? profile.allowedDomains : null,
  }
}

export function boundaryRefusal(boundary: HarnessBoundary | null | undefined, provider: AgentProvider): string | null {
  const traits = HARNESS_TRAITS[PROVIDER_RUN_TRAITS[provider].harness]
  if (!boundary || traits.confinable) return null
  const what = boundary.kind === "workspace" ? "this project's workspace boundary" : "a subagent's allowed paths"
  return `${traits.label} cannot be confined by ${what} and would approve every request on its own, so Kanna did not start it. Use Claude or Codex here, or switch the project's Harness boundary to Full access.`
}

export function harnessSpawnKey(
  harness: HarnessProfile,
  boundary: HarnessBoundary | undefined,
  variables: RunVariables = {},
): string {
  return JSON.stringify([harness.identity, harness.sections, boundary ?? null, variables])
}
