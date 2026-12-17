import type { SubagentRunStatus } from "../../../shared/subagent-types"

export const INSPECTOR_ICON_STROKE = 1.7

export const INSPECTOR_ROW = "rounded-[9px] transition-colors duration-150 hover:bg-row-hover motion-reduce:transition-none"

export const INSPECTOR_PRESSABLE_ROW = "rounded-[9px] transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none"

export const INSPECTOR_META = "text-13 text-muted-foreground"

export const INSPECTOR_EMPTY = "px-2.5 text-sm text-muted-foreground"

export const INSPECTOR_CHIP = "inline-flex items-center rounded-full bg-chip px-2 py-0.5 text-xs text-muted-foreground"

export const DIFF_ADD_TEXT = "text-diff-add"

export const DIFF_DEL_TEXT = "text-diff-del"

export const DIFF_PATCH_TOKENS = "[--diffs-bg-addition-override:var(--diff-add-bg)] [--diffs-bg-deletion-override:var(--diff-del-bg)] [--diffs-addition-color-override:var(--diff-add)] [--diffs-deletion-color-override:var(--diff-del)] [--diffs-fg-number-addition-override:var(--diff-add)] [--diffs-fg-number-deletion-override:var(--diff-del)]"

export const RUN_STATUS_TEXT: Readonly<Record<SubagentRunStatus, string>> = {
  running: "text-status-running",
  completed: "text-status-done",
  failed: "text-destructive-text",
  cancelled: "text-status-text",
}
