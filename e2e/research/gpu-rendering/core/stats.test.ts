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

test("a variant counts as separated only when every one of its trials falls outside the baseline's trials", () => {
  const baseline = [100, 104, 98, 102, 101]
  expect(compareTrials(baseline, baseline.map((value) => value / 2))).toEqual({ ratio: 0.5, low: 49 / 101, high: 52 / 101, separated: true })
  expect(compareTrials(baseline, [90, 91, 92, 93, 99]).separated).toBe(false)
})

test("too few trials never count as separated, however far apart they are", () => {
  expect(compareTrials([100, 101, 102], [10, 11, 12]).separated).toBe(false)
  expect(compareTrials([100], [10])).toMatchObject({ ratio: 0.1, separated: false })
})

