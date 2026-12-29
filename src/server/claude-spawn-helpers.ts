
import type { CanUseTool, PermissionResult } from "@anthropic-ai/claude-agent-sdk"
import { homedir } from "node:os"
import type { HarnessToolRequest } from "#server/harness-types.ts"
import { CLAUDE_ASK_USER_QUESTION_TOOL_NAME, normalizeToolCall } from "#shared/tools.ts"
import { isJsonObject, type JsonObject, type JsonValue } from "#shared/json.ts"
import { toJsonObject } from "#server/json-boundary.ts"
import { installedClaudeExecutable } from "#server/executable.adapter.ts"
import { projectProcessEnv } from "#server/project-process-env.ts"
import type { SdkEndpointEnv } from "#server/sdk-endpoint.ts"
import { claudeCredentialKind } from "#shared/claude-credential.ts"
import { claudeTaskListId } from "#shared/chat-tasks/types.ts"

export const LOOP_BLOCKED_NATIVE_TOOLS: readonly string[] = [
  "Edit",
  "Write",
  "NotebookEdit",
  "Task",
  "Agent",
]

export const LOOP_BLOCKED_TOOL_MESSAGE =
  "is blocked while an autonomous loop is armed. You are the "
  + "orchestrator: delegate the next chunk with delegate_subagent "
  + "(run_in_background: true) and end your turn, or call stop_loop if the "
  + "goal is met. Do not edit files directly."

export interface BuildCanUseToolArgs {
  onToolRequest: (request: HarnessToolRequest) => Promise<JsonValue>
}

export interface PlanDecision {
  confirmed: boolean
  clearContext: boolean
  message: string | undefined
}

export function readPlanDecision(payload: JsonValue | undefined): PlanDecision {
  const record: JsonObject = payload !== undefined && isJsonObject(payload) ? payload : {}
  return {
    confirmed: Boolean(record.confirmed),
    clearContext: Boolean(record.clearContext),
    message: typeof record.message === "string" ? record.message : undefined,
  }
}

function permissionResultFor(
  tool: HarnessToolRequest["tool"],
  payload: JsonValue | undefined,
): PermissionResult {
  const record: JsonObject = payload !== undefined && isJsonObject(payload) ? payload : {}
  if (tool.toolKind === "ask_user_question") {
    const sentQuestions = tool.toolName === CLAUDE_ASK_USER_QUESTION_TOOL_NAME ? tool.rawInput?.questions : undefined
    return {
      behavior: "allow",
      updatedInput: {
        ...(tool.rawInput ?? {}),
        questions: record.questions ?? sentQuestions ?? tool.input.questions,
        answers: record.answers ?? payload,
        ...(record.annotations === undefined ? {} : { annotations: record.annotations }),
      },
    }
  }
  const { confirmed, message } = readPlanDecision(payload)
  if (confirmed) {
    return { behavior: "allow", updatedInput: { ...(tool.rawInput ?? {}), ...record } }
  }
  return {
    behavior: "deny",
    message: message === undefined
      ? "User wants to suggest edits to the plan before approving."
      : `User wants to suggest edits to the plan: ${message}`,
  }
}

export function buildCanUseTool(
  args: BuildCanUseToolArgs,
): (...params: Parameters<CanUseTool>) => Promise<PermissionResult> {
  return async (toolName, input, options) => {
    if (toolName !== "AskUserQuestion" && toolName !== "ExitPlanMode") {
      return { behavior: "allow", updatedInput: input }
    }

    const tool = normalizeToolCall({
      toolName,
      toolId: options.toolUseID,
      input: toJsonObject(input ?? {}),
    })

    if (tool.toolKind !== "ask_user_question" && tool.toolKind !== "exit_plan_mode") {
      return { behavior: "deny", message: "Unsupported tool request" }
    }

    const result = await args.onToolRequest({ tool })

    if (isJsonObject(result) && result.discarded === true) {
      return {
        behavior: "deny",
        message: "The user cancelled this turn before answering.",
      } satisfies PermissionResult
    }

    return permissionResultFor(tool, result)
  }
}

export const ADDITIONAL_DIRECTORY_MEMORY_ENV = "CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD"

export const STARTUP_FAILURE_RESULTS_ENV = "CLAUDE_CODE_STARTUP_FAILURE_RESULTS"

export function withStartupFailureResults(env: NodeJS.ProcessEnv, enabled: boolean): NodeJS.ProcessEnv {
  return enabled ? { ...env, [STARTUP_FAILURE_RESULTS_ENV]: "1" } : env
}

export function withChatTaskList(env: NodeJS.ProcessEnv, chatId: string | undefined): NodeJS.ProcessEnv {
  const { CLAUDE_CODE_TASK_LIST_ID: _inherited, ...rest } = env
  return chatId === undefined ? rest : { ...rest, CLAUDE_CODE_TASK_LIST_ID: claudeTaskListId(chatId) }
}

export function withKannaMemory(env: NodeJS.ProcessEnv, kannaMemoryOn: boolean): NodeJS.ProcessEnv {
  return kannaMemoryOn ? { ...env, CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1" } : env
}

export function withAdditionalDirectoryMemory(
  env: NodeJS.ProcessEnv,
  additionalDirectories: readonly string[] | undefined,
): NodeJS.ProcessEnv {
  if (!additionalDirectories || additionalDirectories.length === 0) return env
  if (env.KANNA_STACK_MEMORY === "disabled") return env
  return { ...env, [ADDITIONAL_DIRECTORY_MEMORY_ENV]: "1" }
}

export const CLAUDE_MODEL_ALIAS_ENV_VARS: readonly string[] = [
  "ANTHROPIC_DEFAULT_FABLE_MODEL",
  "ANTHROPIC_DEFAULT_OPUS_MODEL",
  "ANTHROPIC_DEFAULT_SONNET_MODEL",
  "ANTHROPIC_DEFAULT_HAIKU_MODEL",
  "ANTHROPIC_SMALL_FAST_MODEL",
  "CLAUDE_CODE_SUBAGENT_MODEL",
]

export const CLAUDE_MAX_CONTEXT_TOKENS_ENV = "CLAUDE_CODE_MAX_CONTEXT_TOKENS"

function endpointModelEnv({ aliasModel, contextWindow }: SdkEndpointEnv): NodeJS.ProcessEnv {
  const aliases = aliasModel === null
    ? {}
    : Object.fromEntries(CLAUDE_MODEL_ALIAS_ENV_VARS.map((name) => [name, aliasModel]))
  const window = contextWindow === null ? {} : { [CLAUDE_MAX_CONTEXT_TOKENS_ENV]: String(contextWindow) }
  return { ...aliases, ...window }
}

export function withPoolCredential(env: NodeJS.ProcessEnv, token: string): NodeJS.ProcessEnv {
  const {
    CLAUDE_CODE_OAUTH_TOKEN: _oauth,
    ANTHROPIC_API_KEY: _apiKey,
    ANTHROPIC_AUTH_TOKEN: _authToken,
    ...rest
  } = env
  return claudeCredentialKind(token) === "api-key"
    ? { ...rest, ANTHROPIC_API_KEY: token }
    : { ...rest, CLAUDE_CODE_OAUTH_TOKEN: token }
}

export function buildClaudeEnv(
  baseEnv: NodeJS.ProcessEnv,
  oauthToken: string | null,
  endpoint?: SdkEndpointEnv | null,
  anthropicBaseUrl?: string | null,
): NodeJS.ProcessEnv {
  const { CLAUDECODE: _unused, CLAUDE_CODE_OAUTH_TOKEN: _oauth, ...rest } = projectProcessEnv(baseEnv)
  if (endpoint) {
    return {
      ...rest,
      ANTHROPIC_BASE_URL: endpoint.baseUrl,
      ANTHROPIC_AUTH_TOKEN: endpoint.apiKey,
      ANTHROPIC_API_KEY: "",
      ...endpointModelEnv(endpoint),
    }
  }
  const scoped = anthropicBaseUrl
    ? { ...rest, ANTHROPIC_BASE_URL: anthropicBaseUrl }
    : rest
  if (!oauthToken) {
    return baseEnv.CLAUDE_CODE_OAUTH_TOKEN
      ? { ...scoped, CLAUDE_CODE_OAUTH_TOKEN: baseEnv.CLAUDE_CODE_OAUTH_TOKEN }
      : scoped
  }
  return withPoolCredential(scoped, oauthToken)
}

export function configuredClaudeExecutable(env: NodeJS.ProcessEnv): string | undefined {
  return env.CLAUDE_EXECUTABLE?.replace(/^~(?=\/|$)/, homedir()) || installedClaudeExecutable()
}
