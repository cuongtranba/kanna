import "#client/lib/testing/setupHappyDom.ts"
import { act, type ReactElement } from "react"
import { createRoot } from "react-dom/client"
import { MemoryRouter } from "react-router-dom"
import { $createParagraphNode, $createTextNode, $getRoot, getNearestEditorFromDOMNode } from "lexical"
import { serializeEditorToWire } from "#client/components/lexical/serialize/editorToWireString.ts"
import { TooltipProvider } from "#client/components/ui/tooltip.tsx"

export function registerTeardown(teardown: () => void): () => void {
  const teardowns = (globalThis as { __kannaDomTeardowns?: Set<() => void> }).__kannaDomTeardowns
  teardowns?.add(teardown)
  return () => {
    teardowns?.delete(teardown)
  }
}

export interface MountedView {
  container: HTMLElement
  render: (element: ReactElement) => Promise<void>
  unmount: () => void
}

export async function mountElement(element: ReactElement): Promise<MountedView> {
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  const unregister = registerTeardown(() => unmount())
  const unmount = () => {
    unregister()
    act(() => root.unmount())
    container.remove()
  }
  const render = async (next: ReactElement) => {
    await act(async () => {
      root.render(next)
    })
  }
  await render(element)
  return { container, render, unmount }
}

function routed(element: ReactElement): ReactElement {
  return <MemoryRouter><TooltipProvider>{element}</TooltipProvider></MemoryRouter>
}

export async function mountView(element: ReactElement): Promise<MountedView> {
  const view = await mountElement(routed(element))
  return { ...view, render: (next) => view.render(routed(next)) }
}

export function buttonNamed(container: ParentNode, text: string): HTMLButtonElement {
  const buttons = [...container.querySelectorAll("button")]
  const match = buttons.find((node) => node.textContent?.trim() === text || node.getAttribute("aria-label") === text)
    ?? buttons.find((node) => node.textContent?.includes(text))
  if (!match) throw new Error(`no button named ${text}`)
  return match
}

export async function clickOn(element: Element): Promise<void> {
  await act(async () => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))
  })
}

export function richTextOf(field: Element): string {
  const editor = getNearestEditorFromDOMNode(field)
  if (!editor) throw new Error("not a rich text field")
  return serializeEditorToWire(editor).text
}

export async function typeInto(field: Element, value: string): Promise<void> {
  await act(async () => {
    const editor = getNearestEditorFromDOMNode(field)
    if (editor) {
      editor.update(() => {
        const paragraph = $createParagraphNode()
        if (value) paragraph.append($createTextNode(value))
        $getRoot().clear().append(paragraph)
        paragraph.selectEnd()
      })
      return
    }
    const prototype = field instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype
    Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(field, value)
    field.dispatchEvent(new Event("input", { bubbles: true }))
  })
}
