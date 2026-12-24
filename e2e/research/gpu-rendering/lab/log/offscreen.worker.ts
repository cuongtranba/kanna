import { createRaster, type Raster } from "#e2e/research/gpu-rendering/lab/log/raster.ts"
import type { PainterReply, PainterRequest } from "#e2e/research/gpu-rendering/lab/log/offscreenProtocol.ts"

let raster: Raster | null = null

const reply = (message: PainterReply) => self.postMessage(message)

function handle(request: PainterRequest): void {
  if (request.kind === "start") {
    raster = createRaster(request.canvas)
    void raster.lost.then((reason) => reply({ kind: "lost", reason }))
    reply({ kind: "ready" })
  } else if (request.kind === "paint") {
    raster?.paint(request.frame)
    reply({ kind: "painted" })
  } else raster?.lose()
}

self.addEventListener("message", ({ data }: MessageEvent<PainterRequest>) => {
  try {
    handle(data)
  } catch (error) {
    reply({ kind: "lost", reason: error instanceof Error ? error.message : "the worker painter failed" })
  }
})
