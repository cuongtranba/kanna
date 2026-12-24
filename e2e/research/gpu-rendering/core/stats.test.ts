import { expect, test } from "vite-plus/test"
import { compareTrials, summarizeFrames } from "#e2e/research/gpu-rendering/core/stats.ts"

test("a frame that spans three refreshes counts as two dropped frames, and jitter within half a refresh counts as none", () => {
  const steady = Array.from({ length: 97 }, () => 16.67)
  const summary = summarizeFrames([...steady, 50, 20, 14], 1000 / 60)
  expect(summary.frames).toBe(100)
  expect(summary.dropped).toBe(2)
  expect(summary.droppedShare).toBeCloseTo(2 / 102, 4)
  expect(summary.p50).toBeCloseTo(16.67, 2)
  expect(summary.max).toBe(50)
})

test("percentiles use the nearest rank, so p99 of a hundred values is the ninety-ninth", () => {
  const summary = summarizeFrames(Array.from({ length: 100 }, (_, index) => index + 1), 1000)
  expect([summary.p50, summary.p95, summary.p99]).toEqual([50, 95, 99])
})

test("no frames is reported as no data, never as a perfect score", () => {
  expect(summarizeFrames([], 16.67)).toMatchObject({ frames: 0, p95: null, droppedShare: null })
})

test("a real halving is resolved, and the same noisy distribution is not", () => {
  const baseline = [100, 104, 98, 102, 101, 99, 103, 97]
  const halved = compareTrials(baseline, baseline.map((value) => value / 2))
  expect(halved.ratio).toBeCloseTo(0.5, 1)
  expect(halved.high).toBeLessThan(1)
  expect(halved.resolved).toBe(true)
  const same = compareTrials(baseline, [101, 103, 99, 100, 102, 98, 104, 97])
  expect(same.low).toBeLessThan(1)
  expect(same.high).toBeGreaterThan(1)
  expect(same.resolved).toBe(false)
})
