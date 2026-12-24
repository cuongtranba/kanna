import { describe, expect, test } from "vite-plus/test"
import { realpathSync } from "node:fs"
import { homedir } from "node:os"
import { createOfflineCoordinator } from "#server/test-helpers/offline-coordinator.ts"
import type { HarnessEvent } from "#server/harness-types.ts"
import type { WorkflowRegistry } from "#server/workflow-registry.ts"
import { computeWorkflowsDir } from "#server/claude-projects-path.adapter.ts"
import { AsyncEventQueue } from "#server/test-helpers/async-event-queue.ts"
import { waitFor } from "#server/test-helpers/wait-for.ts"
import { createFakeStore } from "#server/test-helpers/fake-chat-store.ts"
import { makeFakeHandle } from "#server/test-helpers/fake-claude-session.ts"


function createFakeWorkflowRegistry(): WorkflowRegistry & {
  registerCalls: Array<{ chatId: string; dir: string }>
  unregisterCalls: string[]
} {
  const registerCalls: Array<{ chatId: string; dir: string }> = []
  const unregisterCalls: string[] = []
  return {
    registerCalls,
    unregisterCalls,
    register(chatId: string, dir: string) {
      registerCalls.push({ chatId, dir })
    },
    unregister(chatId: string) {
      unregisterCalls.push(chatId)
    },
    snapshot() {
      return []
    },
    getRun() {
      return null
    },
    getAgentTranscript() {
      return []
    },
    hasActiveRun() {
      return false
    },
    subscribe() {
      return () => {}
    },
  }
}

const CHAT_ID = "chat-1"
const SESSION_UUID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"
const LOCAL_PATH = realpathSync("/tmp")

describe("AgentCoordinator — SDK workflow dir registration", () => {
  test(
    "registers workflows dir when SDK session emits session_token",
    async () => {
      const store = { ...createFakeStore(), getProject: () => ({ id: "project-1", localPath: LOCAL_PATH }) }
      const workflowRegistry = createFakeWorkflowRegistry()

      const events = new AsyncEventQueue<HarnessEvent>()

      const coordinator = createOfflineCoordinator({
        store: store as never,
        onStateChange: () => {},
        workflowRegistry,
        startClaudeSession: async () => {
          return makeFakeHandle({
            stream: events,
            getAccountInfo: async () => null,
            sendPrompt: async () => {
              events.push({ type: "session_token", sessionToken: SESSION_UUID })
            },
          })
        },
        claudeSessionLifecycle: { sweepIntervalMs: 0 },
      })

      await coordinator.send({
        type: "chat.send",
        chatId: CHAT_ID,
        provider: "claude",
        content: "hello",
        model: "claude-sonnet-4-5",
      })

      const expectedDir = computeWorkflowsDir({
        homeDir: homedir(),
        cwd: LOCAL_PATH,
        sessionId: SESSION_UUID,
      })

      await waitFor(
        () => workflowRegistry.registerCalls.length >= 1,
        4000,
        "workflow registry register() called",
      )

      expect(workflowRegistry.registerCalls).toHaveLength(1)
      expect(workflowRegistry.registerCalls[0]!.chatId).toBe(CHAT_ID)
      expect(workflowRegistry.registerCalls[0]!.dir).toBe(expectedDir)
    },
    10_000,
  )
})

describe("claudeToolOptions — Workflow tool", () => {
  test("never denies Workflow, so SDK sessions can launch runs that feed the /workflows page", async () => {
    const { claudeToolOptions } = await import("#server/claude-session-config.ts")
    expect(claudeToolOptions({ pathConfined: false, loopBlocked: [] }).disallowedTools).not.toContain("Workflow")
  })
})
