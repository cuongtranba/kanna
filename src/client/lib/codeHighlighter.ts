import { LOG_PREFIX } from "#shared/branding.ts"
import { onRejected, toError } from "#shared/errors.ts"
import { log } from "#shared/log.ts"
import { highlightSource, type HighlightInput, type HighlightReply, type HighlightRequest } from "#client/lib/highlightSource.ts"

export type HighlightWorker = Pick<Worker, "addEventListener" | "postMessage" | "terminate">

type Highlight = (input: HighlightInput) => Promise<string>
type Deliver = (input: HighlightInput, html: string) => void

export interface CodeHighlighter {
  highlight(input: HighlightInput, deliver: Deliver): void
  release(deliver: Deliver): void
}

interface Lane {
  next: HighlightInput | null
  isBusy: boolean
}

interface Job {
  resolve: (html: string) => void
  reject: (error: Error) => void
}

function highlightInWorker(worker: HighlightWorker): Highlight {
  const jobs = new Map<number, Job>()
  let ended: Error | null = null
  let lastId = 0

  const end = (reason: string) => {
    ended ??= new Error(reason)
    worker.terminate()
    for (const job of jobs.values()) job.reject(ended)
    jobs.clear()
  }
  worker.addEventListener("message", ({ data }: MessageEvent<HighlightReply>) => {
    if ("error" in data) {
      end(data.error)
      return
    }
    jobs.get(data.id)?.resolve(data.html)
    jobs.delete(data.id)
  })
  worker.addEventListener("error", () => end("the worker stopped"))
  worker.addEventListener("messageerror", () => end("the worker sent an unreadable reply"))

  return (input) => new Promise((resolve, reject) => {
    if (ended !== null) {
      reject(ended)
      return
    }
    lastId += 1
    jobs.set(lastId, { resolve, reject })
    worker.postMessage({ ...input, id: lastId } satisfies HighlightRequest)
  })
}

export function createCodeHighlighter(startWorker: () => HighlightWorker): CodeHighlighter {
  const lanes = new Map<Deliver, Lane>()
  let highlight: Highlight | null = null

  const fallBack = (error: Error) => {
    if (highlight === highlightSource) return
    highlight = highlightSource
    log.warn(LOG_PREFIX, "highlight worker unavailable; highlighting on the main thread", error)
  }
  const run: Highlight = async (input) => {
    try {
      highlight ??= highlightInWorker(startWorker())
      return await highlight(input)
    } catch (error) {
      fallBack(toError(error))
      return highlightSource(input)
    }
  }

  const pump = (deliver: Deliver, lane: Lane) => {
    const input = lane.next
    if (lane.isBusy || input === null) return
    lane.next = null
    lane.isBusy = true
    const settle = () => {
      lane.isBusy = false
      pump(deliver, lane)
    }
    run(input).then((html) => {
      if (lanes.get(deliver) === lane) deliver(input, html)
      settle()
    }, onRejected((error) => {
      log.warn(LOG_PREFIX, "code cannot be highlighted; showing it plain", error)
      settle()
    }))
  }

  return {
    highlight(input, deliver) {
      const lane = lanes.get(deliver) ?? { next: null, isBusy: false }
      lanes.set(deliver, lane)
      lane.next = input
      pump(deliver, lane)
    },
    release(deliver) {
      const lane = lanes.get(deliver)
      if (lane) lane.next = null
      lanes.delete(deliver)
    },
  }
}

export const sharedCodeHighlighter = createCodeHighlighter(
  () => new Worker(new URL("./highlightSource.worker.ts", import.meta.url), { type: "module" }),
)
