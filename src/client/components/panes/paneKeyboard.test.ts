import { expect, test } from "vite-plus/test"
import { DEFAULT_KEYBINDINGS, type KeybindingsSnapshot } from "#shared/app-settings-types.ts"
import { runKeyCommand } from "#client/lib/keybindings.ts"
import { paneKeyCommands, type PaneCommand } from "#client/components/panes/paneKeyboard.ts"

const KEYBINDINGS: KeybindingsSnapshot = {
  bindings: { ...DEFAULT_KEYBINDINGS },
  warning: null,
  filePathDisplay: "",
}

const HELD = { metaKey: true, ctrlKey: true }

function press(init: KeyboardEventInit, snapshot: KeybindingsSnapshot | null = KEYBINDINGS, target: HTMLElement = document.body) {
  const commands: PaneCommand[] = []
  const event = new KeyboardEvent("keydown", { ...init, bubbles: true, cancelable: true })
  const listen = (dispatched: Event) => {
    if (dispatched instanceof KeyboardEvent) runKeyCommand(paneKeyCommands((command) => commands.push(command)), snapshot, dispatched)
  }
  target.addEventListener("keydown", listen)
  target.dispatchEvent(event)
  target.removeEventListener("keydown", listen)
  return { commands, claimed: event.defaultPrevented }
}

function pressInInput(init: KeyboardEventInit, snapshot: KeybindingsSnapshot) {
  const input = document.createElement("input")
  document.body.appendChild(input)
  try {
    return press(init, snapshot, input)
  } finally {
    input.remove()
  }
}

test("the directional shortcuts move focus between panes", () => {
  const cases = [
    ["ArrowLeft", "left"],
    ["ArrowRight", "right"],
    ["ArrowUp", "up"],
    ["ArrowDown", "down"],
  ] as const

  for (const [key, direction] of cases) {
    expect(press({ key, ...HELD })).toEqual({ commands: [{ kind: "focus", direction }], claimed: true })
  }
})

test("the split shortcuts split the focused pane right and down", () => {
  expect(press({ key: "d", ...HELD }).commands).toEqual([{ kind: "split", position: "right" }])
  expect(press({ key: "e", ...HELD }).commands).toEqual([{ kind: "split", position: "bottom" }])
})

test("the close shortcut closes the focused tab", () => {
  expect(press({ key: "w", ...HELD }).commands).toEqual([{ kind: "closeTab" }])
})

test("the tab shortcuts cycle in both directions", () => {
  expect(press({ key: "j", ...HELD }).commands).toEqual([{ kind: "cycleTab", delta: 1 }])
  expect(press({ key: "k", ...HELD }).commands).toEqual([{ kind: "cycleTab", delta: -1 }])
})

test("the shifted directional shortcuts resize instead of moving focus", () => {
  expect(press({ key: "ArrowLeft", shiftKey: true, ...HELD }).commands).toEqual([{ kind: "resize", direction: "left" }])
  expect(press({ key: "ArrowDown", shiftKey: true, ...HELD }).commands).toEqual([{ kind: "resize", direction: "down" }])
})

test("a key without its modifiers does nothing and is left to the page", () => {
  expect(press({ key: "d" })).toEqual({ commands: [], claimed: false })
})

test("a modifier shortcut still fires while the user is typing", () => {
  expect(pressInInput({ key: "ArrowRight", ...HELD }, KEYBINDINGS).commands).toEqual([{ kind: "focus", direction: "right" }])
})

test("a shortcut rebound to a bare key is suppressed while the user is typing", () => {
  const snapshot: KeybindingsSnapshot = { ...KEYBINDINGS, bindings: { ...DEFAULT_KEYBINDINGS, closePaneTab: ["q"] } }

  expect(press({ key: "q" }, snapshot).commands).toEqual([{ kind: "closeTab" }])
  expect(pressInInput({ key: "q" }, snapshot)).toEqual({ commands: [], claimed: false })
})

test("the default shortcuts work before the keybindings have loaded", () => {
  expect(press({ key: "ArrowLeft", ...HELD }, null).commands).toEqual([{ kind: "focus", direction: "left" }])
})
