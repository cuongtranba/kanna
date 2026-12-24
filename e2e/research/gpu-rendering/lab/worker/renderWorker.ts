import type { WorkerJobs, WorkerReply, WorkerRequest } from "#e2e/research/gpu-rendering/lab/worker/protocol.ts"

export interface JobResult<Kind extends keyof WorkerJobs> {
  output: WorkerJobs[Kind]["output"]
  workMs: number
}

export interface RenderWorker {
  run<Kind extends keyof WorkerJobs>(kind: Kind, input: WorkerJobs[Kind]["input"]): Promise<JobResult<Kind>>
  dispose(): void
}

const startShippedWorker = () => new Worker(new URL("./render.worker.ts", import.meta.url), { type: "module" })

export function createRenderWorker(start: () => Worker = startShippedWorker): RenderWorker {
  const worker = start()
  let ended: Error | null = null
  const waiting = new Map<number, { resolve: (result: JobResult<never>) => void; reject: (error: Error) => void }>()
  let nextId = 0

  worker.addEventListener("message", ({ data }: MessageEvent<WorkerReply>) => {
    const job = waiting.get(data.id)
    waiting.delete(data.id)
    if ("error" in data) job?.reject(new Error(data.error))
    else job?.resolve({ output: data.output as never, workMs: data.workMs })
  })

  const end = (reason: Error) => {
    ended ??= reason
    worker.terminate()
    for (const job of waiting.values()) job.reject(ended)
    waiting.clear()
  }
  worker.addEventListener("error", ({ message }) => end(new Error(`the render worker failed: ${message}`)))
  worker.addEventListener("messageerror", () => end(new Error("the render worker sent a reply that cannot be read")))

  return {
    run(kind, input) {
      if (ended) return Promise.reject(ended)
      const id = (nextId += 1)
      const result = new Promise<JobResult<typeof kind>>((resolve, reject) => waiting.set(id, { resolve, reject }))
      worker.postMessage({ id, kind, input } as WorkerRequest, input instanceof Uint8Array ? [input.buffer] : [])
      return result
    },
    dispose: () => end(new Error("the render worker was disposed")),
  }
}
