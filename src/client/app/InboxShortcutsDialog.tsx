import { useCallback, useMemo } from "react"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "#client/components/ui/dialog.tsx"
import { Kbd, KbdGroup } from "#client/components/ui/kbd.tsx"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { INBOX_SHORTCUT_ACTIONS, inboxShortcutLabel } from "#client/lib/inboxKeyboard.ts"
import { formatBindingKeys, getResolvedKeybindings } from "#client/lib/keybindings.ts"
import { isMacUserAgent } from "#client/lib/quickSwitcher.ts"
import { selectShortcutsOpen, useInboxStore } from "#client/stores/inboxStore.ts"
import { selectKeybindings, useKannaStateStore } from "#client/stores/kannaStateStore.ts"

export function InboxShortcutsDialog() {
  const open = useInboxStore(selectShortcutsOpen)
  const keybindings = useKannaStateStore(selectKeybindings)
  const rows = useMemo(() => {
    const isMac = isMacUserAgent(domAdapter.getUserAgent())
    const resolved = getResolvedKeybindings(keybindings)
    return INBOX_SHORTCUT_ACTIONS.map((action) => ({
      action,
      label: inboxShortcutLabel(action),
      combos: (resolved.bindings[action] ?? []).map((binding) => formatBindingKeys(binding, isMac)),
    }))
  }, [keybindings])
  const handleOpenChange = useCallback((next: boolean) => useInboxStore.getState().setShortcutsOpen(next), [])
  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Inbox shortcuts</DialogTitle>
          <DialogDescription>They work on the Inbox page while you are not typing in a box.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <ul className="divide-y divide-border">
            {rows.map((row) => (
              <li key={row.action} className="flex items-center justify-between gap-4 py-2 text-sm text-foreground">
                <span>{row.label}</span>
                <span className="flex items-center gap-2">
                  {row.combos.map((keys) => (
                    <KbdGroup key={keys.join("+")}>
                      {keys.map((key) => (
                        <Kbd key={key}>{key}</Kbd>
                      ))}
                    </KbdGroup>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}
