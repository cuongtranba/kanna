import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"

export function ImageBody({ source }: { source: PreviewSource }) {
  return (
    <div className="flex h-full items-center justify-center overflow-auto p-3">
      <img
        src={source.contentUrl}
        alt={source.altText ?? source.displayName}
        className="max-h-full w-auto max-w-full rounded-xl object-contain"
        style={{ touchAction: "pinch-zoom" }}
      />
    </div>
  )
}
