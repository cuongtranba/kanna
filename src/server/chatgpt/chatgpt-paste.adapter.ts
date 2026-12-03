import { createInterface } from "node:readline"
import process from "node:process"

export async function* readStdinLines(signal: AbortSignal): AsyncGenerator<string> {
  if (process.stdin.isTTY !== true || signal.aborted) return
  const lines = createInterface({ input: process.stdin })
  const stop = () => lines.close()
  signal.addEventListener("abort", stop, { once: true })
  try {
    for await (const line of lines) yield line
  } finally {
    signal.removeEventListener("abort", stop)
    lines.close()
    process.stdin.pause()
  }
}
