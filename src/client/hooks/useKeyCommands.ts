import { useEffect } from "react"
import type { KeybindingsSnapshot } from "#shared/types.ts"
import { runKeyCommand, type KeyCommandTable } from "#client/lib/keybindings.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"

export function useKeyCommands(
  table: KeyCommandTable,
  keybindings: KeybindingsSnapshot | null,
  dom: DomPort = domAdapter,
): void {
  useEffect(() => {
    return dom.addWindowListener("keydown", (event) => {
      runKeyCommand(table, keybindings, event)
    })
  }, [dom, keybindings, table])
}
