import "#client/lib/testing/setupHappyDom.ts"
import { expect, test, afterEach } from "vite-plus/test"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { renderThemed } from "#client/lib/testing/renderThemed.tsx"
import { TestThemeProvider } from "#client/lib/testing/TestThemeProvider.tsx"
import { makeFakeClipboardPort } from "#client/adapters/testing/makeFakePorts.ts"

import { MermaidFallbackCodeBlock } from "#client/components/messages/shared.tsx"

let root: Root | null = null
let container: HTMLDivElement | null = null

afterEach(async () => {
  await act(async () => { root?.unmount() })
  container?.remove()
  root = null
  container = null
})

async function render(node: React.ReactElement) {
  container = document.createElement("div")
  document.body.appendChild(container)
  await act(async () => {
    root = createRoot(container!)
    root.render(<TestThemeProvider>{node}</TestThemeProvider>)
  })
}

test("MermaidFallbackCodeBlock renders source inside a pre/code block", () => {
  const html = renderThemed(
    <MermaidFallbackCodeBlock source={"graph TD\nA-->B"} />
  )
  expect(html).toContain("<pre")
  expect(html).toContain("graph TD")
  expect(html).toContain("A--&gt;B")
})

test("MermaidFallbackCodeBlock numbers every line when highlightLine is set", () => {
  const html = renderThemed(
    <MermaidFallbackCodeBlock source={"graph TD\nA-->B\nB-->C"} highlightLine={2} />
  )
  expect(html).toContain('aria-hidden="true"')
  expect(html).toContain("graph TD")
  expect(html).toContain("B--&gt;C")
})

test("MermaidFallbackCodeBlock copies the source without the line-number gutter", async () => {
  const clipboard = makeFakeClipboardPort()
  const source = "graph TD\nA-->B\nB-->C"
  await render(
    <MermaidFallbackCodeBlock source={source} highlightLine={2} ports={{ clipboard }} />
  )

  const copy = container!.querySelector('[aria-label="Copy code"]') as HTMLButtonElement
  expect(copy).not.toBeNull()
  await act(async () => { copy.click() })

  expect(clipboard.clipboard).toBe(source)
})
