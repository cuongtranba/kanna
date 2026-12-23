import type { ReactNode } from "react"
import { act } from "react"
import { $getRoot, type LexicalEditor } from "lexical"
import { LexicalComposer } from "@lexical/react/LexicalComposer"
import { ContentEditable } from "@lexical/react/LexicalContentEditable"
import { EditorRefPlugin } from "@lexical/react/LexicalEditorRefPlugin"
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary"
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin"
import { buildKannaEditorConfig } from "#client/components/lexical/config.ts"
import { KANNA_COMPOSER_NODES } from "#client/components/lexical/nodes/index.ts"
import { serializeEditorToWire } from "#client/components/lexical/serialize/editorToWireString.ts"
import { renderForLoopCheck } from "#client/lib/testing/renderForLoopCheck.tsx"
import { ChatTabScopedStore } from "#client/stores/chatTabScopedStore.ts"

export interface MountedComposer {
  editor: LexicalEditor
  type: (text: string) => Promise<void>
  text: () => string
}

export async function renderInComposer(plugin: ReactNode): Promise<MountedComposer> {
  const editorRef: { current: LexicalEditor | null } = { current: null }
  const { thrown } = await renderForLoopCheck(
    <ChatTabScopedStore.Provider init={undefined}>
      <LexicalComposer initialConfig={buildKannaEditorConfig({ namespace: "test-composer", nodes: KANNA_COMPOSER_NODES })}>
        <RichTextPlugin contentEditable={<ContentEditable />} ErrorBoundary={LexicalErrorBoundary} />
        <EditorRefPlugin editorRef={editorRef} />
        {plugin}
      </LexicalComposer>
    </ChatTabScopedStore.Provider>,
  )
  if (thrown !== null) throw thrown
  const editor = editorRef.current
  if (editor === null) throw new Error("the composer mounted without an editor")

  return {
    editor,
    type: async (text) => {
      await act(async () => {
        editor.update(() => {
          $getRoot().selectEnd().insertText(text)
        })
      })
    },
    text: () => serializeEditorToWire(editor).text,
  }
}
