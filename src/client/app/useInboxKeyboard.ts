import { useMemo } from "react"
import type { KeybindingActionIn } from "#shared/app-settings-types.ts"
import { isSnoozable } from "#shared/inbox/policy.ts"
import type { InboxThread } from "#shared/inbox/types.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { approveInboxProposal, archiveInboxThreads, toggleInboxThreadUnread } from "#client/lib/inboxActions.ts"
import type { InboxRecord } from "#client/lib/inboxFilter.ts"
import { adjacentThreadId } from "#client/lib/inboxKeyboard.ts"
import type { KeyCommandHandler, KeyCommandTable } from "#client/lib/keybindings.ts"
import { useKeyCommands } from "#client/hooks/useKeyCommands.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { useInboxStore } from "#client/stores/inboxStore.ts"
import { selectKeybindings, useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { useOptionalKannaSocket } from "#client/app/KannaSocketProvider.tsx"

export function useInboxKeyboard(
  records: readonly InboxRecord[],
  selected: InboxThread | null,
  onOpenThread: (threadId: string) => void,
  onCloseDetail: () => void,
  dom: DomPort = domAdapter,
): void {
  const socket = useOptionalKannaSocket()
  const keybindings = useKannaStateStore(selectKeybindings)
  const commands = useMemo((): KeyCommandTable => {
    const selectedId = selected?.id ?? null
    const step = (delta: 1 | -1): KeyCommandHandler => () => {
      const next = adjacentThreadId(records, selectedId, delta)
      if (next === null) return false
      onOpenThread(next)
      return true
    }
    return {
      inboxNextThread: step(1),
      inboxPrevThread: step(-1),
      inboxFocusComposer: () => {
        if (selected === null) return false
        useInboxStore.getState().focusComposer()
        return true
      },
      inboxArchiveThread: () => {
        if (selected === null || selected.state === "archived") return false
        archiveInboxThreads(socket, [selected.id], onCloseDetail)
        return true
      },
      inboxToggleUnread: () => {
        if (selected === null) return false
        toggleInboxThreadUnread(socket, selected)
        return true
      },
      inboxToggleSelect: () => {
        if (selected === null) return false
        useInboxStore.getState().toggleChecked(selected.id)
        return true
      },
      inboxSnoozeThread: () => {
        if (selected === null || !isSnoozable(selected)) return false
        useInboxStore.getState().setSnoozeMenu("detail")
        return true
      },
      inboxApproveProposal: () => {
        if (selected?.proposal?.status !== "open") return false
        approveInboxProposal(socket, selected.id, selected.proposal.id)
        return true
      },
      inboxCloseThread: (event) => {
        if (event.defaultPrevented || useInboxStore.getState().shortcutsOpen) return false
        if (useInboxStore.getState().clearChecked()) return true
        if (selected === null) return false
        onCloseDetail()
        return true
      },
      inboxFocusSearch: () => useInboxStore.getState().focusSearch(),
      inboxShowShortcuts: (_event, typing) => {
        if (typing) return false
        useInboxStore.getState().setShortcutsOpen(true)
        return true
      },
    } satisfies Record<KeybindingActionIn<"inbox">, KeyCommandHandler>
  }, [onCloseDetail, onOpenThread, records, selected, socket])
  useKeyCommands(commands, keybindings, dom)
}
