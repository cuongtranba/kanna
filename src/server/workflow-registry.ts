import type { WorkflowJournalEntry, WorkflowRawFile, WorkflowRunDirInfo } from "#server/workflow-watch-io.adapter.ts"
import { parseWorkflowRunFile, toRunSummary } from "#shared/workflow-types.ts"
import type { WorkflowAgentProgress, WorkflowRun, WorkflowRunSummary } from "#shared/workflow-types.ts"
import { parseAgentTranscriptLines } from "#server/agent-transcript-parse.ts"
import { createWatchedRegistry } from "#server/watched-registry.ts"
import type { TranscriptEntry } from "#shared/types.ts"

export interface WorkflowRegistryDeps {
  read: (dir: string) => WorkflowRawFile[]
  watch: (dir: string, onChange: () => void) => () => void
  listRunDirs?: (workflowsDir: string) => WorkflowRunDirInfo[]
  watchRunDirs?: (workflowsDir: string, onChange: () => void) => () => void
  readRunJournal?: (workflowsDir: string, runId: string) => WorkflowJournalEntry[]
  readAgentTranscriptLines?: (workflowsDir: string, runId: string, agentId: string) => string[]
  now?: () => number
}
export interface WorkflowRegistry {
  register(chatId: string, workflowsDir: string): void
  unregister(chatId: string): void
  snapshot(chatId: string): WorkflowRunSummary[]
  getRun(chatId: string, runId: string): WorkflowRun | null
  getAgentTranscript(chatId: string, runId: string, agentId: string): TranscriptEntry[]
  hasActiveRun(chatId: string, freshnessMs: number, now: number): boolean
  subscribe(cb: (chatId: string) => void): () => void
}

const SNAPSHOT_LIVE_WINDOW_MS = 10 * 60 * 1000

function byNewest(a: WorkflowRun, b: WorkflowRun): number {
  return (b.startTime ?? 0) - (a.startTime ?? 0)
}

function synthRunningRun(runId: string, startTime: number): WorkflowRun {
  return { runId, status: "running", startTime, phases: [], agents: [] }
}

function isStaleCrashSidecar(run: WorkflowRun): boolean {
  return run.status === "failed" && (run.agentCount ?? 0) === 0 && run.agents.length === 0
}

function basenameAfterSlash(p: string | undefined): string | undefined {
  if (!p) return undefined
  const trimmed = p.replace(/\/+$/, "")
  if (!trimmed) return undefined
  const i = trimmed.lastIndexOf("/")
  const out = i < 0 ? trimmed : trimmed.slice(i + 1)
  return out || undefined
}

function buildAgentsFromJournal(entries: WorkflowJournalEntry[]): WorkflowAgentProgress[] {
  const out = new Map<string, WorkflowAgentProgress>()
  for (const e of entries) {
    if (!e.agentId) continue
    if (!out.has(e.agentId)) {
      out.set(e.agentId, { index: out.size + 1, label: "agent", agentId: e.agentId, state: "running" })
    }
    if (e.type === "result") {
      const cur = out.get(e.agentId)
      if (!cur) continue
      cur.state = "completed"
      const r = e.result
      const dirBase = basenameAfterSlash(r?.dir)
      if (dirBase) cur.label = dirBase
      const parts: string[] = []
      if (r?.fixed) parts.push(`fixed ${r.fixed}`)
      if (r?.stale) parts.push(`stale ${r.stale}`)
      if (r?.skipped) parts.push(`skipped ${r.skipped}`)
      if (typeof r?.testsPass === "boolean") parts.push(r.testsPass ? "tests ✓" : "tests ✗")
      else if (r?.test_status) parts.push(`test:${r.test_status}`)
      if (parts.length > 0) cur.lastToolSummary = parts.join(" · ")
      else if (r?.summary) cur.lastToolSummary = r.summary
    }
  }
  return [...out.values()]
}

interface JournalView {
  run: WorkflowRun
  hasAgents: boolean
}

export function createWorkflowRegistry(deps: WorkflowRegistryDeps): WorkflowRegistry {
  const listRunDirs = deps.listRunDirs ?? (() => [])
  const watchRunDirs = deps.watchRunDirs ?? (() => () => {})
  const readRunJournal = deps.readRunJournal ?? (() => [])
  const readAgentTranscriptLines = deps.readAgentTranscriptLines ?? (() => [])
  const now = deps.now ?? Date.now

  function liveRunDirs(dir: string): WorkflowRunDirInfo[] {
    const floor = now() - SNAPSHOT_LIVE_WINDOW_MS
    return listRunDirs(dir).filter((r) => r.newestMtimeMs >= floor)
  }

  function journalView(dir: string, live: WorkflowRunDirInfo, sidecar: WorkflowRun | undefined): JournalView {
    const agents = buildAgentsFromJournal(readRunJournal(dir, live.runId))
    return {
      hasAgents: agents.length > 0,
      run: {
        ...synthRunningRun(live.runId, live.newestMtimeMs),
        taskId: sidecar?.taskId,
        workflowName: sidecar?.workflowName,
        agentCount: agents.length,
        agents,
      },
    }
  }

  const registry = createWatchedRegistry<Map<string, WorkflowRun>>({
    load: (workflowsDir) => {
      const runs = new Map<string, WorkflowRun>()
      for (const { raw } of deps.read(workflowsDir)) {
        const run = parseWorkflowRunFile(raw)
        if (run) runs.set(run.runId, run)
      }
      return runs
    },
    watch: (workflowsDir, onChange) => {
      const disposeSidecar = deps.watch(workflowsDir, onChange)
      const disposeLive = watchRunDirs(workflowsDir, onChange)
      return () => { disposeSidecar(); disposeLive() }
    },
  })

  return {
    register: registry.register,
    unregister: registry.unregister,
    snapshot(chatId) {
      const entry = registry.entry(chatId)
      if (!entry) return []
      const { key: dir, state: runs } = entry
      const merged = new Map(runs)
      for (const live of liveRunDirs(dir)) {
        const existing = merged.get(live.runId)
        if (!existing) { merged.set(live.runId, synthRunningRun(live.runId, live.newestMtimeMs)); continue }
        if (!isStaleCrashSidecar(existing)) continue
        const view = journalView(dir, live, existing)
        if (view.hasAgents) merged.set(live.runId, view.run)
      }
      return [...merged.values()].sort(byNewest).map(toRunSummary)
    },
    getRun(chatId, runId) {
      const entry = registry.entry(chatId)
      if (!entry) return null
      const { key: dir, state: runs } = entry
      const sidecar = runs.get(runId)
      if (sidecar && !isStaleCrashSidecar(sidecar)) return sidecar
      const live = liveRunDirs(dir).find((r) => r.runId === runId)
      if (live) {
        const view = journalView(dir, live, sidecar)
        if (view.hasAgents || !sidecar) return view.run
      }
      return sidecar ?? null
    },
    getAgentTranscript(chatId, runId, agentId) {
      const entry = registry.entry(chatId)
      if (!entry) return []
      return parseAgentTranscriptLines(readAgentTranscriptLines(entry.key, runId, agentId))
    },
    hasActiveRun(chatId, freshnessMs, at) {
      const entry = registry.entry(chatId)
      if (!entry) return false
      const { key: dir, state: runs } = entry
      const floor = at - freshnessMs
      for (const { runId, newestMtimeMs } of listRunDirs(dir)) {
        if (newestMtimeMs < floor) continue
        const sidecar = runs.get(runId)
        if (!sidecar || sidecar.status === "running") return true
      }
      return false
    },
    subscribe: registry.subscribe,
  }
}
