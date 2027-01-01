import type { z } from "zod"
import type {
  commandOriginSchema,
  peerChatOriginSchema,
  remoteMcpOriginSchema,
} from "#shared/command-origin.schema.ts"
export type RemoteMcpOrigin = z.output<typeof remoteMcpOriginSchema>

export type PeerChatOrigin = z.output<typeof peerChatOriginSchema>

export type CommandOrigin = z.output<typeof commandOriginSchema>

export const PASSWORD_CLIENT_ID = "password"

export function remoteMcpVia(clientId: string): RemoteMcpOrigin["via"] {
  return clientId === PASSWORD_CLIENT_ID ? "password" : "oauth"
}

export function isPeerChatOrigin(origin: CommandOrigin | undefined): origin is PeerChatOrigin {
  return origin?.kind === "peer_chat"
}

export function originClientLabel(origin: RemoteMcpOrigin): string {
  const name = origin.clientName?.trim()
  return name ? name : origin.clientId
}

export function messageAuthorLabel(origin: CommandOrigin | undefined): string {
  return origin?.kind === "peer_chat" ? origin.fromTitle : "You"
}

export function originLabel(origin: CommandOrigin): string {
  if (origin.kind === "peer_chat") return `from session · ${origin.fromTitle}`
  if (origin.kind === "claude_cloud") return "sent in Claude"
  return `via MCP · ${originClientLabel(origin)}`
}

export function originDetail(origin: CommandOrigin): string {
  if (origin.kind === "peer_chat") {
    return `chat ${origin.fromChatId} · project ${origin.fromProjectTitle} · message ${origin.messageId}`
  }
  if (origin.kind === "claude_cloud") return "typed in the Claude cloud session of this chat"
  return `client ${origin.clientId} · tool ${origin.tool} · call ${origin.callId}`
}
