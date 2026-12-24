import { afterEach, expect, test } from "vite-plus/test"
import { server } from "vite-plus/test/browser"
import { logLines } from "#e2e/research/gpu-rendering/core/workload.ts"
import { createHost, pictureOf, track, unmountAll } from "#e2e/research/gpu-rendering/lab/log/fixtures.ts"
import { mount, type LogLabBackend } from "#e2e/research/gpu-rendering/lab/log/mountLogLab.ts"
import { createXtermSurface, type XtermBackend } from "#e2e/research/gpu-rendering/lab/log/xterm.ts"
import { createRecorder } from "#e2e/research/gpu-rendering/lab/recorder.ts"

const BACKENDS: readonly LogLabBackend[] = ["dom", "canvas2d", "offscreen", "webgl", "webgpu", "xterm-dom", "xterm-webgl"]
const XTERMS: readonly XtermBackend[] = ["xterm-dom", "xterm-webgl"]
const RUN_MS = 500
const CLOCK_GRAIN_MS = 1
const recorder = createRecorder()

afterEach(unmountAll)

test.each(BACKENDS)("%s runs every scenario over the same data and reports its frames", async (backend) => {
  const host = createHost()
  const lab = track(await mount(host, new URLSearchParams({ backend, lines: "600", seed: "3" }), recorder), host)
  expect(lab.backend()).toBe(server.browser === "firefox" && backend === "webgpu" ? "webgl" : backend)
  for (const scenario of ["append", "scroll", "resize", "idle"] as const) {
    const recording = await lab.run(scenario, { durationMs: RUN_MS, linesPerSecond: 400, pxPerSecond: 2_000 })
    expect(recording.durationMs).toBeGreaterThanOrEqual(RUN_MS - CLOCK_GRAIN_MS)
    expect(recording.frameIntervals.length).toBeGreaterThan(0)
  }
  expect(lab.lines()).toBe(800)
  expect((await pictureOf(host)).ink).toBeGreaterThan(0.02)
  if (backend.endsWith("dom")) expect(lab.bytes()).toBe(0)
  else expect(lab.bytes()).toBeGreaterThan(host.clientWidth * host.clientHeight * 4 - 1)
})

test.each(XTERMS)("%s holds a scrolled reader, follows the tail, and is removed whole", async (backend) => {
  const host = createHost()
  const surface = track(createXtermSurface(host, { backend, scrollback: 5_000 }), host)
  surface.append(logLines(400, 3))
  await surface.settled()
  surface.scrollTo(800)
  await surface.settled()
  const held = surface.scrollTop
  expect(held).toBeGreaterThan(700)
  surface.append(logLines(20, 3, 400))
  await surface.settled()
  expect(surface.scrollTop).toBe(held)
  surface.scrollTo(surface.contentHeight)
  surface.append(logLines(20, 3, 420))
  await surface.settled()
  expect(surface.contentHeight - surface.scrollTop).toBeLessThanOrEqual(host.clientHeight)
  surface.dispose()
  expect(host.childElementCount).toBe(0)
})

test("xterm falls back to its DOM renderer after a WebGL loss that is not restored", async () => {
  const host = createHost()
  const surface = track(createXtermSurface(host, { backend: "xterm-webgl", scrollback: 5_000 }), host)
  surface.append(logLines(400, 3))
  await surface.settled()
  expect(surface.backend).toBe("xterm-webgl")
  const top = surface.scrollTop
  surface.lose()
  await expect.poll(() => surface.backend, { timeout: 10_000 }).toBe("xterm-dom")
  await surface.settled()
  expect(surface.scrollTop).toBe(top)
  expect((await pictureOf(host)).ink).toBeGreaterThan(0.02)
})
