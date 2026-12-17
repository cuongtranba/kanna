import { AlertTriangle } from "lucide-react"
import {
  claudeApiErrorLinksStatusPage,
  describeClaudeApiError,
  type ClaudeApiErrorDescription,
} from "../../../shared/claude-api-error-classification"
import type { TranscriptMessageOf } from "../../../shared/types"

interface Props {
  message: TranscriptMessageOf<"api_error">
}

const STATUS_PAGE_URL = "https://status.claude.com"

function describeStatus(status: number): string {
  if (status === 429) return "Rate Limited"
  if (status === 500) return "Internal Server Error"
  if (status === 502) return "Bad Gateway"
  if (status === 503) return "Service Unavailable"
  if (status === 529) return "Overloaded"
  if (status >= 500) return "Server Error"
  if (status >= 400) return "API Error"
  return "API Error"
}

function statusLabel(status: number): string {
  return status > 0 ? `${status} ${describeStatus(status)}` : "API Error"
}

function DescribedErrorBody({ description, rawText }: { description: ClaudeApiErrorDescription; rawText: string }) {
  return (
    <>
      <div className="space-y-1 break-words text-sm text-foreground">
        <p>{description.explanation}</p>
        <p>{description.remedy}</p>
      </div>
      <div className="whitespace-pre-wrap break-words text-13 text-muted-foreground">
        {rawText}
      </div>
    </>
  )
}

export function ApiErrorMessage({ message }: Props) {
  const description = describeClaudeApiError(message.apiErrorReason)
  const label = description?.headline ?? statusLabel(message.status)
  const linksStatusPage = claudeApiErrorLinksStatusPage(message.status)
  return (
    <div className="w-full max-w-[70ch]">
      <div className="space-y-1.5 rounded-[14px] border border-destructive/20 bg-destructive/5 px-[17px] py-3">
        <div className="flex items-center gap-2 text-13 font-[550] text-destructive-text">
          <AlertTriangle aria-hidden strokeWidth={1.7} className="size-4 shrink-0" />
          <span className="min-w-0 break-words">{label}</span>
        </div>
        {description ? (
          <DescribedErrorBody description={description} rawText={message.text} />
        ) : (
          <div className="whitespace-pre-wrap break-words text-sm text-foreground">
            {message.text}
          </div>
        )}
        {(message.requestId || linksStatusPage) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-13 text-muted-foreground">
            {linksStatusPage && (
              <a href={STATUS_PAGE_URL} target="_blank" rel="noreferrer" className="text-footer-text underline-offset-2 hover:underline">
                Check status
              </a>
            )}
            {message.requestId && (
              <span>
                Request ID: <code className="text-xs">{message.requestId}</code>
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
