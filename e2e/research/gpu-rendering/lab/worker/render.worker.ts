import { codeToHtml } from "shiki"
import { renderMessageMarkdown } from "#client/components/lexical/markdown/renderMessage.tsx"
import { parseAnsi } from "#e2e/research/gpu-rendering/core/ansi.ts"
import { toPlainTree } from "#e2e/research/gpu-rendering/lab/worker/elementTree.ts"
import type { WorkerJobs, WorkerReply, WorkerRequest } from "#e2e/research/gpu-rendering/lab/worker/protocol.ts"

async function work(request: WorkerRequest): Promise<WorkerJobs[keyof WorkerJobs]["output"]> {
  switch (request.kind) {
    case "highlight": return await codeToHtml(request.input.source, request.input)
    case "markdown": return toPlainTree(renderMessageMarkdown(request.input))
    case "ansi": return parseAnsi(request.input)
    case "ansiBytes": return parseAnsi(new TextDecoder().decode(request.input))
  }
}

self.addEventListener("message", ({ data }: MessageEvent<WorkerRequest>) => {
  const startedAt = performance.now()
  work(data).then(
    (output): WorkerReply => ({ id: data.id, output, workMs: performance.now() - startedAt }),
    (error): WorkerReply => ({ id: data.id, error: String(error) }),
  ).then((reply) => self.postMessage(reply))
})
