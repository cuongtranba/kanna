
import type { ReactNode } from "react"
import type { HydratedTranscriptMessage } from "#shared/types.ts"
import { toLocalFileUrl } from "#client/lib/pathUtils.ts"
import { TextMessage } from "#client/components/messages/TextMessage.tsx"
import { ThinkingMessage } from "#client/components/messages/ThinkingMessage.tsx"
import { ToolCallMessage } from "#client/components/messages/ToolCallMessage.tsx"
import { ResultMessage } from "#client/components/messages/ResultMessage.tsx"
import { formatByteSize } from "#client/lib/formatByteSize.ts"
import { stripPersistedOutput } from "#shared/persisted-output.ts"

interface SubagentEntryRowProps {
  message: HydratedTranscriptMessage
  localPath: string
  isRunning?: boolean
}

type RawToolResult = NonNullable<Extract<HydratedTranscriptMessage, { kind: "tool" }>["rawResult"]>

function asString(v: RawToolResult): string {
  return typeof v === "string" ? v : JSON.stringify(v, null, 2)
}

export function SubagentEntryRow({ message, localPath, isRunning = false }: SubagentEntryRowProps) {
  if (message.kind === "tool" && message.persisted) {
    const previewBody = stripPersistedOutput(asString(message.rawResult ?? ""))
    return (
      <div className="animate-in fade-in-0 duration-200 space-y-1.5 rounded-[12px] bg-code-bg p-[14px] text-13">
        <div className="font-[550] text-foreground">
          {message.toolName}: output too large ({formatByteSize(message.persisted.originalSize)}) — saved to disk
        </div>
        <pre className="max-h-48 overflow-hidden whitespace-pre-wrap font-mono text-xs text-footer-text">
          {previewBody}
        </pre>
        <a
          href={toLocalFileUrl(message.persisted.filePath)}
          className="wrap-anywhere text-info-text underline-offset-2 hover:underline"
          target="_blank"
          rel="noreferrer"
        >
          View full output ({message.persisted.filePath})
        </a>
      </div>
    )
  }
  let inner: ReactNode
  switch (message.kind) {
    case "assistant_text":
      inner = <TextMessage message={message} />
      break
    case "assistant_thinking":
      inner = <ThinkingMessage message={message} />
      break
    case "tool":
      inner = <ToolCallMessage message={message} isLoading={isRunning} localPath={localPath} />
      break
    case "result":
      inner = <ResultMessage message={message} />
      break
    default:
      return null
  }
  return <div className="animate-in fade-in-0 duration-200">{inner}</div>
}
