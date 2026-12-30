import { createContext, useContext, type ReactNode } from "react"
import { toPreviewSourceFromAttachment, type PreviewSource } from "#client/components/messages/file-preview/types.ts"
import type { InspectorArtifact } from "#client/lib/inspectorArtifacts.ts"
import { fileNameOfPath, toLocalFileUrl } from "#client/lib/pathUtils.ts"

export interface InspectorReview {
  source: PreviewSource
  path: string | null
  messageId: string | null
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
    path,
    messageId,
  }
}

export function reviewOfArtifact(artifact: InspectorArtifact): InspectorReview | null {
  if (artifact.filePath !== null) return reviewOfLocalFile(artifact.filePath, artifact.messageId)
  if (artifact.attachment === null) return null
  return {
    source: toPreviewSourceFromAttachment(artifact.attachment, "user_attachment"),
    path: artifact.attachment.absolutePath === "" ? null : artifact.attachment.absolutePath,
    messageId: artifact.messageId,
  }
}
