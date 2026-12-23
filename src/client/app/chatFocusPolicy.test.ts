import { describe, expect, test } from "vite-plus/test"
import "#client/lib/testing/setupHappyDom.ts"
import {
  ALLOW_FOCUS_RETAIN_ATTRIBUTE,
  CHAT_INPUT_ATTRIBUTE,
  CHAT_SELECTION_ZONE_ATTRIBUTE,
  focusNextChatInput,
  hasActiveFocusOverlay,
  hasActiveTextSelection,
  isTextEntryTarget,
  resolveChatFocusAction,
} from "#client/app/chatFocusPolicy.ts"
import { FOCUS_FALLBACK_IGNORE_ATTRIBUTE } from "#client/lib/focusOverlay.ts"

function element(tagName: string, attributes: Record<string, string> = {}, parent?: HTMLElement): HTMLElement {
  const created = document.createElement(tagName)
  for (const [name, value] of Object.entries(attributes)) created.setAttribute(name, value)
  parent?.appendChild(created)
  return created
}

function chatInput(parent: HTMLElement): HTMLTextAreaElement {
  const input = document.createElement("textarea")
  input.setAttribute(CHAT_INPUT_ATTRIBUTE, "")
  parent.appendChild(input)
  return input
}

function createTree() {
  const root = element("div")
  const transcript = element("div", { [CHAT_SELECTION_ZONE_ATTRIBUTE]: "" }, root)
  return {
    root,
    chat: chatInput(root),
    button: element("button", {}, root),
    random: element("div", {}, root),
    transcriptText: element("div", {}, transcript),
    otherInput: element("input", {}, root),
  }
}

describe("chatFocusPolicy", () => {
  test("focusNextChatInput keeps focus on the current input when it is the only chat input", () => {
    const current = chatInput(document.body)

    expect(focusNextChatInput(current, document)).toBe(true)
    expect(document.activeElement).toBe(current)
  })

  test("focusNextChatInput cycles to the next chat input", () => {
    const first = chatInput(document.body)
    element("textarea", {}, document.body)
    const second = chatInput(document.body)

    expect(focusNextChatInput(first, document)).toBe(true)
    expect(document.activeElement).toBe(second)
  })

  test("text fields, rich-text editors and explicit retain zones hold focus for typing", () => {
    const retained = element("span", {}, element("div", { [ALLOW_FOCUS_RETAIN_ATTRIBUTE]: "" }))

    for (const target of [
      element("input"),
      element("textarea"),
      element("select"),
      element("div", { contenteditable: "true" }),
      element("div", { role: "textbox" }),
      retained,
    ]) {
      expect(isTextEntryTarget(target), target.outerHTML).toBe(true)
    }
    for (const target of [element("div"), element("button"), element("input", { type: "checkbox" })]) {
      expect(isTextEntryTarget(target), target.outerHTML).toBe(false)
    }
  })

  test("does not restore when another focusable control owns focus", () => {
    const { root, chat, random } = createTree()

    for (const activeElement of [
      element("div", { tabindex: "0" }, root),
      element("button", { tabindex: "-1" }, root),
      element("a", { href: "/projects", tabindex: "-1" }, root),
    ]) {
      expect(resolveChatFocusAction({
        trigger: "pointer",
        activeElement,
        pointerStartTarget: random,
        pointerEndTarget: random,
        root,
        fallback: chat,
        hasActiveOverlay: false,
        hasActiveSelection: false,
      }), activeElement.outerHTML).toBe("none")
    }
  })

  test("detects active text selections", () => {
    expect(hasActiveTextSelection({ isCollapsed: false, toString: () => "selected text" } as Selection)).toBe(true)
    expect(hasActiveTextSelection({ isCollapsed: true, toString: () => "selected text" } as Selection)).toBe(false)
    expect(hasActiveTextSelection({ isCollapsed: false, toString: () => "   " } as Selection)).toBe(false)
  })

  test("restores chat input after clicking a random non-focusable area", () => {
    const { root, chat, random } = createTree()

    expect(resolveChatFocusAction({
      trigger: "pointer",
      activeElement: null,
      pointerStartTarget: random,
      pointerEndTarget: random,
      root,
      fallback: chat,
      hasActiveOverlay: false,
      hasActiveSelection: false,
    })).toBe("restore")
  })

  test("restores chat input after clicking a button that took focus", () => {
    const { root, chat, button } = createTree()

    expect(resolveChatFocusAction({
      trigger: "pointer",
      activeElement: button,
      pointerStartTarget: button,
      pointerEndTarget: button,
      root,
      fallback: chat,
      hasActiveOverlay: false,
      hasActiveSelection: false,
    })).toBe("restore")
  })

  test("does not restore when another input owns focus", () => {
    const { root, chat, random, otherInput } = createTree()

    expect(resolveChatFocusAction({
      trigger: "pointer",
      activeElement: otherInput,
      pointerStartTarget: random,
      pointerEndTarget: random,
      root,
      fallback: chat,
      hasActiveOverlay: false,
      hasActiveSelection: false,
    })).toBe("none")
  })

  test("does not restore when transcript text is being selected", () => {
    const { root, chat, transcriptText } = createTree()

    expect(resolveChatFocusAction({
      trigger: "pointer",
      activeElement: null,
      pointerStartTarget: transcriptText,
      pointerEndTarget: transcriptText,
      root,
      fallback: chat,
      hasActiveOverlay: false,
      hasActiveSelection: true,
    })).toBe("none")
  })

  test("detects active overlays from the document and skips restore while open", () => {
    const { root, chat, random } = createTree()
    element("div", { [FOCUS_FALLBACK_IGNORE_ATTRIBUTE]: "", "data-state": "open" }, document.body)

    expect(hasActiveFocusOverlay(document)).toBe(true)
    expect(resolveChatFocusAction({
      trigger: "pointer",
      activeElement: null,
      pointerStartTarget: random,
      pointerEndTarget: random,
      root,
      fallback: chat,
      hasActiveOverlay: hasActiveFocusOverlay(document),
      hasActiveSelection: false,
    })).toBe("none")
  })

  test("focuses chat input on escape when composer is unfocused and idle", () => {
    const { chat, random } = createTree()

    expect(resolveChatFocusAction({
      trigger: "escape",
      activeElement: random,
      fallback: chat,
      hasActiveOverlay: false,
      canCancel: false,
      defaultPrevented: false,
    })).toBe("escape-focus")
  })

  test("does not focus chat input on escape when composer is already focused", () => {
    const { chat } = createTree()

    expect(resolveChatFocusAction({
      trigger: "escape",
      activeElement: chat,
      fallback: chat,
      hasActiveOverlay: false,
      canCancel: false,
      defaultPrevented: false,
    })).toBe("none")
  })

  test("does not focus chat input on escape while a turn is cancelable", () => {
    const { chat, random } = createTree()

    expect(resolveChatFocusAction({
      trigger: "escape",
      activeElement: random,
      fallback: chat,
      hasActiveOverlay: false,
      canCancel: true,
      defaultPrevented: false,
    })).toBe("none")
  })

  test("does not focus chat input on escape when an overlay is open", () => {
    const { chat, random } = createTree()

    expect(resolveChatFocusAction({
      trigger: "escape",
      activeElement: random,
      fallback: chat,
      hasActiveOverlay: true,
      canCancel: false,
      defaultPrevented: false,
    })).toBe("none")
  })

  test("does not focus chat input on escape when the event was already handled", () => {
    const { chat, random } = createTree()

    expect(resolveChatFocusAction({
      trigger: "escape",
      activeElement: random,
      fallback: chat,
      hasActiveOverlay: false,
      canCancel: false,
      defaultPrevented: true,
    })).toBe("none")
  })
})
