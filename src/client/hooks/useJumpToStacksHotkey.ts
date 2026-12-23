import { useEffect } from "react"
import type { KeybindingsSnapshot } from "#shared/types.ts"
import { advanceKeySequence, bindingHasModifier, getBindingsForAction, type KeySequenceProgress } from "#client/lib/keybindings.ts"
import { isTerminalEventTarget } from "#client/lib/quickSwitcher.ts"
import { isTypingTarget } from "#client/components/panes/paneKeyboard.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"

function isTextEntryTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (isTypingTarget(target) || isTerminalEventTarget(target))
}

export function useJumpToStacksHotkey(
  keybindings: KeybindingsSnapshot | null,
  onJump: () => void,
  dom: DomPort = domAdapter,
): void {
  useEffect(() => {
    const bindings = getBindingsForAction(keybindings, "jumpToStacks")
    const modifierBindings = bindings.filter((binding) => bindingHasModifier(binding))
    let progress: KeySequenceProgress | null = null

    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) {
        progress = null
        return
      }
      const typing = isTextEntryTarget(event.target)
      const step = advanceKeySequence(typing ? modifierBindings : bindings, typing ? null : progress, event)
      progress = step.progress
      if (!step.completed) return
      event.preventDefault()
      onJump()
    }

    return dom.addWindowListener("keydown", handleKeyDown)
  }, [dom, keybindings, onJump])
}
