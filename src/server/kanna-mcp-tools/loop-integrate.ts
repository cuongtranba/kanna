import { tool } from "@anthropic-ai/claude-agent-sdk"
import { ok, fail, type KannaSdkToolList } from "#server/kanna-mcp-tool.ts"
import type { ChatTaskProjection } from "#shared/chat-tasks/read-model.ts"
import { readLoopTaskWorkspace } from "#shared/loop-progress.ts"

export interface LoopTaskPort {
  project(chatId: string): ChatTaskProjection
  mergeBranch(workdir: string, branch: string): Promise<{ ok: boolean; conflicts: readonly string[]; detail: string }>
}

export const INTEGRATE_LOOP_BRANCHES_DESCRIPTION =
  "Merge the branch of every completed task in this chat's native task list into the loop's integration "
  + "worktree, so the next worker sees the work its task depends on. A task names its branch on a 'branch:' "
  + "line of its description. Call this FIRST every turn of a parallel loop, before you start anything. "
  + "Merging a branch that is already integrated changes nothing, so calling it again is safe. Returns what it "
  + "merged and what conflicted; a conflict between sibling tasks is a plan defect, so stop the loop and let a "
  + "human repair it rather than resolving it blind."

export type IntegrateResult =
  | { kind: "nothing" }
  | { kind: "integrated"; branches: readonly string[] }
  | { kind: "blocked"; taskId: string; branch: string; detail: string; integrated: readonly string[] }

export async function integrateLoopBranches(args: {
  projection: ChatTaskProjection
  workdir: string
  mergeBranch: LoopTaskPort["mergeBranch"]
}): Promise<IntegrateResult> {
  const ready = args.projection.tasks.flatMap((task) => {
    if (task.status !== "completed") return []
    const { branch } = readLoopTaskWorkspace(task.description)
    return branch === null ? [] : [{ taskId: task.nativeId, branch }]
  })
  if (ready.length === 0) return { kind: "nothing" }
  const integrated: string[] = []
  for (const { taskId, branch } of ready) {
    if (integrated.includes(branch)) continue
    const outcome = await args.mergeBranch(args.workdir, branch)
    if (!outcome.ok) return { kind: "blocked", taskId, branch, detail: outcome.detail, integrated }
    integrated.push(branch)
  }
  return { kind: "integrated", branches: integrated }
}

export function buildLoopIntegrateToolList(args: {
  chatId: string | null
  loopTasks?: LoopTaskPort
  getArmedLoop?: (chatId: string) => { workdirAbs: string | null; parallelism: number } | null
}): KannaSdkToolList {
  const { chatId, loopTasks, getArmedLoop } = args
  if (!chatId || !loopTasks || !getArmedLoop) return []
  return [
    tool("integrate_loop_branches", INTEGRATE_LOOP_BRANCHES_DESCRIPTION, {}, async () => {
      const loop = getArmedLoop(chatId)
      if (!loop?.workdirAbs || loop.parallelism <= 1) return fail("no parallel loop with an integration worktree is armed on this chat")
      const result = await integrateLoopBranches({
        projection: loopTasks.project(chatId),
        workdir: loop.workdirAbs,
        mergeBranch: (workdir, branch) => loopTasks.mergeBranch(workdir, branch),
      })
      if (result.kind === "nothing") return ok(JSON.stringify({ status: "nothing_to_integrate" }))
      if (result.kind === "blocked") {
        return ok(JSON.stringify({
          status: "QUEUE BLOCKED",
          integrated: result.integrated,
          conflict: { task: result.taskId, branch: result.branch, detail: result.detail },
        }))
      }
      return ok(JSON.stringify({ status: "integrated", integrated: result.branches }))
    }),
  ]
}
