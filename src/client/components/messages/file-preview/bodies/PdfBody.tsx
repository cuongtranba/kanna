import { ExternalLink, FileText } from "lucide-react"
import { buttonVariants } from "#client/components/ui/button.tsx"
import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"

function FrameBody({ source, sandboxed }: { source: PreviewSource; sandboxed: boolean }) {
  return (
    <>
      <iframe
        src={source.contentUrl}
        title={source.displayName}
        sandbox={sandboxed ? "" : undefined}
        className="hidden h-full w-full bg-background md:block"
      />
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center md:hidden">
        <FileText className="h-10 w-10 text-muted-foreground" aria-hidden />
        <p className="max-w-full break-words text-sm font-medium text-foreground">{source.displayName}</p>
        <p className="max-w-[32ch] text-13 text-muted-foreground">
          This file opens in your browser's own viewer on a small screen.
        </p>
        <a
          href={source.contentUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ variant: "outline" })}
        >
          <ExternalLink className="h-4 w-4" aria-hidden />
          Open externally
        </a>
      </div>
    </>
  )
}

export function PdfBody({ source }: { source: PreviewSource }) {
  return <FrameBody source={source} sandboxed={false} />
}

export function UnknownFileBody({ source }: { source: PreviewSource }) {
  return <FrameBody source={source} sandboxed />
}
