
import type {
  OAuthTokens,
  OAuthClientInformationFull,
  AuthorizationServerMetadata,
} from "@modelcontextprotocol/sdk/shared/auth.js"

export const MCP_SERVER_TRANSPORTS = ["stdio", "http", "sse", "ws"] as const
export type McpServerTransport = (typeof MCP_SERVER_TRANSPORTS)[number]

export type McpServerTestResult =
  | { status: "untested" }
  | { status: "pending"; startedAt: string }
  | { status: "ok"; testedAt: string; toolCount: number }
  | { status: "error"; testedAt: string; message: string }

export interface McpOAuthFlowState {
  codeVerifier: string
  state: string
  issuer: string
  authorizationUrl: string
  metadata: AuthorizationServerMetadata
}

export interface McpOAuthPreRegisteredClient {
  clientId: string
  clientSecret?: string
  callbackPort?: number
}

export const MCP_OAUTH_DEFAULT_CALLBACK_PORT = 8765
export const MCP_OAUTH_CALLBACK_PATH = "/callback"

export function mcpOAuthCallbackPort(preRegisteredClient?: Pick<McpOAuthPreRegisteredClient, "callbackPort">): number {
  return preRegisteredClient?.callbackPort ?? MCP_OAUTH_DEFAULT_CALLBACK_PORT
}

export function mcpOAuthRedirectUri(preRegisteredClient?: Pick<McpOAuthPreRegisteredClient, "callbackPort">): string {
  return `http://localhost:${mcpOAuthCallbackPort(preRegisteredClient)}${MCP_OAUTH_CALLBACK_PATH}`
}

export interface McpOAuthState {
  enabled: boolean
  status: "unauthenticated" | "authenticated" | "error"
  errorMessage?: string
  issuer?: string
  metadata?: AuthorizationServerMetadata
  clientByIssuer?: Record<string, OAuthClientInformationFull>
  preRegisteredClient?: McpOAuthPreRegisteredClient
  tokens?: OAuthTokens
  obtainedAt?: number
  flow?: McpOAuthFlowState
}

interface McpServerBase {
  id: string
  name: string
  enabled: boolean
  skills?: boolean
  createdAt: string
  updatedAt: string
  lastTest: McpServerTestResult
}

export interface McpServerStdioFields {
  transport: "stdio"
  command: string
  args: string[]
  env: Record<string, string>
  cwd?: string
}

export interface McpServerNetworkFields {
  transport: "http" | "sse" | "ws"
  url: string
  headers: Record<string, string>
  oauth?: McpOAuthState
}

export type McpServerConfig =
  | (McpServerBase & McpServerStdioFields)
  | (McpServerBase & McpServerNetworkFields)

export type McpServerInput =
  | (McpServerStdioFields & { name: string; enabled?: boolean; skills?: boolean })
  | (McpServerNetworkFields & { name: string; enabled?: boolean; skills?: boolean })

export type McpServerPatch = Partial<{
  name: string
  enabled: boolean
  skills: boolean
  transport: McpServerTransport
  command: string
  args: string[]
  env: Record<string, string>
  cwd: string | undefined
  url: string
  headers: Record<string, string>
  oauth: McpOAuthState
}>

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
