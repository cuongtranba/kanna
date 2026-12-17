import { z } from "zod"
import { renderJsonSchema } from "#shared/commands/index.ts"
import type { JsonValue } from "#shared/json.ts"
import type { DynamicToolSpec } from "#server/codex-app-server-protocol.ts"
import type { KannaToolOutcome } from "#server/codex-dynamic-tool-call.ts"
import { abortSignalOf, fail, ok, type KannaToolFactory, type ToolResult } from "#server/kanna-mcp-tool.ts"
import { CHATGPT_ASK_TOOL, CHATGPT_LIST_MODELS_TOOL } from "#shared/chatgpt/tool-names.ts"
import type { ChatGptAdvisor } from "#server/chatgpt/chatgpt-advisor.ts"
import { isFailure } from "#server/chatgpt/chatgpt-result.ts"

const MAX_PROMPT_CHARS = 100_000
const MAX_MODEL_CHARS = 200

const CHATGPT_ASK_DESCRIPTION =
  "Ask ChatGPT: GPT on the owner's own ChatGPT plan answers one prompt with text. "
  + "Call it whenever the user asks you to use, ask or consult ChatGPT or GPT (to write, draft, translate, review or advise), and for an independent second opinion. "
  + "This is ChatGPT, not Codex: never run the codex CLI or start a Codex chat for a ChatGPT request. "
  + "Stateless: GPT sees only this prompt, so include all the context it needs. "
  + "Do not send secrets, credentials, tokens or private keys. "
  + "The answer is text only: nothing GPT says is executed and GPT has no tools. "
  + "Plan limits are shared with the owner's other ChatGPT apps, so ask sparingly and never retry a usage_limit result. "
  + "Omit model to use the first model ChatGPT lists; chatgpt_list_models shows the choices."
const CHATGPT_LIST_MODELS_DESCRIPTION = "List the GPT models the owner's ChatGPT plan offers for chatgpt_ask (slug and display name)."

const askShape = {
  prompt: z.string().min(1).max(MAX_PROMPT_CHARS).describe("The full question, with all context GPT needs. No secrets."),
  model: z.string().max(MAX_MODEL_CHARS).optional().describe("A model slug from chatgpt_list_models. Defaults to the first listed model."),
}
const askSchema = z.object(askShape)
const listModelsShape = {}
const listModelsSchema = z.object(listModelsShape)

type AskInput = z.output<typeof askSchema>

export interface ChatGptCodexTools {
  readonly specs: readonly DynamicToolSpec[]
  call(tool: string, args: JsonValue): Promise<KannaToolOutcome | null>
}

function outcomeOf(result: { status: string }): KannaToolOutcome {
  return { text: JSON.stringify(result), isError: isFailure(result) }
}

function toToolResult(outcome: KannaToolOutcome): ToolResult {
  return outcome.isError ? fail(outcome.text) : ok(outcome.text)
}

async function runAsk(advisor: ChatGptAdvisor, input: AskInput, signal: AbortSignal | undefined): Promise<KannaToolOutcome> {
  return outcomeOf(await advisor.ask(input, signal))
}

async function runListModels(advisor: ChatGptAdvisor, signal: AbortSignal | undefined): Promise<KannaToolOutcome> {
  return outcomeOf(await advisor.listModels(signal))
}

export function buildChatGptToolList<TTool>(advisor: ChatGptAdvisor | undefined, tool: KannaToolFactory<TTool>): TTool[] {
  if (advisor === undefined || !advisor.toolsVisible()) return []
  return [
    tool(CHATGPT_ASK_TOOL, CHATGPT_ASK_DESCRIPTION, askShape, async (input, extra) =>
      toToolResult(await runAsk(advisor, input, abortSignalOf(extra))),
    ),
    tool(CHATGPT_LIST_MODELS_TOOL, CHATGPT_LIST_MODELS_DESCRIPTION, listModelsShape, async (_input, extra) =>
      toToolResult(await runListModels(advisor, abortSignalOf(extra))),
    ),
  ]
}

const CHATGPT_TOOL_SPECS: readonly DynamicToolSpec[] = [
  { type: "function", name: CHATGPT_ASK_TOOL, description: CHATGPT_ASK_DESCRIPTION, inputSchema: renderJsonSchema(askSchema, "input") },
  {
    type: "function",
    name: CHATGPT_LIST_MODELS_TOOL,
    description: CHATGPT_LIST_MODELS_DESCRIPTION,
    inputSchema: renderJsonSchema(listModelsSchema, "input"),
  },
]

export function createChatGptCodexTools(advisor: ChatGptAdvisor): ChatGptCodexTools {
  return {
    get specs() {
      return advisor.toolsVisible() ? CHATGPT_TOOL_SPECS : []
    },
    async call(tool, args) {
      if (tool === CHATGPT_ASK_TOOL) {
        const parsed = askSchema.safeParse(args)
        if (!parsed.success) return { text: `Invalid arguments: ${z.prettifyError(parsed.error)}`, isError: true }
        return runAsk(advisor, parsed.data, undefined)
      }
      if (tool !== CHATGPT_LIST_MODELS_TOOL) return null
      const parsed = listModelsSchema.safeParse(args)
      if (!parsed.success) return { text: `Invalid arguments: ${z.prettifyError(parsed.error)}`, isError: true }
      return runListModels(advisor, undefined)
    },
  }
}
