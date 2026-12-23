import { expect, test } from "vite-plus/test"
import { act } from "react"
import { $getRoot, type SerializedEditorState } from "lexical"
import { $createAttachmentNode, $createMentionNode } from "#client/components/lexical/nodes/index.ts"
import { DraftPersistencePlugin } from "#client/components/lexical/plugins/DraftPersistencePlugin.tsx"
import { renderInComposer } from "#client/lib/testing/renderInComposer.tsx"
import type { ChatAttachment } from "#shared/types.ts"

const IMAGE: ChatAttachment = {
  id: "att-draft-1",
  kind: "image",
  displayName: "draft-img.png",
  absolutePath: "/tmp/draft-img.png",
  relativePath: "draft-img.png",
  contentUrl: "blob:http://localhost/draft",
  mimeType: "image/png",
  size: 512,
}

test("DraftPersistencePlugin reports each edit as text plus a state that restores the draft", async () => {
  const drafts: Array<{ state: SerializedEditorState; text: string }> = []
  const recordDraft = (state: SerializedEditorState, text: string) => { drafts.push({ state, text }) }
  const { editor, type } = await renderInComposer(<DraftPersistencePlugin onChange={recordDraft} />)

  await type("ask ")
  expect(drafts.at(-1)?.text).toBe("ask ")

  await act(async () => {
    editor.update(() => {
      $getRoot().selectEnd().insertNodes([
        $createMentionNode({ mentionKind: "agent", value: "planner", label: "planner" }),
        $createAttachmentNode(IMAGE),
      ])
    })
  })
  const draft = drafts.at(-1)
  if (draft === undefined) throw new Error("no draft was reported")
  expect(draft.text).toBe("ask @agent/planner")

  const restored = editor.parseEditorState(JSON.stringify(draft.state))
  expect(restored.read(() => $getRoot().getTextContent())).toBe("ask @agent/planner")
  expect(JSON.stringify(restored)).toContain(IMAGE.id)
})
