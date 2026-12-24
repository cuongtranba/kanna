import { createLatestWins } from "#e2e/research/gpu-rendering/core/latestWins.ts"
import type { PainterReply, PainterRequest } from "#e2e/research/gpu-rendering/lab/log/offscreenProtocol.ts"
import type { Frame, Painter } from "#e2e/research/gpu-rendering/lab/log/painter.ts"
import { BYTES_PER_PIXEL, createStageCanvas } from "#e2e/research/gpu-rendering/lab/log/stageCanvas.ts"

const LANE = "frame"

export async function createOffscreenPainter(stage: HTMLElement): Promise<Painter> {
  const canvas = createStageCanvas(stage)
  const surface = canvas.element.transferControlToOffscreen()
  const worker = new Worker(new URL("./offscreen.worker.ts", import.meta.url), { type: "module" })
  const post = (request: PainterRequest, transfer: Transferable[] = []) => worker.postMessage(request, transfer)

  let onReply = (_: PainterReply) => {}
  const next = () => new Promise<PainterReply>((resolve) => { onReply = resolve })
  const lost = new Promise<string>((resolve) => {
    worker.addEventListener("error", (event) => resolve(event.message || "the painter worker failed"))
    worker.addEventListener("message", ({ data }: MessageEvent<PainterReply>) => {
      if (data.kind === "lost") resolve(data.reason)
      else onReply(data)
    })
  })

  const ready = next()
  post({ kind: "start", canvas: surface }, [surface])
  const failure = await Promise.race([ready.then(() => null), lost])
  if (failure !== null) {
    worker.terminate()
    canvas.remove()
    throw new Error(failure)
  }

  let latest: Frame | null = null
  let shown: Frame | null = null
  const waiting: (() => void)[] = []
  const settle = () => waiting.splice(0).forEach((resolve) => resolve())

  const lane = createLatestWins((frame: Frame) => {
    const painted = next()
    post({ kind: "paint", frame })
    return painted
  }, (_, frame) => {
    if (shown?.viewport !== frame.viewport) canvas.fit(frame.viewport)
    shown = frame
    if (frame === latest) settle()
  })

  return {
    paint(frame) {
      latest = frame
      lane.submit(LANE, frame)
    },
    async drained() {
      if (shown === latest) return
      await Promise.race([lost, new Promise<void>((resolve) => { waiting.push(resolve) })])
      await new Promise(requestAnimationFrame)
    },
    lost,
    lose: () => post({ kind: "lose" }),
    bytes: () => shown ? shown.viewport.width * shown.viewport.height * BYTES_PER_PIXEL : 0,
    dispose() {
      lane.release(LANE)
      worker.terminate()
      canvas.remove()
      settle()
    },
  }
}
