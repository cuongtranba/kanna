import { expect, test } from "vite-plus/test"
import { createLatestWins } from "#e2e/research/gpu-rendering/core/latestWins.ts"

function heldWork() {
  const waiting: { input: string; finish: () => void }[] = []
  const run = (input: string) => new Promise<string>((resolve) => {
    waiting.push({ input, finish: () => resolve(input.toUpperCase()) })
  })
  const finishNext = async () => {
    waiting.shift()?.finish()
    await Promise.resolve()
    await Promise.resolve()
  }
  return { run, finishNext, started: () => waiting.map((work) => work.input) }
}

test("a slow worker skips the snapshots it fell behind on and still delivers the newest", async () => {
  const work = heldWork()
  const delivered: string[] = []
  const channel = createLatestWins(work.run, (key, _input, output) => delivered.push(key + output))
  for (const snapshot of ["a", "ab", "abc", "abcd"]) channel.submit("chat:", snapshot)
  expect(work.started()).toEqual(["a"])
  await work.finishNext()
  expect(work.started()).toEqual(["abcd"])
  await work.finishNext()
  expect(delivered).toEqual(["chat:A", "chat:ABCD"])
})

test("a released stream delivers nothing, even for work already running", async () => {
  const work = heldWork()
  const delivered: string[] = []
  const channel = createLatestWins(work.run, (_key, _input, output) => delivered.push(output))
  channel.submit("a", "x")
  channel.submit("a", "xy")
  channel.release("a")
  await work.finishNext()
  expect(delivered).toEqual([])
  expect(work.started()).toEqual([])
})

test("one slow stream does not hold back another", async () => {
  const work = heldWork()
  const channel = createLatestWins(work.run, () => {})
  channel.submit("a", "first")
  channel.submit("b", "second")
  expect(work.started()).toEqual(["first", "second"])
})

test("a stream keeps working after one of its snapshots fails", async () => {
  const delivered: string[] = []
  let calls = 0
  const channel = createLatestWins(
    async (input: string) => {
      calls += 1
      if (calls === 1) throw new Error("bad grammar")
      return input
    },
    (_key, _input, output) => delivered.push(output),
  )
  channel.submit("a", "one")
  channel.submit("a", "two")
  await expect.poll(() => delivered).toEqual(["two"])
})
