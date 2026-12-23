import type { KeybindingAction, KeybindingsSnapshot } from "#shared/app-settings-types.ts"
import { resolveBoundCommand } from "#client/lib/keybindings.ts"
import type { PaneDirection, SplitPosition } from "#client/lib/paneTree/index.ts"


export type PaneCommand =
  | { kind: "focus"; direction: PaneDirection }
  | { kind: "resize"; direction: PaneDirection }
  | { kind: "split"; position: SplitPosition }
  | { kind: "closeTab" }
  | { kind: "cycleTab"; delta: 1 | -1 }

const PANE_COMMANDS: ReadonlyArray<readonly [KeybindingAction, PaneCommand]> = [
  ["focusPaneLeft", { kind: "focus", direction: "left" }],
  ["focusPaneRight", { kind: "focus", direction: "right" }],
  ["focusPaneUp", { kind: "focus", direction: "up" }],
  ["focusPaneDown", { kind: "focus", direction: "down" }],
  ["resizePaneLeft", { kind: "resize", direction: "left" }],
  ["resizePaneRight", { kind: "resize", direction: "right" }],
  ["resizePaneUp", { kind: "resize", direction: "up" }],
  ["resizePaneDown", { kind: "resize", direction: "down" }],
  ["splitPaneRight", { kind: "split", position: "right" }],
  ["splitPaneDown", { kind: "split", position: "bottom" }],
  ["closePaneTab", { kind: "closeTab" }],
  ["nextPaneTab", { kind: "cycleTab", delta: 1 }],
  ["previousPaneTab", { kind: "cycleTab", delta: -1 }],
]

export function isTypingTarget(
  target: { tagName?: string; isContentEditable?: boolean } | null,
): boolean {
  if (!target) return false
  if (target.isContentEditable) return true

  const tag = target.tagName?.toUpperCase()
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT"
}

export function resolvePaneCommand(
  keybindings: KeybindingsSnapshot | null,
  event: KeyboardEvent,
  typing: boolean,
): PaneCommand | null {
  return resolveBoundCommand(PANE_COMMANDS, keybindings, event, typing)
}
