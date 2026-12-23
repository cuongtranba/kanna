import { expect, test } from "vite-plus/test"
import { deriveChatTasks } from "#shared/chat-tasks/read-model.ts"
import { claudeTaskListId, type NativeTaskEvent } from "#shared/chat-tasks/types.ts"
import { integrateLoopBranches } from "#server/kanna-mcp-tools/loop-integrate.ts"

const CHAT = "chat-1"
let seq = 0

function created(nativeId: string, description: string): NativeTaskEvent {
  seq += 1
  return {
    v: 3, type: "native_task_created", timestamp: seq, chatId: CHAT, listId: claudeTaskListId(CHAT),
    sourceToolUseId: `c${String(seq)}`, runId: null, nativeId, subject: `task ${nativeId}`, description,
  }
}

function completed(nativeId: string): NativeTaskEvent {
  seq += 1
  return {
    v: 3, type: "native_task_updated", timestamp: seq, chatId: CHAT, listId: claudeTaskListId(CHAT),
    sourceToolUseId: `u${String(seq)}`, runId: null, nativeId, patch: { status: "completed" },
  }
}

function recorder(conflictOn: string | null = null) {
  const merged: string[] = []
  const mergeBranch = async (_workdir: string, branch: string) => {
    if (branch === conflictOn) return { ok: false, conflicts: ["a.ts"], detail: "conflict in a.ts" }
    merged.push(branch)
    return { ok: true, conflicts: [], detail: "" }
  }
  return { merged, mergeBranch }
}

test("merges the branch of every completed native task, and only those", async () => {
  const projection = deriveChatTasks(CHAT, [
    created("1", "Split the store\nworktree: /wt/one\nbranch: loop/one"),
    created("2", "Wire it\nworktree: /wt/two\nbranch: loop/two"),
    created("3", "No branch line"),
    completed("1"),
    completed("3"),
  ])
  const { merged, mergeBranch } = recorder()

  const result = await integrateLoopBranches({ projection, workdir: "/repo", mergeBranch })

  expect(result).toEqual({ kind: "integrated", branches: ["loop/one"] })
  expect(merged).toEqual(["loop/one"])
})

test("stops at the first conflict and reports what it had already merged", async () => {
  const projection = deriveChatTasks(CHAT, [
    created("1", "branch: loop/one"),
    created("2", "branch: loop/two"),
    completed("1"),
    completed("2"),
  ])
  const { mergeBranch } = recorder("loop/two")

  const result = await integrateLoopBranches({ projection, workdir: "/repo", mergeBranch })

  expect(result).toEqual({ kind: "blocked", taskId: "2", branch: "loop/two", detail: "conflict in a.ts", integrated: ["loop/one"] })
})

test("reports nothing to integrate when no completed task names a branch", async () => {
  const projection = deriveChatTasks(CHAT, [created("1", "branch: loop/one")])
  const { merged, mergeBranch } = recorder()

  expect(await integrateLoopBranches({ projection, workdir: "/repo", mergeBranch })).toEqual({ kind: "nothing" })
  expect(merged).toEqual([])
})
