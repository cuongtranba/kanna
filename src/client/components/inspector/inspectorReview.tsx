import { createContext, useContext, type ReactNode } from "react"
import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"
import { fileNameOfPath, toLocalFileUrl } from "#client/lib/pathUtils.ts"

export type InspectorReviewHandler = (source: PreviewSource) => void

const InspectorReviewContext = createContext<InspectorReviewHandler | null>(null)

export function InspectorReviewProvider({ children, onReview }: { children: ReactNode; onReview: InspectorReviewHandler | null }) {
  return <InspectorReviewContext.Provider value={onReview}>{children}</InspectorReviewContext.Provider>
}

export function useInspectorReview(): InspectorReviewHandler | null {
  return useContext(InspectorReviewContext)
}

const UNPROBED_MIME_TYPE = "application/octet-stream"

export function reviewSourceOfLocalFile(path: string, displayName: string = fileNameOfPath(path)): PreviewSource {
  const contentUrl = toLocalFileUrl(path)
  return {
    id: `local-file-${contentUrl}`,
    contentUrl,
    displayName,
    fileName: fileNameOfPath(path),
    relativePath: path,
    mimeType: UNPROBED_MIME_TYPE,
    origin: "local_file_link",
  }
}
