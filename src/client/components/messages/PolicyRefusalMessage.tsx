import { ShieldAlert } from "lucide-react"
import type { TranscriptMessageOf } from "../../../shared/types"

interface Props {
  message: TranscriptMessageOf<"policy_refusal">
}

const USAGE_POLICY_URL = "https://www.anthropic.com/legal/aup"

function stripApiErrorPrefix(text: string): string {
  return text.replace(/^API Error:\s*/i, "")
}

export function PolicyRefusalMessage({ message }: Props) {
  const body = stripApiErrorPrefix(message.text)
  return (
    <div className="w-full max-w-[70ch]">
      <div className="space-y-1.5 rounded-[14px] border border-warning/40 bg-warning/10 px-[17px] py-3">
        <div className="flex items-center gap-2 text-13 font-[550] text-warning-text">
          <ShieldAlert aria-hidden strokeWidth={1.7} className="size-4 shrink-0" />
          <span className="min-w-0">Blocked by Usage Policy</span>
        </div>
        <div className="whitespace-pre-wrap break-words text-sm text-foreground">
          {body}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-13 text-muted-foreground">
          <a href={USAGE_POLICY_URL} target="_blank" rel="noreferrer" className="text-footer-text underline-offset-2 hover:underline">
            Usage Policy
          </a>
          {message.requestId && (
            <span>
              Request ID: <code className="text-xs">{message.requestId}</code>
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
