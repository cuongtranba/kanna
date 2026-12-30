import { useEffect, type RefObject } from "react"
import type { LexicalEditor, SerializedEditorState } from "lexical"
import { $createParagraphNode, $createTextNode, $getRoot, $getSelection, $isRangeSelection, CLEAR_HISTORY_COMMAND } from "lexical"
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext"
import type { SubmitPayload } from "#client/components/lexical/plugins/index.ts"
import { serializeEditorToWire } from "#client/components/lexical/serialize/editorToWireString.ts"
import { log } from "#shared/log.ts"

export interface ComposerEditorHandle {
  clearEditor: () => void
  readEditorState: () => SerializedEditorState
  hydrateFromDraft: (lexicalState: SerializedEditorState | null, text: string | null) => void
  readCurrentPayload: () => SubmitPayload
  focusEditor: () => void
  insertText: (text: string) => void
  forgetHistory: () => void
}

function showText(editor: LexicalEditor, text: string | null): void {
  editor.update(() => {
    const root = $getRoot()
    root.clear()
    const paragraph = $createParagraphNode()
    if (text) paragraph.append($createTextNode(text))
    root.append(paragraph)
  })
}

export function EditorHandlePlugin({ editorRef }: { editorRef: RefObject<ComposerEditorHandle | null> }): null {
  const [editor] = useLexicalComposerContext()

  useEffect(() => {
    editorRef.current = {
      clearEditor: () => showText(editor, null),
      hydrateFromDraft: (lexicalState, text) => {
        if (lexicalState) {
          try {
            editor.setEditorState(editor.parseEditorState(lexicalState))
            return
          } catch (error) {
            log.error("[Composer] Draft restore failed, falling back to plain text:", String(error))
          }
        }
        showText(editor, text)
      },
      insertText: (text) => {
        editor.update(() => {
          const selection = $getSelection()
          const target = $isRangeSelection(selection) ? selection : $getRoot().selectEnd()
          const existing = $getRoot().getTextContent()
          target.insertText(existing.length > 0 && !/\s$/.test(existing) ? ` ${text}` : text)
        })
      },
      readCurrentPayload: () => serializeEditorToWire(editor),
      readEditorState: () => editor.getEditorState().toJSON(),
      focusEditor: () => {
        editor.focus(() => {
          const root = editor.getRootElement()
          if (root && !root.contains(root.ownerDocument.activeElement)) root.focus({ preventScroll: true })
        })
      },
      forgetHistory: () => {
        editor.dispatchCommand(CLEAR_HISTORY_COMMAND, undefined)
      },
    }

    return () => {
      editorRef.current = null
    }
  }, [editor, editorRef])

  return null
}

export function EditorEditabilityPlugin({ isDisabled }: { isDisabled: boolean }): null {
  const [editor] = useLexicalComposerContext()

  useEffect(() => {
    editor.setEditable(!isDisabled)
  }, [editor, isDisabled])

  return null
}

export function EditorTextTracker({ onTextChange }: { onTextChange: (text: string) => void }): null {
  const [editor] = useLexicalComposerContext()

  useEffect(() => {
    onTextChange(serializeEditorToWire(editor).text)
    return editor.registerUpdateListener(() => onTextChange(serializeEditorToWire(editor).text))
  }, [editor, onTextChange])

  return null
}
