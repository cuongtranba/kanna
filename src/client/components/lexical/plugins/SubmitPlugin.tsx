import { useEffect, useRef } from "react"
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext"
import {
  COMMAND_PRIORITY_HIGH,
  KEY_ENTER_COMMAND,
  $getRoot,
  $createParagraphNode,
} from "lexical"
import { serializeEditorToWire, type WirePayload } from "#client/components/lexical/serialize/editorToWireString.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { enterSends, isCommittedEnter } from "#client/lib/enterKey.ts"


export type SubmitPayload = WirePayload

export interface SubmitPluginProps {
  onSubmit: (payload: SubmitPayload) => void
  onShortcut?: () => void
  keepsText?: boolean
  disabled: boolean
  dom?: DomPort
}


export function SubmitPlugin({ onSubmit, onShortcut, keepsText = false, disabled, dom = domAdapter }: SubmitPluginProps): null {
  const [editor] = useLexicalComposerContext()
  const isComposingRef = useRef(false)
  const justSubmittedRef = useRef(false)

  useEffect(() => {
    function onCompositionStart() { isComposingRef.current = true }
    function onCompositionEnd() { isComposingRef.current = false }
    let trackedRoot: HTMLElement | null = null

    const unsubscribe = editor.registerRootListener((rootElement, prevRootElement) => {
      prevRootElement?.removeEventListener("compositionstart", onCompositionStart)
      prevRootElement?.removeEventListener("compositionend", onCompositionEnd)
      rootElement?.addEventListener("compositionstart", onCompositionStart)
      rootElement?.addEventListener("compositionend", onCompositionEnd)
      trackedRoot = rootElement
    })

    return () => {
      unsubscribe()
      trackedRoot?.removeEventListener("compositionstart", onCompositionStart)
      trackedRoot?.removeEventListener("compositionend", onCompositionEnd)
    }
  }, [editor])

  useEffect(() => {
    return editor.registerCommand(
      KEY_ENTER_COMMAND,
      (event: KeyboardEvent | null) => {
        if (disabled) return false
        if (!event) return false

        if (isComposingRef.current || dom.hasTypeaheadMenuOpen()) return false

        if (onShortcut && (event.metaKey || event.ctrlKey) && isCommittedEnter(event)) {
          event.preventDefault()
          onShortcut()
          return true
        }

        if (!enterSends(event, dom)) return false

        if (justSubmittedRef.current) return false

        const payload = serializeEditorToWire(editor)
        const canSubmit = payload.text.trim().length > 0 || payload.attachments.length > 0
        if (!canSubmit) return false

        event.preventDefault()

        if (!keepsText) {
          editor.update(() => {
            const root = $getRoot()
            root.clear()
            root.append($createParagraphNode())
          })
        }

        justSubmittedRef.current = true
        queueMicrotask(() => { justSubmittedRef.current = false })

        onSubmit(payload)
        return true
      },
      COMMAND_PRIORITY_HIGH,
    )
  }, [editor, disabled, onSubmit, onShortcut, keepsText, dom])

  return null
}
