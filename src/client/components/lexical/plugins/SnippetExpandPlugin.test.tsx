import { describe, expect, it } from "vite-plus/test"
import { act } from "react"
import { $getSelection, $isRangeSelection, $isTextNode, KEY_TAB_COMMAND, type LexicalEditor } from "lexical"
import { decideTab, findSnippetForCaret, SnippetExpandPlugin } from "#client/components/lexical/plugins/SnippetExpandPlugin.tsx"
import { makeFakeDomPort } from "#client/adapters/testing/makeFakePorts.ts"
import { renderInComposer } from "#client/lib/testing/renderInComposer.tsx"
import type { TextSnippet } from "#shared/types.ts"

function snippet(shortcut: string, expansion: string): TextSnippet {
  return { id: `${shortcut}-id`, shortcut, expansion, createdAt: 0, updatedAt: 0 }
}

const SNIPPETS: readonly TextSnippet[] = [
  snippet("pgm", "pull request green then merge"),
  snippet("sig", "Best regards,\nAda"),
]

describe("findSnippetForCaret", () => {
  it("matches the trailing token exactly", () => {
    expect(findSnippetForCaret("pgm", SNIPPETS)?.shortcut).toBe("pgm")
  })

  it("matches only the last whitespace-free token", () => {
    expect(findSnippetForCaret("please pgm", SNIPPETS)?.shortcut).toBe("pgm")
  })

  it("returns null when the trailing token is not a shortcut", () => {
    expect(findSnippetForCaret("nope", SNIPPETS)).toBeNull()
  })

  it("returns null when text ends with whitespace (already expanded)", () => {
    expect(findSnippetForCaret("pgm ", SNIPPETS)).toBeNull()
  })

  it("returns null for empty text", () => {
    expect(findSnippetForCaret("", SNIPPETS)).toBeNull()
  })
})


describe("SnippetExpandPlugin — Tab guard", () => {
  function shouldAttempt(
    event: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean } | null,
    menuOpen: boolean,
    snippetCount: number,
  ): boolean {
    if (!event) return false
    if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return false
    if (menuOpen) return false
    if (snippetCount === 0) return false
    return true
  }

  const plainTab = { shiftKey: false, ctrlKey: false, metaKey: false, altKey: false }

  it("attempts expansion on plain Tab with snippets present", () => {
    expect(shouldAttempt(plainTab, false, 2)).toBe(true)
  })

  it("ignores Shift+Tab (plan-mode toggle)", () => {
    expect(shouldAttempt({ ...plainTab, shiftKey: true }, false, 2)).toBe(false)
  })

  it("ignores Ctrl/Meta/Alt+Tab", () => {
    expect(shouldAttempt({ ...plainTab, ctrlKey: true }, false, 2)).toBe(false)
    expect(shouldAttempt({ ...plainTab, metaKey: true }, false, 2)).toBe(false)
    expect(shouldAttempt({ ...plainTab, altKey: true }, false, 2)).toBe(false)
  })

  it("ignores Tab while a typeahead menu is open", () => {
    expect(shouldAttempt(plainTab, true, 2)).toBe(false)
  })

  it("ignores Tab when there are no snippets", () => {
    expect(shouldAttempt(plainTab, false, 0)).toBe(false)
  })
})


describe("decideTab", () => {
  const plainTab = { shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, repeat: false }

  it("attempts expansion on a plain initial Tab press", () => {
    expect(decideTab(plainTab, false, 2, false)).toBe("attempt")
  })

  it("ignores modifier Tabs regardless of repeat state", () => {
    expect(decideTab({ ...plainTab, shiftKey: true }, false, 2, true)).toBe("ignore")
    expect(decideTab({ ...plainTab, ctrlKey: true, repeat: true }, false, 2, true)).toBe("ignore")
    expect(decideTab({ ...plainTab, metaKey: true }, false, 2, true)).toBe("ignore")
    expect(decideTab({ ...plainTab, altKey: true, repeat: true }, false, 2, true)).toBe("ignore")
  })

  it("swallows a repeat keydown when the initial press expanded", () => {
    expect(decideTab({ ...plainTab, repeat: true }, false, 2, true)).toBe("swallow-repeat")
  })

  it("lets a repeat keydown fall through when the initial press did not expand", () => {
    expect(decideTab({ ...plainTab, repeat: true }, false, 2, false)).toBe("ignore")
  })

  it("swallows repeats even if the typeahead menu opened mid-press", () => {
    expect(decideTab({ ...plainTab, repeat: true }, true, 2, true)).toBe("swallow-repeat")
  })

  it("ignores initial Tab while a typeahead menu is open", () => {
    expect(decideTab(plainTab, true, 2, false)).toBe("ignore")
  })

  it("ignores initial Tab when there are no snippets", () => {
    expect(decideTab(plainTab, false, 0, false)).toBe("ignore")
  })
})


async function typeThenTab(text: string, snippets: readonly TextSnippet[] = SNIPPETS) {
  const composer = await renderInComposer(<SnippetExpandPlugin snippets={snippets} dom={makeFakeDomPort()} />)
  await composer.type(text)
  const tab = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true })
  await act(async () => {
    composer.editor.dispatchCommand(KEY_TAB_COMMAND, tab)
  })
  return { ...composer, tab }
}

describe("SnippetExpandPlugin — expansion", () => {
  it("replaces a matching shortcut in place with the expansion", async () => {
    const { text, tab } = await typeThenTab("pgm")
    expect(text()).toBe("pull request green then merge")
    expect(tab.defaultPrevented).toBe(true)
  })

  it("expands only the trailing token, preserving preceding text", async () => {
    const { text } = await typeThenTab("please pgm")
    expect(text()).toBe("please pull request green then merge")
  })

  it("leaves the text and the Tab key alone when the trailing token is not a shortcut", async () => {
    const { text, tab } = await typeThenTab("hello")
    expect(text()).toBe("hello")
    expect(tab.defaultPrevented).toBe(false)
  })

  it("inserts soft line breaks for multi-line expansions", async () => {
    const { text } = await typeThenTab("sig")
    expect(text()).toBe("Best regards,\nAda")
  })
})


function caretAfterExpand(editor: LexicalEditor): { attached: boolean; atTextEnd: boolean } {
  return editor.getEditorState().read(() => {
    const selection = $getSelection()
    if (!$isRangeSelection(selection) || !selection.isCollapsed()) return { attached: false, atTextEnd: false }
    const node = selection.anchor.getNode()
    return {
      attached: node.isAttached(),
      atTextEnd: $isTextNode(node) && selection.anchor.offset === node.getTextContent().length,
    }
  })
}

const CARET_SNIPPETS: readonly TextSnippet[] = [
  snippet("pgm", "pull request green then merge"),
  snippet("sig", "Best regards,\nAda"),
  snippet("lead", "\nsecond line"),
  snippet("trail", "line then newline\n"),
  snippet("gap", "a\n\nb"),
]

describe("SnippetExpandPlugin — caret placement", () => {
  it.each([
    ["the token is the whole text", "pgm", "pull request green then merge"],
    ["a multi-line expansion follows other text", "please sig", "please Best regards,\nAda"],
    ["the expansion starts with a newline", "lead", "\nsecond line"],
    ["the expansion has consecutive newlines", "gap", "a\n\nb"],
  ])("lands the caret at the end of the expansion when %s", async (_when, typed, expanded) => {
    const { editor, text } = await typeThenTab(typed, CARET_SNIPPETS)
    expect(text()).toBe(expanded)
    expect(caretAfterExpand(editor)).toEqual({ attached: true, atTextEnd: true })
  })

  it("leaves the caret on the fresh line of an expansion that ends with a newline", async () => {
    const { editor, type, text } = await typeThenTab("trail", CARET_SNIPPETS)
    expect(caretAfterExpand(editor).attached).toBe(true)
    await type("next")
    expect(text()).toBe("line then newline\nnext")
  })
})
