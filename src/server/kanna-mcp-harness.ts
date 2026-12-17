import { z } from "zod"
import { errorMessage } from "#shared/errors.ts"
import {
  HARNESS_PROBLEM_DETAIL_MAX_CHARS,
  HARNESS_PROBLEM_KINDS,
  HARNESS_PROBLEM_PATH_MAX_CHARS,
  HARNESS_PROBLEM_SUMMARY_MAX_CHARS,
  type HarnessProblemInput,
} from "#shared/harness-problem.ts"
import { fail, ok, type KannaToolFactory } from "#server/kanna-mcp-tool.ts"

const REPORT_PROBLEM_DESCRIPTION =
  "Report a problem in the task or the environment that stops your work or makes it worse than asked: "
  + "a file the task names that does not exist, a credential that is rejected, a tool that fails without a usable error, "
  + "a broken environment, or a task you cannot interpret. "
  + "Kanna records the report, shows it to the user in the Inbox as needing them, and marks this chat in the sidebar. "
  + "Use it when something outside your control blocks the work or forces a degraded result. "
  + "Do not use it to narrate progress, and do not use it to ask the user a question: questions go through AskUserQuestion. "
  + "It returns immediately and does not end your turn, so carry on with whatever part of the work is still possible. "
  + `kind classifies the problem; summary is one sentence of at most ${String(HARNESS_PROBLEM_SUMMARY_MAX_CHARS)} characters; detail and path are optional.`

export function buildHarnessToolList<TTool>(
  reportProblem: ((input: HarnessProblemInput) => Promise<void>) | undefined,
  tool: KannaToolFactory<TTool>,
): TTool[] {
  if (!reportProblem) return []
  return [
    tool(
      "report_problem",
      REPORT_PROBLEM_DESCRIPTION,
      {
        kind: z.enum(HARNESS_PROBLEM_KINDS).describe("missing_file, credential, tool_failure, environment, task_unclear or other."),
        summary: z.string().trim().min(1).max(HARNESS_PROBLEM_SUMMARY_MAX_CHARS).describe("What stopped or degraded the work, in one sentence."),
        detail: z.string().max(HARNESS_PROBLEM_DETAIL_MAX_CHARS).optional().describe("Optional evidence: the error text, what you tried, what you expected."),
        path: z.string().max(HARNESS_PROBLEM_PATH_MAX_CHARS).optional().describe("Optional file path or location the problem is about."),
      },
      async (input) => {
        try {
          await reportProblem(input)
          return ok("Problem recorded and shown to the user in the Inbox. Continue with any work that is still possible.")
        } catch (error) {
          return fail(errorMessage(error))
        }
      },
    ),
  ]
}
