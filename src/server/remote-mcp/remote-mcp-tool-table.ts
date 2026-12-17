import { boardTools } from "#server/remote-mcp/remote-mcp-tools-boards.ts"
import { chatTools } from "#server/remote-mcp/remote-mcp-tools-chat.ts"
import { cronTools } from "#server/remote-mcp/remote-mcp-tools-cron.ts"
import { fileTools } from "#server/remote-mcp/remote-mcp-tools-files.ts"
import { genericTools } from "#server/remote-mcp/remote-mcp-tools-generic.ts"
import { gitTools } from "#server/remote-mcp/remote-mcp-tools-git.ts"
import { operationTools } from "#server/remote-mcp/remote-mcp-tools-operations.ts"
import { observabilityTools } from "#server/remote-mcp/remote-mcp-tools-observability.ts"
import { projectTools } from "#server/remote-mcp/remote-mcp-tools-projects.ts"
import { settingsTools } from "#server/remote-mcp/remote-mcp-tools-settings.ts"
import { systemTools } from "#server/remote-mcp/remote-mcp-tools-system.ts"
import type { RemoteTool } from "#server/remote-mcp/remote-mcp-tool-spec.ts"

export const REMOTE_TOOLS: readonly RemoteTool[] = [
  ...genericTools,
  ...projectTools,
  ...chatTools,
  ...operationTools,
  ...gitTools,
  ...boardTools,
  ...cronTools,
  ...settingsTools,
  ...observabilityTools,
  ...fileTools,
  ...systemTools,
]
