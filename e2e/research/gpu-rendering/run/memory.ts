import { join } from "node:path"
import type { CDPSession } from "@playwright/test"
import { openLab } from "#e2e/research/gpu-rendering/run/lab.ts"

interface Allocator { attrs: { size?: { value: string } } }
interface DumpEvent { ph: string; pid: number; args: { dumps?: { allocators?: Record<string, Allocator>; process_totals?: { private_footprint_bytes?: string } } } }

const ROOTS = ["cc/tile_memory", "gpu/shared_images", "gpu/gl", "gpu/dawn", "skia/gpu_resources", "blink_gc", "partition_alloc", "v8", "malloc"]
const MB = 1_048_576

async function dump(session: CDPSession): Promise<Record<string, number>> {
  const events: DumpEvent[] = []
  session.on("Tracing.dataCollected", ({ value }) => { events.push(...(value as object[] as DumpEvent[])) })
  await session.send("Tracing.start", { transferMode: "ReportEvents", traceConfig: { includedCategories: ["disabled-by-default-memory-infra"], excludedCategories: ["*"] } })
  await session.send("Tracing.requestMemoryDump", { deterministic: true, levelOfDetail: "detailed" })
  const complete = new Promise((resolve) => session.once("Tracing.tracingComplete", resolve))
  await session.send("Tracing.end")
  await complete
  const totals: Record<string, number> = {}
  for (const { args } of events) {
    for (const [name, allocator] of Object.entries(args.dumps?.allocators ?? {})) {
      const root = ROOTS.find((candidate) => name === candidate || (name.startsWith(`${candidate}/`) && name.split("/").length === candidate.split("/").length + 1))
      if (!root || name === root) continue
      totals[root] = (totals[root] ?? 0) + Number.parseInt(allocator.attrs.size?.value ?? "0", 16) / MB
    }
  }
  return totals
}

const conditions = [
  ...["baseline", "contain", "content-visibility", "promote", "worker-set"].map((variant) => ({ surface: "chat", variant, messages: 1_000 })),
  { surface: "chat", variant: "baseline", messages: 1_000, background: 8 },
  { surface: "chat", variant: "baseline", messages: 100_000 },
  ...["dom", "canvas2d", "offscreen", "webgl", "webgpu", "xterm-dom", "xterm-webgl"].map((backend) => ({ surface: "log", backend, lines: 10_000 })),
]
const rows: object[] = []
for (const query of conditions) {
  const lab = await openLab({ engine: "chromium", headed: true, viewport: { width: 1440, height: 900 }, dpr: 2, windowPosition: "2600,100", patienceMs: 0 })
  await lab.open(query)
  await lab.page.waitForTimeout(3_000)
  const browser = lab.page.context().browser()
  if (!browser) throw new Error("no browser session")
  const row = { query, megabytes: await dump(await browser.newBrowserCDPSession()) }
  console.log(JSON.stringify(row))
  rows.push(row)
  await lab.close()
}
await Bun.write(join(import.meta.dirname, "..", "results", "memory.json"), `${JSON.stringify(rows, null, 1)}\n`)
