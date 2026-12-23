import { useCallback, useRef } from "react"
import { AttachmentFileCard, FileMetaLabel } from "#client/components/messages/AttachmentCard.tsx"
import { describeFile, fetchTextPreview, fileAriaLabel } from "#client/components/messages/attachmentPreview.ts"
import { useViewportFetch } from "#client/components/messages/file-preview/useViewportFetch.ts"
import { attachmentFromPreviewSource, type PreviewSource } from "#client/components/messages/file-preview/types.ts"
import type { JsonValue } from "#shared/json.ts"

function cachedSnippet(value: JsonValue): string | undefined {
  return typeof value === "string" ? value : undefined
}

interface Props {
  source: PreviewSource
  onOpen: () => void
  variant: "compact" | "expanded"
}

export function InlinePreviewCard({ source, onOpen, variant }: Props) {
  const description = describeFile(source)
  const { iconKind, friendlyType, sizeLabel } = description

  if (iconKind === "image") {
    return (
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Preview ${source.displayName}`}
        className="touch-manipulation overflow-hidden rounded-xl border border-border bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <img
          src={source.contentUrl}
          alt={source.altText ?? source.displayName}
          loading="lazy"
          className="max-h-64 w-auto max-w-full object-contain"
        />
      </button>
    )
  }

  if (
    variant === "expanded" &&
    (iconKind === "text" ||
      iconKind === "code" ||
      iconKind === "markdown" ||
      iconKind === "json" ||
      iconKind === "table")
  ) {
    return (
      <SnippetCard source={source} onOpen={onOpen} friendlyType={friendlyType} sizeLabel={sizeLabel} />
    )
  }

  return (
    <AttachmentFileCard
      attachment={attachmentFromPreviewSource(source)}
      onClick={onOpen}
      meta={<FileMetaLabel description={description} />}
      ariaLabel={fileAriaLabel("Preview", source.displayName, description)}
    />
  )
}

const SnippetCard = function SnippetCardImpl({
  source,
  onOpen,
  friendlyType,
  sizeLabel,
}: {
  source: PreviewSource
  onOpen: () => void
  friendlyType: string
  sizeLabel: string | null
}) {
  const ref = useRef<HTMLButtonElement>(null)
  const contentUrl = source.contentUrl
  const fetcher = useCallback(
    async (signal: AbortSignal) => {
      const res = await fetchTextPreview(contentUrl, 4096)
      if (signal.aborted) throw new Error("aborted")
      return res.content.slice(0, 200)
    },
    [contentUrl],
  )
  const result = useViewportFetch<string>({
    ref,
    enabled: true,
    cacheKey: `snippet:${source.id}|${source.contentUrl}|${source.size ?? 0}`,
    fetcher,
    fromCache: cachedSnippet,
  })
  const snippet = result.state === "ready" && typeof result.data === "string" ? result.data : ""
  return (
    <button
      ref={ref}
      type="button"
      onClick={onOpen}
      aria-label={`Preview ${source.displayName}`}
      className="flex w-full max-w-md flex-col items-start gap-1 rounded-xl border border-border bg-background p-3 text-left hover:bg-accent/40"
    >
      <div className="text-sm font-medium text-foreground">{source.displayName}</div>
      <div className="text-xs text-muted-foreground">
        {friendlyType}
        {sizeLabel ? ` · ${sizeLabel}` : ""}
      </div>
      {snippet ? (
        <pre className="line-clamp-3 max-h-16 w-full whitespace-pre-wrap break-words text-xs text-muted-foreground">
          {snippet}
        </pre>
      ) : null}
    </button>
  )
}
