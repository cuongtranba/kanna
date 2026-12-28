import { useMemo } from "react"
import type { KeybindingsSnapshot } from "#shared/types.ts"
import type { KeyCommandTable } from "#client/lib/keybindings.ts"
import { canToggleQuickSwitcher } from "#client/lib/quickSwitcher.ts"
import { useQuickSwitcherStore } from "#client/stores/quickSwitcherStore.ts"
import { useKeyCommands } from "#client/hooks/useKeyCommands.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"

export function useQuickSwitcherHotkey(
  keybindings: KeybindingsSnapshot | null,
  dom: DomPort = domAdapter,
): void {
  const toggleSwitcher = useQuickSwitcherStore((state) => state.toggleSwitcher)
  const commands = useMemo((): KeyCommandTable => ({
    openProjectSwitcher: (event) => {
      if (!canToggleQuickSwitcher(event)) return false
      toggleSwitcher()
      return true
    },
  }), [toggleSwitcher])
  useKeyCommands(commands, keybindings, dom)
}
