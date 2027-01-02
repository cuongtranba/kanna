import { StateMarkLabel } from "#client/components/ui/state-mark.tsx"
import { workflowStatusLabel, workflowStatusTone } from "#client/lib/statusLabel.ts"
import type { WorkflowStatus } from "#shared/workflow-types.ts"

export function WorkflowStatusPill({ status }: { status: WorkflowStatus }) {
  return <StateMarkLabel tone={workflowStatusTone(status)} label={workflowStatusLabel(status)} working={status === "running"} />
}
