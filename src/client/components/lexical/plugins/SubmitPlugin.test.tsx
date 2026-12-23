import { describe, expect, it } from "vite-plus/test"
import { act } from "react"
import { $getRoot, KEY_ENTER_COMMAND } from "lexical"
import { $createAttachmentNode, $createMentionNode } from "#client/components/lexical/nodes/index.ts"
import { SubmitPlugin, type SubmitPayload } from "#client/components/lexical/plugins/SubmitPlugin.tsx"
import { makeFakeDomPort } from "#client/adapters/testing/makeFakePorts.ts"
import { renderInComposer, type MountedComposer } from "#client/lib/testing/renderInComposer.tsx"
import type { ChatAttachment } from "#shared/types.ts"

const NOTES: ChatAttachment = {
  id: "att-1",
  kind: "file",
  displayName: "notes.txt",
  absolutePath: "/tmp/notes.txt",
  relativePath: "notes.txt",
  contentUrl: "",
  mimeType: "text/plain",
  size: 100,
}

async function mountSubmit({ disabled = false, dom = makeFakeDomPort() } = {}) {
  const sent: SubmitPayload[] = []
  const composer = await renderInComposer(
    <SubmitPlugin onSubmit={(payload) => { sent.push(payload) }} disabled={disabled} dom={dom} />,
  )
  return { composer, sent }
}

function enter(init: KeyboardEventInit = {}): KeyboardEvent {
  return new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...init })
}

async function pressEnter({ editor }: MountedComposer, init?: KeyboardEventInit) {
  await act(async () => {
    editor.dispatchCommand(KEY_ENTER_COMMAND, enter(init))
  })
}

describe("SubmitPlugin", () => {
  it("sends the composed message on Enter and empties the composer", async () => {
    const { composer, sent } = await mountSubmit()
    await composer.type("hey ")
    await act(async () => {
      composer.editor.update(() => {
        $getRoot().selectEnd().insertNodes([
          $createMentionNode({ mentionKind: "agent", value: "builder", label: "builder" }),
          $createAttachmentNode(NOTES),
        ])
      })
    })
    await pressEnter(composer)

    expect(sent).toEqual([{ text: "hey @agent/builder", attachments: [NOTES] }])
    expect(composer.text()).toBe("")
  })

  it("sends a message that is only an attachment", async () => {
    const { composer, sent } = await mountSubmit()
    await act(async () => {
      composer.editor.update(() => {
        $getRoot().selectEnd().insertNodes([$createAttachmentNode(NOTES)])
      })
    })
    await pressEnter(composer)

    expect(sent).toEqual([{ text: "", attachments: [NOTES] }])
  })

  it("keeps the text and sends nothing while sending is disabled", async () => {
    const { composer, sent } = await mountSubmit({ disabled: true })
    await composer.type("not yet")
    await pressEnter(composer)

    expect(sent).toEqual([])
    expect(composer.text()).toBe("not yet")
  })

  it("inserts a newline on Shift+Enter", async () => {
    const { composer, sent } = await mountSubmit()
    await composer.type("first")
    await pressEnter(composer, { shiftKey: true })
    await composer.type("second")

    expect(sent).toEqual([])
    expect(composer.text()).toBe("first\nsecond")
  })

  it.each([
    ["the event is flagged as composing", { isComposing: true }],
    ["the browser reports the IME process key", { keyCode: 229 }],
  ])("does not send an unfinished IME composition when %s", async (_when, init) => {
    const { composer, sent } = await mountSubmit()
    await composer.type("안녕하세요")
    await pressEnter(composer, init)

    expect(sent).toEqual([])
  })

  it("does not send between compositionstart and compositionend when the Enter event carries no IME flag", async () => {
    const { composer, sent } = await mountSubmit()
    await composer.type("안녕하세요")
    const root = composer.editor.getRootElement()
    await act(async () => { root?.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })) })
    await pressEnter(composer)
    expect(sent).toEqual([])

    await act(async () => { root?.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true })) })
    await pressEnter(composer)
    expect(sent).toHaveLength(1)
  })

  it("leaves Enter to an open typeahead menu", async () => {
    const dom = makeFakeDomPort()
    dom.typeaheadMenuOpen = true
    const { composer, sent } = await mountSubmit({ dom })
    await composer.type("/cle")
    await pressEnter(composer)

    expect(sent).toEqual([])
  })

  it("does not send on Enter from a touch keyboard", async () => {
    const { composer, sent } = await mountSubmit({ dom: makeFakeDomPort({ touchDevice: true }) })
    await composer.type("hello from a phone")
    await pressEnter(composer)

    expect(sent).toEqual([])
  })

  it("sends on Enter from a touch device with a hardware pointer and keyboard", async () => {
    const dom = makeFakeDomPort({ touchDevice: true })
    dom.matchesMediaQuery = (query) => query === "(hover: hover) and (pointer: fine)"
    const { composer, sent } = await mountSubmit({ dom })
    await composer.type("hello from an iPad")
    await pressEnter(composer)

    expect(sent).toHaveLength(1)
  })

  it("sends nothing from a blank composer", async () => {
    const { composer, sent } = await mountSubmit()
    await composer.type("   ")
    await pressEnter(composer)

    expect(sent).toEqual([])
  })

  it("sends once when two Enter events arrive before the composer empties", async () => {
    const { composer, sent } = await mountSubmit()
    await composer.type("줘")
    await act(async () => {
      composer.editor.dispatchCommand(KEY_ENTER_COMMAND, enter())
      composer.editor.dispatchCommand(KEY_ENTER_COMMAND, enter())
    })

    expect(sent).toHaveLength(1)
  })

  it("sends the next message after one was sent", async () => {
    const { composer, sent } = await mountSubmit()
    await composer.type("one")
    await pressEnter(composer)
    await composer.type("two")
    await pressEnter(composer)

    expect(sent.map((payload) => payload.text)).toEqual(["one", "two"])
  })
})
