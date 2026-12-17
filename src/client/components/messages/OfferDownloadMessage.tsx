import type { HttpPort } from "#client/ports/httpPort.ts"
import type { ChatAttachment, HydratedOfferDownloadToolCall } from "#shared/types.ts"
import { ProbedFileCard } from "#client/components/messages/ProbedFileCard.tsx"

interface Props {
  message: HydratedOfferDownloadToolCall
  http?: HttpPort
}

export function OfferDownloadMessage({ message, http }: Props) {
  const result = message.result
  if (!result || !result.contentUrl) return null

  const attachment: ChatAttachment = {
    id: `offer-download-${message.toolId}`,
    kind: "file",
    displayName: result.displayName || result.fileName,
    absolutePath: result.relativePath,
    relativePath: result.relativePath,
    contentUrl: result.contentUrl,
    mimeType: result.mimeType ?? "application/octet-stream",
    size: result.size,
  }

  return (
    <ProbedFileCard
      attachment={attachment}
      origin="offer_download"
      testId="offer-download-link"
      previewPolicy="when-previewable"
      http={http}
      downloadName={result.fileName || undefined}
    />
  )
}
