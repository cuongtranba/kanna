import { StateMarkLabel } from "./state-mark"
import { workflowStatusLabel, workflowStatusTone } from "#client/lib/statusLabel.ts"
import type { WorkflowStatus } from "#shared/workflow-types.ts"

export function WorkflowStatusPill({ status }: { status: WorkflowStatus }) {
  return <StateMarkLabel tone={workflowStatusTone(status)} label={workflowStatusLabel(status)} />
}
