import { describe, expect, test } from "vite-plus/test"
import { act, createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { TooltipProvider } from "#client/components/ui/tooltip.tsx"
import { StackCreatePanel } from "#client/components/chat-ui/sidebar/StackCreatePanel.tsx"
import { renderClientMarkup } from "#client/lib/testing/renderClientMarkup.tsx"

const noopAsync = async () => undefined

const TWO_PROJECTS = [
  { id: "p1", title: "Project A" },
  { id: "p2", title: "Project B" },
]

function panel(
  props: Partial<Parameters<typeof StackCreatePanel>[0]> = {},
  projects: Array<{ id: string; title: string }> = TWO_PROJECTS,
) {
  return createElement(
    TooltipProvider,
    null,
    createElement(StackCreatePanel, {
      stackId: null,
      projects,
      onSubmit: noopAsync,
      onCancel: () => undefined,
      ...props,
    }),
  )
}

function renderPanel(...args: Parameters<typeof panel>): string {
  return renderToStaticMarkup(panel(...args))
}

function buttonNamed(container: HTMLElement, name: string): HTMLButtonElement {
  const button = [...container.querySelectorAll("button")].find((candidate) => candidate.textContent === name)
  if (button === undefined) throw new Error(`no ${name} button`)
  return button
}

describe("StackCreatePanel", () => {
  test("renders title input, project chip list, Save and Cancel buttons", () => {
    const html = renderPanel()
    expect(html).toContain("<input")
    expect(html).toContain("Project A")
    expect(html).toContain("Project B")
    expect(html).toContain("Save")
    expect(html).toContain("Cancel")
  })

  test("Save stays disabled until the stack has a title", async () => {
    const { container, cleanup } = await renderClientMarkup(panel({ initialTitle: " ", initialProjectIds: ["p1", "p2"] }))
    try {
      expect(buttonNamed(container, "Save").disabled).toBe(true)

      const title = container.querySelector<HTMLInputElement>('input[aria-label="Stack name"]')!
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(title, "My Stack")
        title.dispatchEvent(new Event("input", { bubbles: true }))
      })
      expect(buttonNamed(container, "Save").disabled).toBe(false)
    } finally {
      await cleanup()
    }
  })

  test("Save stays disabled until two projects are selected", async () => {
    const { container, cleanup } = await renderClientMarkup(panel({ initialTitle: "My Stack", initialProjectIds: ["p1"] }))
    try {
      expect(buttonNamed(container, "Save").disabled).toBe(true)

      await act(async () => { buttonNamed(container, "Project B").click() })
      expect(buttonNamed(container, "Save").disabled).toBe(false)
    } finally {
      await cleanup()
    }
  })

  test("edit mode prefills title and selected chips", () => {
    const html = renderPanel({
      initialTitle: "My Stack",
      initialProjectIds: ["p1"],
    })
    expect(html).toContain('value="My Stack"')
    const p1ChipIndex = html.indexOf("Project A")
    expect(p1ChipIndex).toBeGreaterThan(-1)
    const beforeChip = html.slice(0, p1ChipIndex)
    const lastButtonStart = beforeChip.lastIndexOf("<button")
    const chipTag = html.slice(lastButtonStart, p1ChipIndex)
    expect(chipTag).toContain("bg-primary")
  })

  test("single-project scenario shows the disabled banner", () => {
    const html = renderPanel({}, [{ id: "p1", title: "Project A" }])
    expect(html).toContain("Register a second project to create a stack")
  })

  test("submit button has type=submit and cancel has type=button", () => {
    const html = renderPanel({ initialTitle: "A Stack", initialProjectIds: ["p1", "p2"] })
    const saveIndex = html.indexOf("Save")
    const beforeSave = html.slice(0, saveIndex)
    const lastButtonStart = beforeSave.lastIndexOf("<button")
    const saveButtonTag = html.slice(lastButtonStart, saveIndex)
    expect(saveButtonTag).toContain('type="submit"')

    const cancelIndex = html.indexOf("Cancel")
    const beforeCancel = html.slice(0, cancelIndex)
    const lastCancelButtonStart = beforeCancel.lastIndexOf("<button")
    const cancelButtonTag = html.slice(lastCancelButtonStart, cancelIndex)
    expect(cancelButtonTag).toContain('type="button"')
  })

  test("title input has aria-label", () => {
    const html = renderPanel()
    expect(html).toContain('aria-label="Stack name"')
  })

  test("selected chips have aria-pressed=true, unselected have aria-pressed=false", () => {
    const html = renderPanel({
      initialProjectIds: ["p1"],
    })
    const p1Index = html.indexOf("Project A")
    expect(p1Index).toBeGreaterThan(-1)
    const beforeP1 = html.slice(0, p1Index)
    const p1ButtonStart = beforeP1.lastIndexOf("<button")
    const p1ChipTag = html.slice(p1ButtonStart, p1Index)
    expect(p1ChipTag).toContain('aria-pressed="true"')

    const p2Index = html.indexOf("Project B")
    expect(p2Index).toBeGreaterThan(-1)
    const beforeP2 = html.slice(0, p2Index)
    const p2ButtonStart = beforeP2.lastIndexOf("<button")
    const p2ChipTag = html.slice(p2ButtonStart, p2Index)
    expect(p2ChipTag).toContain('aria-pressed="false"')
  })
})

describe("StackCreatePanel — stack instructions", () => {
  test("renders the instructions field", () => {
    const html = renderPanel()
    expect(html).toContain('aria-label="Stack instructions"')
  })

  test("seeds the field from the stack being edited", () => {
    const html = renderPanel({ initialInstructions: "api is upstream of web" })
    expect(html).toContain("api is upstream of web")
  })
})
