import type { ChatDiffSnapshot } from "#shared/types.ts"
import type { StoragePort } from "#client/ports/storagePort.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import type { SocketStatus } from "#client/app/socket.ts"
import type { UpdateSnapshot } from "#shared/types.ts"
import { sameDiffs } from "#shared/equality.ts"
import { runDetached } from "#client/lib/runDetached.ts"


export { sameDiffs }

export function shouldPreserveExistingProjectDiffs(
  current: ChatDiffSnapshot | null | undefined,
  next: ChatDiffSnapshot | null | undefined,
): boolean {
  return Boolean(
    current
    && current.status !== "unknown"
    && next
    && next.status === "unknown"
    && next.files.length === 0,
  )
}


export type UpdateRestartPhase =
  | "idle"
  | "awaiting_disconnect"
  | "awaiting_server_ready"

export interface UpdateRestartSnapshot {
  phase: UpdateRestartPhase
  activity: { active: boolean; label: string }
}

export type UpdateRestartIntent =
  | { kind: "reload_requested"; reloadRequestedAt: number; lastHandled: string | null }
  | { kind: "update_initiated" }
  | { kind: "update_status_changed"; updateStatus: UpdateSnapshot["status"] | null | undefined }
  | { kind: "connection_status_changed"; connectionStatus: SocketStatus }
  | { kind: "server_ready" }
  | { kind: "aborted" }

const STORAGE_PHASE_KEY = "kanna:ui-update-restart"
const STORAGE_LAST_RELOAD_KEY = "kanna:last-update-reload-request"

export function readPersistedUpdateRestartPhase(storage: StoragePort): UpdateRestartPhase {
  const persisted = storage.getItem(STORAGE_PHASE_KEY)
  return persisted === "awaiting_disconnect" || persisted === "awaiting_server_ready"
    ? persisted
    : "idle"
}

export function deriveUpdateRestartActivity(phase: UpdateRestartPhase, updateStatus: UpdateSnapshot["status"] | null | undefined): UpdateRestartSnapshot["activity"] {
  if (updateStatus === "updating" || updateStatus === "restart_pending") {
    return { active: true, label: "Installing update" }
  }
  if (phase === "awaiting_disconnect" || phase === "awaiting_server_ready") {
    return { active: true, label: "Re-deploying Kanna" }
  }
  return { active: false, label: "" }
}

export function transitionUpdateRestart(
  phase: UpdateRestartPhase,
  intent: UpdateRestartIntent,
): UpdateRestartPhase {
  switch (intent.kind) {
    case "reload_requested": {
      if (String(intent.reloadRequestedAt) === intent.lastHandled) return phase
      return "awaiting_disconnect"
    }
    case "update_initiated": {
      return "awaiting_disconnect"
    }
    case "connection_status_changed": {
      if (intent.connectionStatus === "disconnected" && phase === "awaiting_disconnect") {
        return "awaiting_server_ready"
      }
      return phase
    }
    case "server_ready": {
      return "idle"
    }
    case "aborted": {
      return "idle"
    }
    case "update_status_changed":
      return phase
  }
}

export interface UpdateRestartRuntimeDeps {
  storage: StoragePort
  dom: DomPort
  timer: TimerPort
  onSnapshot: (snapshot: UpdateRestartSnapshot) => void
}

export class UpdateRestartRuntime {
  private phase: UpdateRestartPhase
  private updateStatus: UpdateSnapshot["status"] | null | undefined = null
  private pollCancelled = false
  private pollTimeoutId: number | null = null
  private isServerReady: () => Promise<boolean>

  constructor(
    private readonly deps: UpdateRestartRuntimeDeps,
    opts: { isServerReady: () => Promise<boolean> },
  ) {
    this.isServerReady = opts.isServerReady
    this.phase = readPersistedUpdateRestartPhase(deps.storage)
    if (this.phase === "awaiting_server_ready") {
      this.startPolling()
    }
  }

  getSnapshot(): UpdateRestartSnapshot {
    return { phase: this.phase, activity: deriveUpdateRestartActivity(this.phase, this.updateStatus) }
  }

  private emit(): void {
    this.deps.onSnapshot(this.getSnapshot())
  }

  private setPhase(next: UpdateRestartPhase): void {
    if (next === this.phase) return
    this.phase = next
    if (next === "idle") {
      this.deps.storage.removeItem(STORAGE_PHASE_KEY)
    } else {
      this.deps.storage.setItem(STORAGE_PHASE_KEY, next)
    }
    this.emit()
  }

  dispatch(intent: UpdateRestartIntent): void {
    if (intent.kind === "update_status_changed") {
      const prev = this.updateStatus
      this.updateStatus = intent.updateStatus
      if (prev !== this.updateStatus) this.emit()
      return
    }

    const next = transitionUpdateRestart(this.phase, intent)

    if (intent.kind === "reload_requested" && next === "awaiting_disconnect") {
      this.deps.storage.setItem(STORAGE_LAST_RELOAD_KEY, String(intent.reloadRequestedAt))
    }

    this.setPhase(next)

    if (next === "awaiting_server_ready") {
      this.startPolling()
    }
  }

  private startPolling(): void {
    this.pollCancelled = false
    runDetached("appRuntime.poll", this.poll())
  }

  private async poll(): Promise<void> {
    try {
      if (await this.isServerReady()) {
        if (this.pollCancelled) return
        this.setPhase("idle")
        this.deps.dom.reload()
        return
      }
    } catch {
    }
    if (this.pollCancelled) return
    this.pollTimeoutId = this.deps.timer.setTimeout(() => {
      runDetached("appRuntime.poll", this.poll())
    }, 500)
  }

  close(): void {
    this.pollCancelled = true
    if (this.pollTimeoutId !== null) {
      this.deps.timer.clearTimeout(this.pollTimeoutId)
      this.pollTimeoutId = null
    }
  }

  static getLastHandledReloadRequest(storage: StoragePort): string | null {
    return storage.getItem(STORAGE_LAST_RELOAD_KEY)
  }
}
