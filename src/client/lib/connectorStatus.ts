import type { McpServerConfig } from "#shared/types.ts"

export type ConnectorStatus = "off" | "sign-in" | "failed" | "connected" | "untested"

export function connectorStatus(server: McpServerConfig): ConnectorStatus {
  if (!server.enabled) return "off"
  if (server.transport !== "stdio" && server.oauth?.enabled && server.oauth.status !== "authenticated") return "sign-in"
  if (server.lastTest.status === "error") return "failed"
  if (server.lastTest.status === "ok") return "connected"
  return "untested"
}

const CONNECTOR_STATUS_LABELS: Record<ConnectorStatus, string> = {
  off: "Off",
  "sign-in": "Sign in needed",
  failed: "Connection failed",
  connected: "Connected",
  untested: "Not tested",
}

export function connectorStatusLabel(status: ConnectorStatus): string {
  return CONNECTOR_STATUS_LABELS[status]
}

export function connectorNeedsAttention(status: ConnectorStatus): boolean {
  return status === "sign-in" || status === "failed"
}
