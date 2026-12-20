import { afterEach, expect, test } from "vite-plus/test"
import { createElement as h, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { flushSync } from "react-dom"
import { Dialog, DialogContent, DialogTitle } from "../../../src/client/components/ui/dialog"

let root: Root | null = null
let host: HTMLElement | null = null

function render(node: ReactNode): void {
  if (!host) {
    host = document.createElement("div")
    document.body.append(host)
    root = createRoot(host)
  }
  const target = root
  if (!target) throw new Error("no root")
  flushSync(() => target.render(node))
}

afterEach(() => {
  root?.unmount()
  root = null
  host?.remove()
  host = null
  document.body.replaceChildren()
  document.body.style.pointerEvents = ""
})

function focusedLabel(): string {
  const el = document.activeElement
  if (!el || el === document.body) return "body"
  return (el.closest("[aria-label]")?.getAttribute("aria-label") ?? "?") + " > " + (el.textContent ?? "").trim()
}

async function settled(): Promise<void> {
  await new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)))
  await new Promise<void>((resolve) => setTimeout(resolve, 0))
}

function dialog(title: string, open: boolean, onCloseAutoFocus?: (event: Event) => void): ReactNode {
  return h(Dialog, { key: "dialog-" + title, open }, h(DialogContent, { "aria-describedby": undefined, onCloseAutoFocus }, h(DialogTitle, null, title)))
}

function section(label: string, buttonKey: string | null): ReactNode {
  return h("section", { key: label, "aria-label": label }, buttonKey === null ? null : h("button", { key: buttonKey, type: "button" }, "Edit"))
}

test("closing a dialog whose opener was replaced focuses the replacement in the opener's own section, not an earlier same-name control of another project", async () => {
  render([section("Project Beta", "beta"), section("Project Alpha", "alpha-1"), dialog("Edit snippet", false)])
  document.querySelector<HTMLButtonElement>("[aria-label='Project Alpha'] button")?.focus()
  render([section("Project Beta", "beta"), section("Project Alpha", "alpha-1"), dialog("Edit snippet", true)])
  render([section("Project Beta", "beta"), section("Project Alpha", "alpha-2"), dialog("Edit snippet", true)])
  render([section("Project Beta", "beta"), section("Project Alpha", "alpha-2"), dialog("Edit snippet", false)])
  await expect.poll(focusedLabel).toBe("Project Alpha > Edit")
})

test("closing a dialog whose opener is gone never focuses a same-name control of another project", async () => {
  render([section("Project Beta", "beta"), section("Project Alpha", "alpha"), dialog("Edit snippet", false)])
  document.querySelector<HTMLButtonElement>("[aria-label='Project Alpha'] button")?.focus()
  render([section("Project Beta", "beta"), section("Project Alpha", "alpha"), dialog("Edit snippet", true)])
  render([section("Project Beta", "beta"), section("Project Alpha", null), dialog("Edit snippet", true)])
  render([section("Project Beta", "beta"), section("Project Alpha", null), dialog("Edit snippet", false)])
  await settled()
  expect(focusedLabel()).not.toBe("Project Beta > Edit")
})

test("two same-name controls left in the opener's section are ambiguous, so neither takes focus", async () => {
  const twins = (open: boolean, original: boolean) => [h("section", { key: "a", "aria-label": "Project Alpha" }, original ? h("button", { key: "o", type: "button" }, "Edit") : [h("button", { key: "x", type: "button" }, "Edit"), h("button", { key: "y", type: "button" }, "Edit")]), dialog("Edit snippet", open)]
  render(twins(false, true))
  document.querySelector<HTMLButtonElement>("[aria-label='Project Alpha'] button")?.focus()
  render(twins(true, true))
  render(twins(true, false))
  render(twins(false, false))
  await settled()
  expect(focusedLabel()).toBe("body")
})

test("an unrelated dialog mounting as another unmounts neither inherits its opener nor swallows its close callback", async () => {
  const closes: string[] = []
  const page = (a: boolean, b: boolean) => [section("Project Alpha", "alpha"), a ? dialog("Edit snippet", true, () => closes.push("Edit snippet")) : null, b ? dialog("Rename session", true) : null]
  render(page(false, false))
  document.querySelector<HTMLButtonElement>("[aria-label='Project Alpha'] button")?.focus()
  render(page(true, false))
  render(page(false, true))
  await settled()
  expect(closes).toEqual(["Edit snippet"])
})

test("a dialog remounted while open keeps its opener and does not report a close", async () => {
  const closes: string[] = []
  const page = (generation: number, open: boolean) => [section("Project Alpha", "alpha"), h(Dialog, { key: "gen-" + generation, open }, h(DialogContent, { "aria-describedby": undefined, onCloseAutoFocus: () => closes.push("gen-" + generation) }, h(DialogTitle, null, "Edit snippet")))]
  render(page(1, false))
  document.querySelector<HTMLButtonElement>("[aria-label='Project Alpha'] button")?.focus()
  render(page(1, true))
  render(page(2, true))
  await settled()
  expect(closes).toEqual([])
  render(page(2, false))
  await expect.poll(focusedLabel).toBe("Project Alpha > Edit")
  expect(closes).toEqual(["gen-2"])
})

