import { log } from "#shared/log.ts"
import { errorMessage } from "#shared/errors.ts"
import type { AgentProvider } from "#shared/core-types.ts"
import type { RunOrigin } from "#shared/run-environments/run-origin.ts"
import type { SlotClass } from "#shared/run-environments/runs-snapshot.ts"
import type { BlockedReason, RunWaitReason } from "#shared/run-environments/wait-reason.ts"
import {
  planRuns,
  type EnvironmentCapacity,
  type PlannedRun,
  type QuotaLookup,
  type RunningRun,
  type WaitingRun,
} from "#server/run-scheduler/plan-runs.ts"

export interface LiveRun extends PlannedRun {
  readonly origin: RunOrigin
}

export interface TurnWish {
  readonly messageId?: string
  readonly first?: boolean
  readonly steered?: boolean
  readonly replay?: boolean
}

export interface NextTurn {
  readonly run: LiveRun | null
  readonly start: () => Promise<void>
}

export interface RunSchedulerPorts {
  environments(): readonly EnvironmentCapacity[]
  readonly quotaOf: QuotaLookup
  liveTurns(): readonly LiveRun[]
  nextTurn(chatId: string, wish: TurnWish): NextTurn | null
  onRunsChanged(chatId: string): void
  onStartFailed(chatId: string, error: Error): void
  now(): number
  after(delayMs: number, run: () => void): () => void
}

export interface RunInLine {
  readonly runId: string
  readonly chatId: string
  readonly environmentId: string
  readonly provider: AgentProvider
  readonly origin: RunOrigin
  readonly resuming: boolean
  readonly since: number
  readonly reason: RunWaitReason
  readonly startsAt: number | null
}

export interface OccupiedSlot extends RunningRun {
  readonly origin: RunOrigin
  readonly startedAt: number | null
}

export interface BlockedRun extends LiveRun {
  readonly reason: BlockedReason
}

interface LineEntry {
  readonly wish: TurnWish
  readonly since: number
}

interface SlotSeeker {
  readonly run: WaitingRun
  readonly settle: (admitted: boolean) => void
}

const MAX_TIMER_MS = 2_147_483_647
const QUOTA_RECHECK_MS = 5 * 60_000

function nextLook({ reason, startsAt }: RunInLine, now: number): number[] {
  const recheck = reason.kind === "quota_paused" || reason.kind === "quota_reached" ? [now + QUOTA_RECHECK_MS] : []
  return startsAt === null ? recheck : [startsAt, ...recheck]
}

export class RunScheduler {
  private readonly line = new Map<string, LineEntry>()
  private readonly starting = new Map<string, LiveRun>()
  private readonly leases = new Map<string, WaitingRun>()
  private readonly blockers = new Map<string, { count: number; reason: BlockedReason }>()
  private readonly seekers = new Map<string, SlotSeeker>()
  private readonly slots = new Map<string, { slot: SlotClass; startedAt: number }>()
  private inLine: readonly RunInLine[] = []
  private cancelPump: (() => void) | null = null
  private cancelWake: (() => void) | null = null
  private readonly closing = new AbortController()
  readonly closed: AbortSignal = this.closing.signal

  constructor(private readonly ports: RunSchedulerPorts) {}

  async startNow(run: LiveRun, work: () => Promise<void>): Promise<boolean> {
    const { launched, admitted } = this.pump({ ...run, resuming: false, since: this.ports.now() })
    this.reportFailures(launched)
    if (!admitted) return false
    await this.whileStarting(run, work)
    return true
  }

  async startNext(chatId: string, wish: TurnWish = {}): Promise<boolean> {
    const entry = this.line.get(chatId)
    if (!entry || wish.messageId !== undefined) this.line.set(chatId, { wish, since: this.ports.now() })
    const { launched } = this.pump()
    const own = launched.get(chatId)
    launched.delete(chatId)
    this.reportFailures(launched)
    if (!own) return false
    await own
    return true
  }

  leaveLine(chatId: string): void {
    if (this.line.delete(chatId)) this.pumpSoon()
  }

  isInLine(chatId: string): boolean {
    return this.line.has(chatId)
  }

  acquire(run: LiveRun): Promise<(() => void) | null> {
    const request: WaitingRun = { ...run, resuming: false, since: this.ports.now() }
    return this.seek(request).then((admitted) => {
      if (!admitted) return null
      return () => {
        if (this.leases.get(run.runId) !== request) return
        this.leases.delete(run.runId)
        this.pumpSoon()
        this.ports.onRunsChanged(run.chatId)
      }
    })
  }

  abandon(runId: string): void {
    const seeker = this.seekers.get(runId)
    if (!seeker) return
    this.seekers.delete(runId)
    seeker.settle(false)
    this.pumpSoon()
  }

  async whileBlocked<T>(runId: string, reason: BlockedReason["kind"], work: () => Promise<T>): Promise<T> {
    const run = this.occupants().get(runId)
    if (!run) return work()
    this.blockers.set(runId, { count: (this.blockers.get(runId)?.count ?? 0) + 1, reason: { kind: reason } })
    this.seekers.get(runId)?.settle(true)
    this.seekers.delete(runId)
    this.pumpSoon()
    this.ports.onRunsChanged(run.chatId)
    try {
      return await work()
    } finally {
      const blocker = this.blockers.get(runId)
      if (blocker) blocker.count -= 1
      if (blocker?.count === 0) await this.seek({ ...run, resuming: true, since: this.ports.now() })
    }
  }

  notify(): void {
    if (this.line.size > 0 || this.seekers.size > 0 || this.inLine.length > 0) this.pumpSoon()
  }

  waitingRuns(): readonly RunInLine[] {
    return this.inLine
  }

  runningRuns(): readonly OccupiedSlot[] {
    return this.working(this.occupants())
  }

  blockedRuns(): readonly BlockedRun[] {
    return [...this.occupants().values()].flatMap((run) => {
      const blocker = this.blockers.get(run.runId)
      return blocker && blocker.count > 0 ? [{ ...run, reason: blocker.reason }] : []
    })
  }

  close(): void {
    this.closing.abort()
  }

  dispose(): void {
    this.close()
    this.cancelPump?.()
    this.cancelWake?.()
    this.cancelPump = null
    this.cancelWake = null
  }

  private async whileStarting(run: LiveRun, work: () => Promise<void>): Promise<void> {
    this.starting.set(run.runId, run)
    try {
      await work()
    } finally {
      this.starting.delete(run.runId)
      this.notify()
    }
  }

  private seek(run: WaitingRun): Promise<boolean> {
    return new Promise((settle) => {
      this.seekers.set(run.runId, { run, settle })
      this.reportFailures(this.pump().launched)
    })
  }

  private occupants(): Map<string, LiveRun> {
    const runs = new Map<string, LiveRun>()
    for (const run of this.ports.liveTurns()) runs.set(run.runId, run)
    for (const run of this.starting.values()) runs.set(run.runId, run)
    for (const run of this.leases.values()) runs.set(run.runId, run)
    return runs
  }

  private working(occupants: ReadonlyMap<string, LiveRun>): OccupiedSlot[] {
    return [...occupants.values()]
      .filter((run) => !this.blockers.has(run.runId))
      .map((run) => ({ ...run, slot: "shared", startedAt: null, ...this.slots.get(run.runId) }))
  }

  private forgetEndedRuns(occupants: ReadonlyMap<string, LiveRun>): void {
    for (const runId of this.slots.keys()) {
      if (!occupants.has(runId)) this.slots.delete(runId)
    }
    for (const runId of this.blockers.keys()) {
      if (occupants.has(runId)) continue
      this.blockers.delete(runId)
      this.seekers.get(runId)?.settle(false)
      this.seekers.delete(runId)
    }
  }

  private pump(candidate?: WaitingRun): { launched: Map<string, Promise<void>>; admitted: boolean } {
    this.cancelPump?.()
    this.cancelPump = null
    const occupants = this.occupants()
    this.forgetEndedRuns(occupants)
    if (this.closed.aborted) return { launched: new Map(), admitted: false }

    const launched = new Map<string, Promise<void>>()
    const turns = new Map<string, NextTurn & { run: LiveRun }>()
    const waiting: WaitingRun[] = [...this.seekers.values()].map((seeker) => seeker.run)
    for (const [chatId, { wish, since }] of [...this.line]) {
      if (this.starting.has(chatId)) continue
      const turn = this.ports.nextTurn(chatId, wish)
      if (turn?.run) {
        turns.set(chatId, { run: turn.run, start: turn.start })
        waiting.push({ ...turn.run, resuming: wish.first === true, since })
        continue
      }
      this.line.delete(chatId)
      if (turn) launched.set(chatId, turn.start())
    }
    if (candidate) waiting.push(candidate)

    const plan = planRuns({
      environments: this.ports.environments(),
      running: this.working(occupants),
      waiting,
      quotaOf: this.ports.quotaOf,
      now: this.ports.now(),
    })

    let admitted = false
    for (const { runId, slot } of plan.admitted) {
      this.slots.set(runId, { slot, startedAt: this.slots.get(runId)?.startedAt ?? this.ports.now() })
      const seeker = this.seekers.get(runId)
      const turn = turns.get(runId)
      if (seeker) {
        this.seekers.delete(runId)
        if (seeker.run.resuming) this.blockers.delete(runId)
        else this.leases.set(runId, seeker.run)
        seeker.settle(true)
        this.ports.onRunsChanged(seeker.run.chatId)
      } else if (candidate?.runId === runId) {
        admitted = true
      } else if (turn) {
        this.line.delete(runId)
        launched.set(runId, this.whileStarting(turn.run, turn.start))
      }
    }

    const waitingById = new Map(waiting.filter((run) => run !== candidate).map((run) => [run.runId, run]))
    this.showLine(plan.waiting.flatMap(({ runId, reason, startsAt }) => {
      const run = waitingById.get(runId)
      if (!run) return []
      const { chatId, environmentId, provider, origin, resuming, since } = run
      return [{ runId, chatId, environmentId, provider, origin, resuming, since, reason, startsAt }]
    }))
    return { launched, admitted }
  }

  private showLine(next: readonly RunInLine[]): void {
    const before = new Map(this.inLine.map((run) => [run.runId, run]))
    const after = new Map(next.map((run) => [run.runId, run]))
    this.inLine = next
    this.wakeAtFirstStart(next)
    const changed = [...before.values(), ...after.values()].filter(({ runId }) =>
      JSON.stringify(before.get(runId)) !== JSON.stringify(after.get(runId)))
    for (const chatId of new Set(changed.map((run) => run.chatId))) this.ports.onRunsChanged(chatId)
  }

  private wakeAtFirstStart(line: readonly RunInLine[]): void {
    this.cancelWake?.()
    this.cancelWake = null
    const now = this.ports.now()
    const looks = line.flatMap((run) => nextLook(run, now))
    if (looks.length === 0) return
    const delay = Math.min(MAX_TIMER_MS, Math.max(1, Math.min(...looks) - now))
    this.cancelWake = this.ports.after(delay, () => { this.pumpNow() })
  }

  private pumpSoon(): void {
    this.cancelPump ??= this.ports.after(0, () => { this.pumpNow() })
  }

  private pumpNow(): void {
    this.reportFailures(this.pump().launched)
  }

  private reportFailures(launched: ReadonlyMap<string, Promise<void>>): void {
    for (const [chatId, start] of launched) {
      start.catch((error: Error) => {
        log.warn("[kanna/runs] starting a waiting run failed", { chatId, error: errorMessage(error) })
        this.ports.onStartFailed(chatId, error)
      })
    }
  }
}
