const REST_MS = 25
const SPIN_MS = 2.5

setInterval(() => {
  const startedAt = performance.now()
  const before = process.threadCpuUsage()
  while (performance.now() - startedAt < SPIN_MS) continue
  const { user, system } = process.threadCpuUsage(before)
  postMessage({ at: performance.timeOrigin + startedAt, wallMs: performance.now() - startedAt, cpuMs: (user + system) / 1_000 })
}, REST_MS)
