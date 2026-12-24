import { codeToHtml } from "shiki"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, expect, test } from "vite-plus/test"
import { renderMessageMarkdown } from "#client/components/lexical/markdown/renderMessage.tsx"
import { parseAnsi, toAnsi } from "#e2e/research/gpu-rendering/core/ansi.ts"
import { logLines, streamMarkdown } from "#e2e/research/gpu-rendering/core/workload.ts"
import { fromPlainTree } from "#e2e/research/gpu-rendering/lab/worker/elementTree.ts"
import { createRenderWorker, type RenderWorker } from "#e2e/research/gpu-rendering/lab/worker/renderWorker.ts"

let worker: RenderWorker | null = null

function open(): RenderWorker {
  worker = createRenderWorker()
  return worker
}

afterEach(() => {
  worker?.dispose()
  worker = null
})

const DOCUMENTS = {
  mixed: streamMarkdown("mixed", 6_000, 3),
  links: "See [the docs](https://example.com) and `src/a.ts:12`.\n\n- [x] done\n- [ ] open\n\n| a | b |\n| - | - |\n| 1 | **2** |",
  open: "Text before\n\n```ts\nconst half = ",
}

for (const [name, text] of Object.entries(DOCUMENTS)) {
  test(`Markdown parsed in the worker renders the same HTML as on the main thread (${name})`, async () => {
    const { output } = await open().run("markdown", text)
    expect(renderToStaticMarkup(<>{fromPlainTree(output)}</>)).toBe(renderToStaticMarkup(<>{renderMessageMarkdown(text)}</>))
  })
}

test("code highlighted in the worker is the HTML the main thread makes", async () => {
  const input = { source: "const answer: number = 42\n// done", lang: "typescript", theme: "github-light" } as const
  expect((await open().run("highlight", input)).output).toBe(await codeToHtml(input.source, input))
})

test("a log sent as transferred bytes parses to the same lines as one sent as text", async () => {
  const text = toAnsi(logLines(500, 7))
  const running = open()
  const [asText, asBytes] = await Promise.all([running.run("ansi", text), running.run("ansiBytes", new TextEncoder().encode(text))])
  expect(asBytes.output).toEqual(asText.output)
  expect(asText.output).toEqual(parseAnsi(text))
})

test("a failing job rejects with the reason and leaves the worker serving the next one", async () => {
  const running = open()
  await expect(running.run("highlight", { source: "x", lang: "no-such-language", theme: "github-light" })).rejects.toThrow(/no-such-language/)
  expect((await running.run("ansi", "plain")).output).toEqual(parseAnsi("plain"))
})

test("disposing the worker rejects the jobs it had not answered", async () => {
  const running = open()
  const job = running.run("markdown", DOCUMENTS.mixed)
  running.dispose()
  await expect(job).rejects.toThrow("the render worker was disposed")
})
