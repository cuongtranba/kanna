import { errorMessage } from "#shared/errors.ts"
import { highlightSource, type HighlightReply, type HighlightRequest } from "#client/lib/highlightSource.ts"

self.addEventListener("message", ({ data }: MessageEvent<HighlightRequest>) => {
  const reply = (message: HighlightReply) => self.postMessage(message)
  highlightSource(data).then(
    (html) => reply({ id: data.id, html }),
    (error) => reply({ id: data.id, error: errorMessage(error) }),
  )
})
