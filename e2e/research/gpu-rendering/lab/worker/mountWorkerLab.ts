import { codeToHtml } from "shiki"
import { renderMessageMarkdown } from "#client/components/lexical/markdown/renderMessage.tsx"
import { parseAnsi, toAnsi } from "#e2e/research/gpu-rendering/core/ansi.ts"
import { createReplay } from "#e2e/research/gpu-rendering/core/replay.ts"
import { logLines, streamMarkdown } from "#e2e/research/gpu-rendering/core/workload.ts"
import type { Recorder } from "#e2e/research/gpu-rendering/lab/recorder.ts"
import { fromPlainTree } from "#e2e/research/gpu-rendering/lab/worker/elementTree.ts"
import { createRenderWorker } from "#e2e/research/gpu-rendering/lab/worker/renderWorker.ts"

const THEME = "github-light"
const SNAPSHOT_MS = 100

export type Task = "highlight" | "markdown" | "log"
export type Place = "main" | "worker" | "worker-transfer"
export type Policy = "every" | "latest"

export interface TaskSample {
  mainMs: number
  roundTripMs: number
  workMs: number
}

export interface PressureResult {
  submitted: number
  delivered: number
  maxPending: number
  staleness: number[]
}

function codeOf(chars: number, seed: number): string {
  return streamMarkdown("code", chars, seed).split("\n").filter((line) => !line.startsWith("```")).join("\n").slice(0, chars)
}

export async function mount(_root: HTMLElement, _params: URLSearchParams, recorder: Recorder) {
  const worker = createRenderWorker()

  async function onMain(work: () => object | string | null | Promise<string>): Promise<TaskSample> {
    const startedAt = performance.now()
    await work()
    const elapsed = performance.now() - startedAt
    return { mainMs: elapsed, roundTripMs: elapsed, workMs: elapsed }
  }

  async function offMain<Output>(post: () => Promise<{ output: Output; workMs: number }>, use: (output: Output) => object | string | null): Promise<TaskSample> {
    const startedAt = performance.now()
    const reply = post()
    const postedAt = performance.now()
    const { output, workMs } = await reply
    const receivedAt = performance.now()
    use(output)
    const usedAt = performance.now()
    return { mainMs: postedAt - startedAt + usedAt - receivedAt, roundTripMs: usedAt - startedAt, workMs }
  }

  const TASKS: Record<Task, (chars: number, seed: number) => Record<Place, () => Promise<TaskSample>>> = {
    highlight(chars, seed) {
      const input = { source: codeOf(chars, seed), lang: "typescript", theme: THEME } as const
      const place = () => offMain(() => worker.run("highlight", input), (html) => html)
      return { main: () => onMain(() => codeToHtml(input.source, input)), worker: place, "worker-transfer": place }
    },
    markdown(chars, seed) {
      const text = streamMarkdown("mixed", chars, seed)
      const place = () => offMain(() => worker.run("markdown", text), (tree) => Object(fromPlainTree(tree)))
      return { main: () => onMain(() => Object(renderMessageMarkdown(text))), worker: place, "worker-transfer": place }
    },
    log(chars, seed) {
      const text = toAnsi(logLines(Math.ceil(chars / 100), seed))
      return {
        main: () => onMain(() => parseAnsi(text)),
        worker: () => offMain(() => worker.run("ansi", text), (lines) => lines),
        "worker-transfer": () => {
          const bytes = new TextEncoder().encode(text)
          return offMain(() => worker.run("ansiBytes", bytes), (lines) => lines)
        },
      }
    },
  }

  return {
    recorder,
    async sample(task: Task, place: Place, chars: number, repeats: number): Promise<TaskSample[]> {
      const warm = TASKS[task](chars, 0)[place]
      for (let run = 0; run < 3; run += 1) await warm()
      const samples: TaskSample[] = []
      for (let run = 0; run < repeats; run += 1) {
        const once = TASKS[task](chars, run + 1)[place]
        await new Promise(requestAnimationFrame)
        samples.push(await once())
      }
      return samples
    },
    async pressure(policy: Policy, streams: number, tokensPerSecond: number, durationMs: number): Promise<PressureResult> {
      const replays = Array.from({ length: streams }, (_, lane) => createReplay(codeOf(24_000, lane), tokensPerSecond))
      const inFlight = replays.map(() => false)
      const waiting = new Map<number, { source: string; at: number }>()
      const result: PressureResult = { submitted: 0, delivered: 0, maxPending: 0, staleness: [] }
      let pending = 0
      const send = (lane: number, source: string, at: number) => {
        pending += 1
        inFlight[lane] = true
        result.maxPending = Math.max(result.maxPending, pending)
        void worker.run("highlight", { source, lang: "typescript", theme: THEME }).then(() => {
          pending -= 1
          inFlight[lane] = false
          result.delivered += 1
          result.staleness.push(performance.now() - at)
          const next = waiting.get(lane)
          waiting.delete(lane)
          if (next) send(lane, next.source, next.at)
        })
      }
      await worker.run("highlight", { source: "const a = 1", lang: "typescript", theme: THEME })
      const startedAt = performance.now()
      while (performance.now() - startedAt < durationMs) {
        const now = performance.now()
        replays.forEach((replay, lane) => {
          const source = replay.textAt(now - startedAt)
          if (source === "") return
          result.submitted += 1
          if (policy === "latest" && inFlight[lane]) waiting.set(lane, { source, at: now })
          else send(lane, source, now)
        })
        await new Promise((resolve) => setTimeout(resolve, SNAPSHOT_MS))
      }
      while (pending > 0) await new Promise((resolve) => setTimeout(resolve, SNAPSHOT_MS))
      return result
    },
  }
}

export type WorkerLabHandle = Awaited<ReturnType<typeof mount>>
