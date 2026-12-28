import { describe, expect, test } from "vite-plus/test"
import { DEFAULT_KEYBINDINGS } from "#shared/types.ts"
import { bindingMatchesEvent, findBindingConflicts, findMatchingActionBinding, parseKeybindingInput, runKeyCommand } from "#client/lib/keybindings.ts"
import type { KeybindingsSnapshot } from "#shared/types.ts"

describe("parseKeybindingInput", () => {
  test("splits comma-separated values, trims whitespace, and lowercases", () => {
    expect(parseKeybindingInput(" Cmd+J, Ctrl+` ,  ", "toggleEmbeddedTerminal")).toEqual(["cmd+j", "ctrl+`"])
  })
})

describe("bindingMatchesEvent", () => {
  test("matches modifier bindings case-insensitively", () => {
    const event = { key: "j", code: "KeyJ", metaKey: true, ctrlKey: false, altKey: false, shiftKey: false } as KeyboardEvent
    expect(bindingMatchesEvent("Cmd+J", event)).toBe(true)
  })

  test("does not match when modifiers differ", () => {
    const event = { key: "b", code: "KeyB", metaKey: false, ctrlKey: true, altKey: false, shiftKey: true } as KeyboardEvent
    expect(bindingMatchesEvent("Ctrl+B", event)).toBe(false)
  })

  test("matches option-modified letters by physical key code", () => {
    const event = { key: "ø", code: "KeyO", metaKey: true, ctrlKey: false, altKey: true, shiftKey: false } as KeyboardEvent
    expect(bindingMatchesEvent("Cmd+Alt+O", event)).toBe(true)
  })
})

describe("findMatchingActionBinding", () => {
  test("returns the matching binding for multi-binding actions", () => {
    const snapshot: KeybindingsSnapshot = {
      bindings: {
        ...DEFAULT_KEYBINDINGS,
        toggleEmbeddedTerminal: ["cmd+j"],
        toggleRightSidebar: ["cmd+b"],
        openInFinder: ["cmd+alt+f"],
        openInEditor: ["cmd+shift+o"],
        addSplitTerminal: ["cmd+/"],
        jumpToSidebarChat: ["cmd+alt"],
        createChatInCurrentProject: ["cmd+alt+n"],
        openAddProject: ["cmd+alt+o"],
      },
      warning: null,
      filePathDisplay: "~/.kanna/keybindings.json",
    }
    const event = { key: "˜", code: "KeyN", metaKey: true, ctrlKey: false, altKey: true, shiftKey: false } as KeyboardEvent

    expect(findMatchingActionBinding(snapshot, "createChatInCurrentProject", event)).toBe("cmd+alt+n")
  })
})

describe("runKeyCommand", () => {
  test("a handler that declines leaves the key to the page", () => {
    const event = new KeyboardEvent("keydown", { key: "j", metaKey: true, cancelable: true })
    runKeyCommand({ toggleEmbeddedTerminal: () => false }, null, event)
    expect(event.defaultPrevented).toBe(false)
  })

  test("a handler that acts claims the key", () => {
    const event = new KeyboardEvent("keydown", { key: "j", metaKey: true, cancelable: true })
    runKeyCommand({ toggleEmbeddedTerminal: () => true }, null, event)
    expect(event.defaultPrevented).toBe(true)
  })
})

describe("findBindingConflicts", () => {
  test("names the other actions that share a shortcut, whatever order its modifiers were typed in", () => {
    const conflicts = findBindingConflicts({
      goHome: ["cmd+ctrl+h"],
      goInbox: ["Ctrl+Cmd+H", "cmd+ctrl+i"],
      goProjects: ["cmd+ctrl+p"],
    })
    expect(conflicts.get("goHome")).toEqual(["goInbox"])
    expect(conflicts.get("goInbox")).toEqual(["goHome"])
    expect(conflicts.has("goProjects")).toBe(false)
  })
})
