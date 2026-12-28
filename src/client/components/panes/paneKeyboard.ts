import type { KeybindingActionIn } from "#shared/app-settings-types.ts"
import type { KeyCommandTable } from "#client/lib/keybindings.ts"
import type { PaneDirection, SplitPosition } from "#client/lib/paneTree/index.ts"


export type PaneCommand =
  | { kind: "focus"; direction: PaneDirection }
  | { kind: "resize"; direction: PaneDirection }
  | { kind: "split"; position: SplitPosition }
  | { kind: "closeTab" }
  | { kind: "cycleTab"; delta: 1 | -1 }

type PaneKeyAction = Exclude<KeybindingActionIn<"panes">, "openTabSwitcher" | "jumpToPaneTab">

const PANE_COMMANDS: Readonly<Record<PaneKeyAction, PaneCommand>> = {
  focusPaneLeft: { kind: "focus", direction: "left" },
  focusPaneRight: { kind: "focus", direction: "right" },
  focusPaneUp: { kind: "focus", direction: "up" },
  focusPaneDown: { kind: "focus", direction: "down" },
  resizePaneLeft: { kind: "resize", direction: "left" },
  resizePaneRight: { kind: "resize", direction: "right" },
  resizePaneUp: { kind: "resize", direction: "up" },
  resizePaneDown: { kind: "resize", direction: "down" },
  splitPaneRight: { kind: "split", position: "right" },
  splitPaneDown: { kind: "split", position: "bottom" },
  closePaneTab: { kind: "closeTab" },
  nextPaneTab: { kind: "cycleTab", delta: 1 },
  previousPaneTab: { kind: "cycleTab", delta: -1 },
}

export function paneKeyCommands(run: (command: PaneCommand) => void): KeyCommandTable {
  return Object.fromEntries(Object.entries(PANE_COMMANDS).map(([action, command]) => [action, () => {
    run(command)
    return true
  }]))
}
