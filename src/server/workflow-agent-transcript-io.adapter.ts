import { join } from "node:path"
import { liveRunRoot } from "#server/workflow-watch-io.adapter.ts"
import { agentTranscriptFileName, readJsonlLinesAt } from "#server/subagent-transcript-io.adapter.ts"

export function readWorkflowAgentTranscriptLines(
  workflowsDir: string,
  runId: string,
  agentId: string,
): string[] {
  return readJsonlLinesAt(join(liveRunRoot(workflowsDir), runId, agentTranscriptFileName(agentId)))
}
