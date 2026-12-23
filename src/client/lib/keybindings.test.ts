import { describe, expect, test } from "vite-plus/test"
import { DEFAULT_KEYBINDINGS } from "#shared/types.ts"
import { advanceKeySequence, bindingMatchesEvent, findMatchingActionBinding, KEY_SEQUENCE_WINDOW_MS, parseKeybindingInput, type KeySequenceProgress } from "#client/lib/keybindings.ts"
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
        newStack: ["cmd+alt+w"],
        newStackChat: ["cmd+alt+shift+n"],
        jumpToStacks: ["g s"],
      },
      warning: null,
      filePathDisplay: "~/.kanna/keybindings.json",
    }
    const event = { key: "˜", code: "KeyN", metaKey: true, ctrlKey: false, altKey: true, shiftKey: false } as KeyboardEvent

    expect(findMatchingActionBinding(snapshot, "createChatInCurrentProject", event)).toBe("cmd+alt+n")
  })
})

function press(key: string, timeStamp: number): KeyboardEvent {
  return { key, code: `Key${key.toUpperCase()}`, timeStamp, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false } as KeyboardEvent
}

function pressAll(bindings: readonly string[], presses: ReadonlyArray<readonly [string, number]>): boolean[] {
  let progress: KeySequenceProgress | null = null
  return presses.map(([key, at]) => {
    const step = advanceKeySequence(bindings, progress, press(key, at))
    progress = step.progress
    return step.completed
  })
}

describe("advanceKeySequence", () => {
  test("a second step pressed after the sequence window starts over instead of completing", () => {
    expect(pressAll(["g s"], [["g", 0], ["s", KEY_SEQUENCE_WINDOW_MS]])).toEqual([false, true])
    expect(pressAll(["g s"], [["g", 0], ["s", KEY_SEQUENCE_WINDOW_MS + 1]])).toEqual([false, false])
  })

  test("two shortcuts sharing a first step each complete, and a held Shift between steps does not break the sequence", () => {
    expect(pressAll(["g s", "g t"], [["g", 0], ["t", 10], ["g", 20], ["shift", 25], ["s", 30]])).toEqual([false, true, false, false, true])
  })
})
