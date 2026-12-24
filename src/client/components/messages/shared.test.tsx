import { expect, test } from "vite-plus/test"
import { buttonNamed, clickOn, mountElement } from "#client/lib/testing/mountView.tsx"
import { renderThemed } from "#client/lib/testing/renderThemed.tsx"
import { TestThemeProvider } from "#client/lib/testing/TestThemeProvider.tsx"
import { makeFakeClipboardPort } from "#client/adapters/testing/makeFakePorts.ts"

import { MermaidFallbackCodeBlock } from "#client/components/messages/shared.tsx"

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
  const { container } = await mountElement(
    <TestThemeProvider>
      <MermaidFallbackCodeBlock source={source} highlightLine={2} ports={{ clipboard }} />
    </TestThemeProvider>
  )

  const copy = buttonNamed(container, "Copy code")
  expect(copy).not.toBeNull()
  await clickOn(copy)

  expect(clipboard.clipboard).toBe(source)
})
