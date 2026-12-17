import { fileNameOfPath } from "#client/lib/pathUtils.ts"
import { InlinePreviewCard } from "#client/components/messages/file-preview/InlinePreviewCard.tsx"
import { FilePreviewSheet } from "#client/components/messages/file-preview/FilePreviewSheet.tsx"
import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"
import { createToggleStore } from "#client/lib/createToggleStore.ts"

const ImageViewMessageStore = createToggleStore("ImageViewMessage")

interface Props {
  toolId: string
  path: string
  contentUrl: string
  mimeType: string
}

function ImageViewMessageInner({ toolId, path, contentUrl, mimeType }: Props) {
  const open = ImageViewMessageStore.useScopedStore((s) => s.value)
  const setOpen = ImageViewMessageStore.useScopedStore((s) => s.set)
  const fileName = fileNameOfPath(path)

  if (!contentUrl) {
    return (
      <div className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-sm text-muted-foreground">
        {path}
      </div>
    )
  }

  const source: PreviewSource = {
    id: `image-view-${toolId}`,
    contentUrl,
    displayName: fileName,
    fileName,
    relativePath: path,
    mimeType,
    origin: "image_view",
  }

  return (
    <figure className="flex flex-col gap-2" data-testid="image-view">
      <InlinePreviewCard source={source} onOpen={() => setOpen(true)} variant="expanded" />
      <FilePreviewSheet source={open ? source : null} open={open} onOpenChange={setOpen} />
    </figure>
  )
}

export function ImageViewMessage(props: Props) {
  return (
    <ImageViewMessageStore.Provider init={false}>
      <ImageViewMessageInner {...props} />
    </ImageViewMessageStore.Provider>
  )
}
