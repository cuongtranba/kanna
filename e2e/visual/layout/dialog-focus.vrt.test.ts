import { afterEach, expect, test } from "vite-plus/test"
import { createElement as h, createRef, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { flushSync } from "react-dom"
import { userEvent } from "vite-plus/test/browser"
import { Dialog, DialogContent, DialogTitle } from "../../../src/client/components/ui/dialog"
import { FOCUS_IDENTITY_ATTRIBUTE } from "../../../src/client/lib/focusOverlay"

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

function dialog(title: string, open: boolean, onCloseAutoFocus?: (event: Event) => void, key = "dialog-" + title): ReactNode {
  return h(Dialog, { key, open }, h(DialogContent, { "aria-describedby": undefined, onCloseAutoFocus }, h(DialogTitle, null, title)))
}

function focusedOwner(): string {
  const el = document.activeElement
  if (!el || el === document.body) return "body"
  return el.getAttribute("data-owner") ?? el.tagName.toLowerCase()
}

function owned(owner: string, identity?: string): ReactNode {
  return h("button", { key: owner, type: "button", "data-owner": owner, ...(identity === undefined ? {} : { [FOCUS_IDENTITY_ATTRIBUTE]: identity }) }, "Edit")
}

function press(element: Element | null, pointerType: "mouse" | "touch"): void {
  element?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType }))
}

function section(label: string, buttonKey: string | null): ReactNode {
  return h("section", { key: label, "aria-label": label }, buttonKey === null ? null : h("button", { key: buttonKey, type: "button", [FOCUS_IDENTITY_ATTRIBUTE]: "edit:" + label }, "Edit"))
}

test("closing a dialog whose opener was replaced focuses the replacement that carries the opener's focus identity, not an earlier same-name control of another project", async () => {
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

test("two controls left carrying the opener's focus identity are ambiguous, so neither takes focus", async () => {
  const twin = (key: string) => h("button", { key, type: "button", [FOCUS_IDENTITY_ATTRIBUTE]: "edit:alpha" }, "Edit")
  const twins = (open: boolean, original: boolean) => [h("section", { key: "a", "aria-label": "Project Alpha" }, original ? twin("o") : [twin("x"), twin("y")]), dialog("Edit snippet", open)]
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
  const page = (generation: number, open: boolean) => [section("Project Alpha", "alpha"), h(Dialog, { key: "gen-" + generation, open }, h(DialogContent, { "aria-describedby": undefined, focusIdentity: "snippet-editor", onCloseAutoFocus: () => closes.push("gen-" + generation) }, h(DialogTitle, null, "Edit snippet")))]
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


for (const title of ["Rename", ""]) {
  test("a different dialog with the same " + (title === "" ? "empty title" : "title") + " mounting as another unmounts neither inherits its opener nor swallows its close callback", async () => {
    const closes: string[] = []
    const page = (a: boolean, b: boolean) => [section("Project Alpha", "alpha"), a ? dialog(title, true, () => closes.push("a"), "a") : null, b ? dialog(title, true, () => closes.push("b"), "b") : null]
    render(page(false, false))
    document.querySelector<HTMLButtonElement>("[aria-label='Project Alpha'] button")?.focus()
    render(page(true, false))
    render(page(false, true))
    await settled()
    expect(closes).toEqual(["a"])
    render(page(false, false))
    await expect.poll(() => closes).toEqual(["a", "b"])
    expect(focusedLabel()).not.toBe("Project Alpha > Edit")
  })
}

test("a dialog remounted with a different focus identity does not inherit the opener of the one that unmounted", async () => {
  const closes: string[] = []
  const page = (identity: string, open: boolean) => [section("Project Alpha", "alpha"), h(Dialog, { key: identity, open }, h(DialogContent, { "aria-describedby": undefined, focusIdentity: identity, onCloseAutoFocus: () => closes.push(identity) }, h(DialogTitle, null, "Edit snippet")))]
  render(page("snippet-a", false))
  document.querySelector<HTMLButtonElement>("[aria-label='Project Alpha'] button")?.focus()
  render(page("snippet-a", true))
  render(page("snippet-b", true))
  await settled()
  expect(closes).toEqual(["snippet-a"])
})

test("when the opener is gone, a same-name control of another session in the same section does not take focus", async () => {
  const page = (open: boolean, original: boolean) => [h("section", { key: "s", "aria-label": "Project Alpha" }, original ? owned("session-1") : owned("session-2")), dialog("Rename session", open)]
  render(page(false, true))
  document.querySelector<HTMLButtonElement>("[data-owner='session-1']")?.focus()
  render(page(true, true))
  render(page(true, false))
  render(page(false, false))
  await settled()
  expect(focusedOwner()).not.toBe("session-2")
})

test("when the opener is gone, a same-name control in another unlabelled section does not take focus", async () => {
  const page = (open: boolean, original: boolean) => [h("section", { key: "one" }, original ? owned("session-1") : null), h("section", { key: "two" }, owned("session-2")), dialog("Rename session", open)]
  render(page(false, true))
  document.querySelector<HTMLButtonElement>("[data-owner='session-1']")?.focus()
  render(page(true, true))
  render(page(true, false))
  render(page(false, false))
  await settled()
  expect(focusedOwner()).not.toBe("session-2")
})

test("a replacement that carries the opener's focus identity takes focus even when a same-name control of another owner sits before it", async () => {
  const page = (open: boolean, original: boolean) => [h("section", { key: "s", "aria-label": "Project Alpha" }, [owned("session-2", "rename:session-2"), original ? owned("session-1", "rename:session-1") : owned("session-1-next", "rename:session-1")]), dialog("Rename session", open)]
  render(page(false, true))
  document.querySelector<HTMLButtonElement>("[data-owner='session-1']")?.focus()
  render(page(true, true))
  render(page(true, false))
  render(page(false, false))
  await expect.poll(focusedOwner).toBe("session-1-next")
})

test("a pointer press that never became a click does not become the opener of a dialog opened later", async () => {
  const page = (open: boolean) => [h("input", { key: "field", "aria-label": "Draft", "data-owner": "draft" }), owned("session-1"), dialog("Remote request", open)]
  render(page(false))
  document.querySelector<HTMLInputElement>("[data-owner='draft']")?.focus()
  for (const end of ["pointercancel", "pointerup"]) {
    const button = document.querySelector("[data-owner='session-1']")
    press(button, "touch")
    button?.dispatchEvent(new PointerEvent(end, { bubbles: true, pointerType: "touch" }))
    await settled()
    render(page(true))
    render(page(false))
    await expect.poll(focusedOwner).toBe("draft")
  }
})

test("a tapped button opens a dialog while a text input keeps focus, and closing returns focus to the tapped button", async () => {
  const page = (open: boolean) => [h("input", { key: "field", "aria-label": "Draft", "data-owner": "draft" }), owned("session-1"), dialog("Rename session", open)]
  render(page(false))
  document.querySelector<HTMLInputElement>("[data-owner='draft']")?.focus()
  const button = document.querySelector("[data-owner='session-1']")
  button?.addEventListener("click", () => render(page(true)), { once: true })
  press(button, "touch")
  button?.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerType: "touch" }))
  button?.dispatchEvent(new MouseEvent("click", { bubbles: true }))
  expect(document.querySelector("[role=dialog]")).not.toBeNull()
  render(page(false))
  await expect.poll(focusedOwner).toBe("session-1")
})

test("a caller's close callback still runs when the dialog returns focus to its explicit return target", async () => {
  const closes: string[] = []
  const target = createRef<HTMLButtonElement>()
  const page = (open: boolean) => [h("button", { key: "publish", type: "button", "data-owner": "publish", ref: target }, "Publish"), owned("session-1"), h(Dialog, { key: "d", open }, h(DialogContent, { "aria-describedby": undefined, returnFocusRef: target, onCloseAutoFocus: () => closes.push("closed") }, h(DialogTitle, null, "Push to GitHub")))]
  render(page(false))
  document.querySelector<HTMLButtonElement>("[data-owner='session-1']")?.focus()
  render(page(true))
  render(page(false))
  await expect.poll(focusedOwner).toBe("publish")
  expect(closes).toEqual(["closed"])
})

test("a caller that prevents the close focus keeps control, so the dialog does not move focus afterwards", async () => {
  const page = (open: boolean) => [owned("session-1"), owned("caller"), h(Dialog, { key: "d", open }, h(DialogContent, { "aria-describedby": undefined, onCloseAutoFocus: (event: Event) => { event.preventDefault(); document.querySelector<HTMLButtonElement>("[data-owner='caller']")?.focus() } }, h(DialogTitle, null, "Chat settings")))]
  render(page(false))
  document.querySelector<HTMLButtonElement>("[data-owner='session-1']")?.focus()
  render(page(true))
  render(page(false))
  await settled()
  expect(focusedOwner()).toBe("caller")
})

test("closing one dialog as another opens never focuses the first dialog's opener behind the open modal", async () => {
  const touched: string[] = []
  const page = (a: boolean, b: boolean) => [owned("session-1"), dialog("Rename session", a, undefined, "a"), dialog("Permission request", b, undefined, "b")]
  render(page(false, false))
  const opener = document.querySelector<HTMLButtonElement>("[data-owner='session-1']")
  opener?.focus()
  render(page(true, false))
  opener?.addEventListener("focus", () => touched.push("session-1"))
  render(page(false, true))
  await settled()
  await settled()
  expect(touched).toEqual([])
  expect(document.querySelector("[role=dialog]")?.contains(document.activeElement)).toBe(true)
})

test("a nested dialog closing returns focus to its opener inside the dialog that stays open", async () => {
  const page = (outer: boolean, inner: boolean) => [owned("session-1"), h(Dialog, { key: "outer", open: outer }, h(DialogContent, { "aria-describedby": undefined }, h(DialogTitle, null, "Settings"), h("button", { type: "button", "data-owner": "inside" }, "Edit"))), dialog("Edit snippet", inner, undefined, "inner")]
  render(page(false, false))
  document.querySelector<HTMLButtonElement>("[data-owner='session-1']")?.focus()
  render(page(true, false))
  document.querySelector<HTMLButtonElement>("[data-owner='inside']")?.focus()
  render(page(true, true))
  render(page(true, false))
  await expect.poll(focusedOwner).toBe("inside")
})

test("closing, reopening and dismissing with Escape in quick succession returns focus to the opener", async () => {
  const page = (open: boolean) => [owned("session-1"), h(Dialog, { key: "d", open, onOpenChange: (next: boolean) => render(page(next)) }, h(DialogContent, { "aria-describedby": undefined }, h(DialogTitle, null, "Rename session")))]
  render(page(false))
  document.querySelector<HTMLButtonElement>("[data-owner='session-1']")?.focus()
  render(page(true))
  render(page(false))
  render(page(true))
  await userEvent.keyboard("{Escape}")
  await expect.poll(() => document.querySelector("[role=dialog]")).toBeNull()
  await expect.poll(focusedOwner).toBe("session-1")
})


test("a still-connected opener node that now carries another owner's focus identity does not take focus back", async () => {
  const page = (open: boolean, owner: string) => [h("section", { key: "s", "aria-label": "Project Alpha" }, h("button", { key: "row", type: "button", "data-owner": owner, [FOCUS_IDENTITY_ATTRIBUTE]: "rename:" + owner }, "Edit")), dialog("Rename session", open)]
  render(page(false, "session-1"))
  const opener = document.querySelector<HTMLButtonElement>("[data-owner='session-1']")
  opener?.focus()
  render(page(true, "session-1"))
  render(page(true, "session-2"))
  expect(document.querySelector("[data-owner='session-2']")).toBe(opener)
  render(page(false, "session-2"))
  await settled()
  expect(focusedOwner()).not.toBe("session-2")
})

test("a reused opener node with another owner's identity yields to the one control that still carries the opener's identity", async () => {
  const page = (open: boolean, reused: boolean) => [h("section", { key: "s", "aria-label": "Project Alpha" }, [owned("row", reused ? "rename:session-2" : "rename:session-1"), reused ? h("button", { key: "moved", type: "button", "data-owner": "session-1-moved", [FOCUS_IDENTITY_ATTRIBUTE]: "rename:session-1" }, "Edit") : null]), dialog("Rename session", open)]
  render(page(false, false))
  document.querySelector<HTMLButtonElement>("[data-owner='row']")?.focus()
  render(page(true, false))
  render(page(true, true))
  render(page(false, true))
  await expect.poll(focusedOwner).toBe("session-1-moved")
})

function drawerPage(open: boolean, rowPresent: boolean): ReactNode {
  return [
    h("header", { key: "pane-a" }, h("button", { type: "button", "data-owner": "opener-a", "data-drawer-opener": "" }, "Open sidebar")),
    h("header", { key: "pane-b" }, h("button", { type: "button", "data-owner": "opener-b", "data-drawer-opener": "" }, "Open sidebar")),
    h("aside", { key: "drawer", "data-drawer": "" }, rowPresent ? owned("row", "row:alpha") : null),
    dialog("Rename session", open),
  ]
}

test("a dialog opened from the drawer whose row is gone returns focus to the drawer opener that was used, not the first one on the page", async () => {
  render(drawerPage(false, true))
  await userEvent.click(document.querySelector("[data-owner='opener-b']") ?? document.body)
  document.querySelector<HTMLButtonElement>("[data-owner='row']")?.focus()
  render(drawerPage(true, true))
  render(drawerPage(true, false))
  render(drawerPage(false, false))
  await expect.poll(focusedOwner).toBe("opener-b")
})

test("with several drawer openers and none of them used, a dialog whose drawer row is gone focuses none of them", async () => {
  render(drawerPage(false, true))
  document.querySelector<HTMLButtonElement>("[data-owner='row']")?.focus()
  render(drawerPage(true, true))
  render(drawerPage(true, false))
  render(drawerPage(false, false))
  await settled()
  expect(focusedOwner()).not.toBe("opener-a")
  expect(focusedOwner()).not.toBe("opener-b")
})
