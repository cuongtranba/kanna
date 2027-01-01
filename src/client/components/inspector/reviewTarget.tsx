import { createContext, useContext, type ReactNode } from "react"
import { toPreviewSourceFromAttachment, type PreviewSource } from "#client/components/messages/file-preview/types.ts"
import type { FileEdit } from "#client/lib/editDiff.ts"
import type { InspectorArtifact } from "#client/lib/inspectorArtifacts.ts"
import { fileNameOfPath, toLocalFileUrl } from "#client/lib/pathUtils.ts"
import { readImageDataUrl, readImageMimeType, readResultImages } from "#client/lib/toolPresentation.ts"
import type { HydratedToolCall, HydratedTranscriptMessage } from "#shared/types.ts"

export interface InspectorReview {
  source: PreviewSource
  transcriptCopy: PreviewSource | null
  path: string | null
  messageId: string | null
  edit: FileEdit | null
}

export type InspectorReviewHandler = (review: InspectorReview) => void

const InspectorReviewContext = createContext<InspectorReviewHandler | null>(null)

export function InspectorReviewProvider({ children, onReview }: { children: ReactNode; onReview: InspectorReviewHandler | null }) {
  return <InspectorReviewContext.Provider value={onReview}>{children}</InspectorReviewContext.Provider>
}

export function useInspectorReview(): InspectorReviewHandler | null {
  return useContext(InspectorReviewContext)
}

const UNPROBED_MIME_TYPE = "application/octet-stream"

export function reviewOfLocalFile(path: string, messageId: string | null = null): InspectorReview {
  const contentUrl = toLocalFileUrl(path)
  const fileName = fileNameOfPath(path)
  return {
    source: {
      id: `local-file-${contentUrl}`,
      contentUrl,
      displayName: fileName,
      fileName,
      relativePath: path,
      mimeType: UNPROBED_MIME_TYPE,
      origin: "local_file_link",
    },
    transcriptCopy: null,
    path,
    messageId,
    edit: null,
  }
}

const LONE_SURROGATE = /[\uD800-\uDFFF]/gu

function withWrittenContent(review: InspectorReview, messageId: string, content: string): InspectorReview {
  return {
    ...review,
    transcriptCopy: {
      ...review.source,
      id: `transcript-copy-${messageId}`,
      contentUrl: `data:text/plain;charset=utf-8,${encodeURIComponent(content.replace(LONE_SURROGATE, "\uFFFD"))}`,
      mimeType: "text/plain",
    },
  }
}

export function reviewOfToolFile(tool: HydratedToolCall, path: string): InspectorReview {
  const located = reviewOfLocalFile(path, tool.id)
  if (tool.toolKind === "write_file") return withWrittenContent(located, tool.id, tool.input.content)
  const review = tool.toolKind === "edit_file" ? { ...located, edit: { oldString: tool.input.oldString, newString: tool.input.newString } } : located
  const [image] = readResultImages(tool)
  if (image === undefined) return review
  return {
    ...review,
    transcriptCopy: {
      ...review.source,
      id: `transcript-copy-${tool.id}`,
      contentUrl: readImageDataUrl(image),
      mimeType: readImageMimeType(image),
    },
  }
}

export function reviewOfArtifact(artifact: InspectorArtifact): InspectorReview | null {
  if (artifact.filePath !== null) {
    const located = reviewOfLocalFile(artifact.filePath, artifact.messageId)
    return artifact.writtenContent === null ? located : withWrittenContent(located, artifact.messageId, artifact.writtenContent)
  }
  if (artifact.attachment === null) return null
  return {
    source: toPreviewSourceFromAttachment(artifact.attachment, "user_attachment"),
    transcriptCopy: null,
    path: artifact.attachment.absolutePath === "" ? null : artifact.attachment.absolutePath,
    messageId: artifact.messageId,
    edit: null,
  }
}

export function editReviewsOfFile(messages: readonly HydratedTranscriptMessage[], path: string): InspectorReview[] {
  return messages.flatMap((message) => message.kind === "tool" && message.toolKind === "edit_file" && message.input.filePath === path
    ? [reviewOfToolFile(message, path)]
    : [])
}
