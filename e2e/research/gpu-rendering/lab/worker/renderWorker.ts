import type { WorkerJobs, WorkerReply, WorkerRequest } from "#e2e/research/gpu-rendering/lab/worker/protocol.ts"

export interface JobResult<Kind extends keyof WorkerJobs> {
  output: WorkerJobs[Kind]["output"]
  workMs: number
}

export interface RenderWorker {
  run<Kind extends keyof WorkerJobs>(kind: Kind, input: WorkerJobs[Kind]["input"]): Promise<JobResult<Kind>>
  dispose(): void
}

export function createRenderWorker(): RenderWorker {
  const worker = new Worker(new URL("./render.worker.ts", import.meta.url), { type: "module" })
  const waiting = new Map<number, { resolve: (result: JobResult<never>) => void; reject: (error: Error) => void }>()
  let nextId = 0

  worker.addEventListener("message", ({ data }: MessageEvent<WorkerReply>) => {
    const job = waiting.get(data.id)
    waiting.delete(data.id)
    if ("error" in data) job?.reject(new Error(data.error))
    else job?.resolve({ output: data.output as never, workMs: data.workMs })
  })

  return {
    run(kind, input) {
      const id = (nextId += 1)
      const result = new Promise<JobResult<typeof kind>>((resolve, reject) => waiting.set(id, { resolve, reject }))
      worker.postMessage({ id, kind, input } as WorkerRequest, input instanceof Uint8Array ? [input.buffer] : [])
      return result
    },
    dispose() {
      worker.terminate()
      for (const job of waiting.values()) job.reject(new Error("the render worker was disposed"))
      waiting.clear()
    },
  }
}
