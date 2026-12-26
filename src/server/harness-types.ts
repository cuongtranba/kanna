import type { LiveBlock } from "#shared/live-block.ts"
import type { AccountInfo, AgentProvider, NormalizedToolCall, TranscriptEntry } from "#shared/types.ts"

export type HarnessEvent =
  | { type: "transcript"; entry: TranscriptEntry }
  | { type: "session_token"; sessionToken: string }
  | { type: "rate_limit"; rateLimit: { resetAt: number; tz: string } }
  | { type: "live"; block: LiveBlock | null }
  | { type: "prompt_delivered"; promptId: string }
  | { type: "cli_capabilities"; capabilities: readonly string[] }

export interface HarnessToolRequest {
  tool: NormalizedToolCall & { toolKind: "ask_user_question" | "exit_plan_mode" }
}

export interface HarnessTurn {
  provider: AgentProvider
  stream: AsyncIterable<HarnessEvent>
  getAccountInfo?: () => Promise<AccountInfo | null>
  interrupt: () => Promise<void>
  close: () => void
}

const INTERRUPT_GRACE_MS = 5_000

export async function interruptWithGrace(target: Pick<HarnessTurn, "interrupt">): Promise<void> {
  try {
    await Promise.race([
      target.interrupt(),
      new Promise<void>((resolve) => setTimeout(resolve, INTERRUPT_GRACE_MS)),
    ])
  } catch {
  }
}

export interface ClaudeSessionHandle extends HarnessTurn {
  provider: "claude"
  closed: Promise<void>
  sendPrompt: (content: string) => Promise<void>
  injectPrompt?: (promptId: string, content: string) => boolean
  setModel: (model: string) => Promise<void>
  setEffort?: (effort: string | undefined) => Promise<void>
  setPermissionMode: (planMode: boolean) => Promise<void>
  setMcpBearers?: (oauthBearers: ReadonlyMap<string, string>) => Promise<void>
  pushChannelPrompt?: (text: string) => Promise<void>
}
