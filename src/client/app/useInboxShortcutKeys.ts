import { useMemo } from "react"
import type { KeybindingAction } from "#shared/app-settings-types.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { formatBindingKeys, getBindingsForAction, pickPlatformBinding } from "#client/lib/keybindings.ts"
import { isMacUserAgent } from "#client/lib/quickSwitcher.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { selectKeybindings, useKannaStateStore } from "#client/stores/kannaStateStore.ts"

export function useInboxShortcutKeys(action: KeybindingAction, dom: DomPort = domAdapter): readonly string[] {
  const keybindings = useKannaStateStore(selectKeybindings)
  return useMemo(() => {
    const isMac = isMacUserAgent(dom.getUserAgent())
    const binding = pickPlatformBinding(getBindingsForAction(keybindings, action), isMac)
    return binding === null ? [] : formatBindingKeys(binding, isMac)
  }, [action, dom, keybindings])
}
