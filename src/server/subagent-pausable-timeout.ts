import type { TranscriptEntry } from "#shared/types.ts"
import { VERIFY_TOOL_TIMEOUT_MS } from "#shared/settings/bounds.ts"

export class PausableTimeout {
  remainingMs: number
  private deadline: number | null = null
  private handle: ReturnType<typeof setTimeout> | null = null
  private onFire: () => void

  constructor(public limitMs: number, onFire: () => void) {
    this.remainingMs = limitMs
    this.onFire = onFire
  }

  start(now: number = Date.now()): void {
    this.deadline = now + this.remainingMs
    this.handle = setTimeout(this.onFire, this.remainingMs)
  }

  pause(now: number = Date.now()): void {
    if (this.handle == null || this.deadline == null) return
    clearTimeout(this.handle)
    this.handle = null
    this.remainingMs = Math.max(0, this.deadline - now)
    this.deadline = null
  }

  resume(now: number = Date.now()): void {
    if (this.handle != null) return
    this.start(now)
  }

  reset(now: number = Date.now()): void {
    if (this.handle == null) return
    this.remainingMs = this.limitMs
    clearTimeout(this.handle)
    this.deadline = now + this.remainingMs
    this.handle = setTimeout(this.onFire, this.remainingMs)
  }

  clear(): void {
    if (this.handle != null) clearTimeout(this.handle)
    this.handle = null
    this.deadline = null
  }
}

export class StallTimeout extends PausableTimeout {
  private readonly openToolIds = new Set<string>()

  constructor(private readonly stallMs: number, onStall: () => void) {
    super(stallMs, onStall)
  }

  activity(entry?: TranscriptEntry): void {
    if (entry?.kind === "tool_call") this.openToolIds.add(entry.tool.toolId)
    if (entry?.kind === "tool_result") this.openToolIds.delete(entry.toolId)
    this.limitMs = this.stallMs + (this.openToolIds.size > 0 ? VERIFY_TOOL_TIMEOUT_MS : 0)
    this.reset()
  }
}
