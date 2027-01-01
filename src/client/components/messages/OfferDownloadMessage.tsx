import type { HttpPort } from "#client/ports/httpPort.ts"
import type { ChatAttachment, HydratedOfferDownloadToolCall } from "#shared/types.ts"
import { ProbedFileCard } from "#client/components/messages/ProbedFileCard.tsx"
import { buildLocalFileContentUrl, isAbsoluteFilePath } from "#shared/projectFileUrl.ts"

interface Props {
  message: HydratedOfferDownloadToolCall
  http?: HttpPort
}

function offerContentUrl(message: HydratedOfferDownloadToolCall, recordedUrl: string): string {
  return isAbsoluteFilePath(message.input.path) ? buildLocalFileContentUrl(message.input.path) : recordedUrl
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
    contentUrl: offerContentUrl(message, result.contentUrl),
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
