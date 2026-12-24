export type ChildProcessKind =
  | "claude"
  | "codex"
  | "nats-server"
  | "cloudflared"
  | "git"
  | "shell"
  | "bun"
  | "node"
  | "other"

export interface ChildProcessUsage {
  kind: ChildProcessKind
  rssBytes: number
  count: number
}

export interface EventLoopDelay {
  p50Ms: number
  p99Ms: number
  maxMs: number
}

export interface LeftoverProcess {
  pid: number
  startedAtMs: number
  command: string
  memoryBytes: number
}

export function leftoverMemoryBytes(leftovers: readonly LeftoverProcess[]): number {
  return leftovers.reduce((sum, leftover) => sum + leftover.memoryBytes, 0)
}

export interface ChildProcessReading {
  children: ChildProcessUsage[]
  leftovers: LeftoverProcess[]
}

export interface ProcessVitals {
  eventLoop: EventLoopDelay | null
  children: ChildProcessUsage[] | null
  leftovers: LeftoverProcess[] | null
}

interface PsRow {
  pid: number
  ppid: number
  rssKib: number
  startedAtMs: number
  command: string
}

export const PS_COLUMNS = "pid=,ppid=,rss=,lstart=,comm="

const PS_ROW = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+\s+\S+\s+\d+\s+[\d:]+\s+\d+)\s+(.+?)\s*$/

const START_TIME_TOLERANCE_MS = 2_000

const AGENT_KINDS: ReadonlySet<ChildProcessKind> = new Set(["claude", "codex"])

const SHELL_NAMES: ReadonlySet<string> = new Set(["sh", "bash", "zsh", "dash"])

const NAMED_KINDS: ReadonlyMap<string, ChildProcessKind> = new Map([
  ["claude", "claude"],
  ["codex", "codex"],
  ["nats-server", "nats-server"],
  ["cloudflared", "cloudflared"],
  ["git", "git"],
  ["bun", "bun"],
  ["node", "node"],
])

const NANOS_PER_MS = 1_000_000

function parsePsRows(stdout: string): PsRow[] {
  const rows: PsRow[] = []
  for (const line of stdout.split("\n")) {
    const match = PS_ROW.exec(line)
    if (!match) continue
    rows.push({
      pid: Number(match[1]),
      ppid: Number(match[2]),
      rssKib: Number(match[3]),
      startedAtMs: Date.parse(match[4] ?? ""),
      command: match[5] ?? "",
    })
  }
  return rows
}

function classifyCommand(command: string): ChildProcessKind {
  const basename = command.slice(command.lastIndexOf("/") + 1).toLowerCase()
  if (SHELL_NAMES.has(basename)) return "shell"
  return NAMED_KINDS.get(basename) ?? "other"
}

function descendantsOf(rows: PsRow[], rootPid: number, excludePids: ReadonlySet<number>): Array<{ row: PsRow; kind: ChildProcessKind }> {
  const childrenByParent = new Map<number, PsRow[]>()
  for (const row of rows) {
    const siblings = childrenByParent.get(row.ppid)
    if (siblings) siblings.push(row)
    else childrenByParent.set(row.ppid, [row])
  }
  const visited = new Set<number>([rootPid])
  const descendants: Array<{ row: PsRow; kind: ChildProcessKind }> = []
  const addChildren = (parentPid: number, inheritedKind: ChildProcessKind | null) => {
    for (const row of childrenByParent.get(parentPid) ?? []) {
      if (visited.has(row.pid) || excludePids.has(row.pid)) continue
      visited.add(row.pid)
      descendants.push({ row, kind: inheritedKind ?? classifyCommand(row.command) })
    }
  }
  addChildren(rootPid, null)
  for (const { row, kind } of descendants) addChildren(row.pid, kind)
  return descendants
}

export interface ChildProcessTracker {
  read(psStdout: string, excludePids?: ReadonlySet<number>): ChildProcessReading
}

export function createChildProcessTracker(rootPid: number): ChildProcessTracker {
  const startedByAgents = new Map<number, number>()

  const takeLeftovers = (rowByPid: ReadonlyMap<number, PsRow>, attachedPids: ReadonlySet<number>): LeftoverProcess[] => {
    const leftovers: LeftoverProcess[] = []
    for (const [pid, startedAtMs] of startedByAgents) {
      if (attachedPids.has(pid)) continue
      const row = rowByPid.get(pid)
      if (!row || Math.abs(row.startedAtMs - startedAtMs) > START_TIME_TOLERANCE_MS) {
        startedByAgents.delete(pid)
        continue
      }
      leftovers.push({ pid, startedAtMs, command: row.command, memoryBytes: row.rssKib * 1024 })
    }
    return leftovers
  }

  return {
    read(psStdout, excludePids = new Set()) {
      const rows = parsePsRows(psStdout)
      const rowByPid = new Map(rows.map((row) => [row.pid, row]))
      if (!rowByPid.has(rootPid)) return { children: [], leftovers: [] }

      const totals = new Map<ChildProcessKind, ChildProcessUsage>()
      const attachedPids = new Set<number>()
      for (const { row, kind } of descendantsOf(rows, rootPid, excludePids)) {
        const usage = totals.get(kind) ?? { kind, rssBytes: 0, count: 0 }
        usage.rssBytes += row.rssKib * 1024
        usage.count += 1
        totals.set(kind, usage)
        attachedPids.add(row.pid)
        if (AGENT_KINDS.has(kind)) startedByAgents.set(row.pid, row.startedAtMs)
      }
      return { children: [...totals.values()], leftovers: takeLeftovers(rowByPid, attachedPids) }
    },
  }
}

export function eventLoopDelayFromNanos(p50: number, p99: number, max: number): EventLoopDelay | null {
  if (![p50, p99, max].every(Number.isFinite)) return null
  return { p50Ms: p50 / NANOS_PER_MS, p99Ms: p99 / NANOS_PER_MS, maxMs: max / NANOS_PER_MS }
}
