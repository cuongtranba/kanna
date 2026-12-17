import { useEffect } from "react"
import type { KeybindingsSnapshot } from "#shared/types.ts"
import { shouldToggleQuickSwitcher } from "#client/lib/quickSwitcher.ts"
import { useQuickSwitcherStore } from "#client/stores/quickSwitcherStore.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"

export function useQuickSwitcherHotkey(
  keybindings: KeybindingsSnapshot | null,
  dom: DomPort = domAdapter,
): void {
  const toggleSwitcher = useQuickSwitcherStore((state) => state.toggleSwitcher)

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (!shouldToggleQuickSwitcher(keybindings, event)) return
      event.preventDefault()
      toggleSwitcher()
    }

    return dom.addWindowListener("keydown", handleKeyDown)
  }, [dom, keybindings, toggleSwitcher])
}
