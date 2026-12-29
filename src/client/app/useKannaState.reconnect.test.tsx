import { expect, test } from "vite-plus/test"
import { act } from "react"
import { MemoryRouter } from "react-router-dom"
import { makeFakeDomPort, makeFakeTimerPort, makeFakeWebSocketPort, type FakeWebSocketLike } from "#client/adapters/testing/makeFakePorts.ts"
import { AppGlobalProvider } from "#client/app/AppGlobalProvider.tsx"
import { KannaSocket } from "#client/app/socket.ts"
import { useKannaState } from "#client/app/useKannaState.ts"
import { AppDialogProvider } from "#client/components/ui/app-dialog.tsx"
import { renderClientMarkup } from "#client/lib/testing/renderClientMarkup.tsx"
import type { CronJobSnapshot } from "#shared/cron/types.ts"
import type { ServerEnvelope } from "#shared/protocol.ts"
import type { ChatSnapshot, ResolvedProjectBinding } from "#shared/types.ts"

const CHAT_ID = "chat-reconnect"

function chatSnapshot(overrides: Partial<ChatSnapshot>): ChatSnapshot {
  return {
    runtime: {
      chatId: CHAT_ID,
      projectId: "project-1",
      localPath: "/tmp/project-1",
      title: "Chat",
      status: "idle",
      isDraining: false,
      provider: "claude",
      modelSelection: null,
      planMode: false,
      sessionTokensByProvider: {},
      timings: {
        activeSessionStartedAt: 0,
        chatCreatedAt: 0,
        stateEnteredAt: 0,
        lastTurnDurationMs: null,
        derivedAtMs: 0,
        cumulativeMs: { idle: 0, starting: 0, running: 0, waiting_for_user: 0, failed: 0 },
      },
      policyOverride: null,
      sessionState: "cold",
      backgroundTasks: [],
      environmentId: "local",
      cloudRun: null,
    },
    queuedMessages: [],
    messages: [],
    history: { hasOlder: false, olderCursor: null, recentLimit: 200 },
    availableProviders: [],
    schedules: {},
    liveScheduleId: null,
    tunnels: {},
    liveTunnelId: null,
    subagentRuns: {},
    loopProgress: { chatId: CHAT_ID, armed: false, rows: [], rateLimit: null, completed: 0, total: 0 },
    cronJobs: [],
    ...overrides,
  }
}

const CRON_JOB: CronJobSnapshot = {
  jobId: "job-1",
  instruction: "check the build",
  mode: "inline",
  scheduleText: "every 5 minutes",
  schedule: { type: "interval", ms: 300_000 },
  paused: false,
  armedAt: 0,
  nextFireAt: 300_000,
  lastRun: null,
  recentRuns: [],
}

const BINDING: ResolvedProjectBinding = {
  projectId: "project-2",
  projectTitle: "Widgets",
  worktreePath: "/tmp/project-2",
  role: "additional",
  projectStatus: "active",
}

function ChatView() {
  const { chatSnapshot: snapshot } = useKannaState(CHAT_ID)
  if (!snapshot) return <p>No chat</p>
  return (
    <ul>
      {snapshot.cronJobs.map((job) => <li key={job.jobId}>{job.instruction}: {job.paused ? "paused" : "armed"}</li>)}
      {(snapshot.resolvedBindings ?? []).map((binding) => <li key={binding.projectId}>{binding.projectTitle}: {binding.projectStatus}</li>)}
    </ul>
  )
}

function answerChatSubscription(ws: FakeWebSocketLike, data: ChatSnapshot) {
  const id = ws.sent.map((frame) => JSON.parse(frame)).find((frame) => frame.type === "subscribe" && frame.topic.type === "chat")?.id
  if (typeof id !== "string") throw new Error("the client never subscribed to the chat")
  const envelope: ServerEnvelope = { v: 1, type: "snapshot", id, snapshot: { type: "chat", data } }
  ws.receiveRaw(JSON.stringify(envelope))
}

test("a chat shows what changed on the server while the connection was down", async () => {
  const timer = makeFakeTimerPort()
  const webSocket = makeFakeWebSocketPort()
  const socket = new KannaSocket("ws://localhost/ws", { dom: makeFakeDomPort(), timer, webSocket })
  socket.start()
  const view = await renderClientMarkup(
    <MemoryRouter>
      <AppDialogProvider ports={{ timer }}>
        <AppGlobalProvider ports={{ socket }}>
          <ChatView />
        </AppGlobalProvider>
      </AppDialogProvider>
    </MemoryRouter>,
  )

  await act(async () => {
    webSocket.instances[0]!.open()
    answerChatSubscription(webSocket.instances[0]!, chatSnapshot({ seq: 1, cronJobs: [CRON_JOB], resolvedBindings: [BINDING] }))
  })
  const beforeDrop = view.container.textContent

  await act(async () => {
    webSocket.instances[0]!.serverClose()
    timer.flushTimeouts()
    webSocket.instances[1]!.open()
    answerChatSubscription(webSocket.instances[1]!, chatSnapshot({
      seq: 2,
      cronJobs: [{ ...CRON_JOB, paused: true, nextFireAt: null }],
      resolvedBindings: [{ ...BINDING, projectStatus: "missing" }],
    }))
  })
  const afterReconnect = view.container.textContent

  await view.cleanup()
  socket.dispose()

  expect(beforeDrop).toBe("check the build: armedWidgets: active")
  expect(afterReconnect).toBe("check the build: pausedWidgets: missing")
})
