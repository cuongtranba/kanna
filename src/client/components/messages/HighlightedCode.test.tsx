import { afterEach, expect, test, vi } from "vite-plus/test"
import { act } from "react"
import { create } from "zustand"
import { codeToHtml } from "shiki"
import { defaultAppSettingsSnapshot } from "#server/app-settings.ts"
import { renderClientMarkup } from "#client/lib/testing/renderClientMarkup.tsx"
import { TestThemeProvider } from "#client/lib/testing/TestThemeProvider.tsx"
import { createCodeHighlighter, type HighlightWorker } from "#client/lib/codeHighlighter.ts"
import type { HighlightReply, HighlightRequest } from "#client/lib/highlightSource.ts"
import { useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { HighlightedCode } from "#client/components/messages/HighlightedCode.tsx"

const cleanups: Array<() => Promise<void>> = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
  useAppSettingsStore.setState({ settings: null })
})

class HeldWorker extends EventTarget implements HighlightWorker {
  readonly requests: HighlightRequest[] = []
  postMessage(request: HighlightRequest) {
    this.requests.push(request)
  }
  terminate() {}
  send(reply: HighlightReply) {
    this.dispatchEvent(new MessageEvent("message", { data: reply }))
  }
  async answerNewest() {
    const request = this.requests.at(-1)
    if (!request) throw new Error("the worker was not asked for anything")
    const html = await codeToHtml(request.source, request)
    await act(async () => this.send({ id: request.id, html }))
  }
}

async function renderCode(highlightInWorker: boolean, startWorker: () => HighlightWorker) {
  const defaults = defaultAppSettingsSnapshot()
  useAppSettingsStore.getState().setFromServer({ ...defaults, rendering: { ...defaults.rendering, highlightInWorker } })
  const highlighter = createCodeHighlighter(startWorker)
  const useSource = create<{ source: string }>()(() => ({ source: "const a = 1" }))
  function StreamedCode() {
    return <HighlightedCode source={useSource((state) => state.source)} lang="ts" highlighter={highlighter} />
  }
  const { container, cleanup } = await renderClientMarkup(<TestThemeProvider><StreamedCode /></TestThemeProvider>)
  cleanups.push(cleanup)
  return {
    stream: async (source: string) => { await act(async () => useSource.setState({ source })) },
    text: () => container.textContent,
    coloredText: () => [...container.querySelectorAll(".line span")].map((token) => token.textContent).join(""),
  }
}

test("code that grows while the worker is busy keeps its colors, shows the new text plain, and only its newest version is highlighted next", async () => {
  const worker = new HeldWorker()
  const code = await renderCode(true, () => worker)
  await code.stream("const a = 1\nconst b")
  await code.stream("const a = 1\nconst b = 2")
  await worker.answerNewest()

  expect(code.text()).toBe("const a = 1\nconst b = 2")
  expect(code.coloredText()).toBe("const a = 1")
  expect(worker.requests.map((request) => request.source)).toEqual(["const a = 1", "const a = 1\nconst b = 2"])

  await worker.answerNewest()
  expect(code.text()).toBe("const a = 1\nconst b = 2")
  expect(code.coloredText()).toBe("const a = 1const b = 2")
})

test.each<[string, (worker: HeldWorker) => void]>([
  ["cannot be loaded", (worker) => worker.dispatchEvent(new Event("error"))],
  ["cannot highlight", (worker) => worker.send({ id: worker.requests[0]?.id ?? 0, error: "no grammar" })],
])("when the worker %s, this block and the text that follows are still highlighted", async (_failure, fail) => {
  const worker = new HeldWorker()
  const code = await renderCode(true, () => worker)
  await act(async () => fail(worker))
  await vi.waitFor(() => expect(code.coloredText()).toBe("const a = 1"))
  await code.stream("const a = 12")
  await vi.waitFor(() => expect(code.coloredText()).toBe("const a = 12"))
})

test("when the browser cannot start a worker, code is still highlighted", async () => {
  const code = await renderCode(true, () => { throw new Error("workers are blocked") })
  await vi.waitFor(() => expect(code.coloredText()).toBe("const a = 1"))
})

test("with the setting off, code is highlighted without starting a worker", async () => {
  let started = 0
  const code = await renderCode(false, () => {
    started += 1
    return new HeldWorker()
  })
  await vi.waitFor(() => expect(code.coloredText()).toBe("const a = 1"))
  expect(started).toBe(0)
})
