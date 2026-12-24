import type { z } from "zod"
import type {
  mcpOAuthFlowStateSchema,
  mcpOAuthPreRegisteredClientSchema,
  mcpOAuthStateSchema,
  mcpServerConfigSchema,
  mcpServerInputSchema,
  mcpServerNetworkFieldsSchema,
  mcpServerPatchSchema,
  mcpServerStdioFieldsSchema,
  mcpServerTestResultSchema,
} from "#shared/mcp-types.schema.ts"

export const MCP_SERVER_TRANSPORTS = ["stdio", "http", "sse", "ws"] as const
export type McpServerTransport = (typeof MCP_SERVER_TRANSPORTS)[number]

export type McpServerTestResult = z.output<typeof mcpServerTestResultSchema>

export type McpOAuthFlowState = z.output<typeof mcpOAuthFlowStateSchema>

export type McpOAuthPreRegisteredClient = z.output<typeof mcpOAuthPreRegisteredClientSchema>

export const MCP_OAUTH_DEFAULT_CALLBACK_PORT = 8765
export const MCP_OAUTH_CALLBACK_PATH = "/callback"

export function mcpOAuthCallbackPort(preRegisteredClient?: Pick<McpOAuthPreRegisteredClient, "callbackPort">): number {
  return preRegisteredClient?.callbackPort ?? MCP_OAUTH_DEFAULT_CALLBACK_PORT
}

export function mcpOAuthRedirectUri(preRegisteredClient?: Pick<McpOAuthPreRegisteredClient, "callbackPort">): string {
  return `http://localhost:${mcpOAuthCallbackPort(preRegisteredClient)}${MCP_OAUTH_CALLBACK_PATH}`
}

export type McpOAuthState = z.output<typeof mcpOAuthStateSchema>

type McpServerInputIdentityKey = "name" | "enabled" | "skills"

export type McpServerStdioFields = Omit<z.output<typeof mcpServerStdioFieldsSchema>, McpServerInputIdentityKey>

export type McpServerNetworkFields = Omit<z.output<typeof mcpServerNetworkFieldsSchema>, McpServerInputIdentityKey>

export type McpServerConfig = z.output<typeof mcpServerConfigSchema>

export type McpServerInput = z.output<typeof mcpServerInputSchema>

export type McpServerPatch = z.output<typeof mcpServerPatchSchema>

export interface McpValidationError {
  code:
    | "INVALID_NAME"
    | "DUPLICATE_NAME"
    | "RESERVED_NAME"
    | "INVALID_TRANSPORT"
    | "MISSING_COMMAND"
    | "INVALID_URL"
    | "INVALID_HEADER_KEY"
    | "INVALID_ENV_KEY"
    | "NOT_FOUND"
    | "INVALID_OAUTH_TRANSPORT"
  field?: string
  message: string
}
