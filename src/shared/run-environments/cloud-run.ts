import type { RunOrigin } from "#shared/run-environments/run-origin.ts"

export type CloudRunState = "launching" | "working" | "ended"

export interface CloudRun {
  readonly runId: string
  readonly state: CloudRunState
  readonly sessionId: string | null
  readonly sessionUrl: string | null
  readonly branch: string
  readonly attachmentsBranch?: string
  readonly baseSha: string
  readonly seenSha: string
  readonly startedAt: number
  readonly lastPushAt: number
  readonly model: string
  readonly runOrigin: RunOrigin
  readonly awaitsAnswer?: boolean
  readonly startedIn?: "claude"
}

export type CloudRunView = Pick<CloudRun, "state" | "sessionUrl" | "branch" | "startedAt" | "lastPushAt">

export function cloudRunView({ state, sessionUrl, branch, startedAt, lastPushAt }: CloudRun): CloudRunView {
  return { state, sessionUrl, branch, startedAt, lastPushAt }
}
