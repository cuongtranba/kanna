import { z } from "zod"

export const remoteMcpOriginSchema = z.object({
  kind: z.literal("remote_mcp"),
  clientId: z.string(),
  clientName: z.string().optional(),
  via: z.enum(["oauth", "password"]),
  tool: z.string(),
  callId: z.string(),
})

export const peerChatOriginSchema = z.object({
  kind: z.literal("peer_chat"),
  fromChatId: z.string(),
  fromTitle: z.string(),
  fromProjectId: z.string(),
  fromProjectTitle: z.string(),
  messageId: z.string(),
  fromRunId: z.string().optional(),
  fromSubagentName: z.string().optional(),
  inReplyTo: z.string().optional(),
})

export const claudeCloudOriginSchema = z.object({ kind: z.literal("claude_cloud") })

export const commandOriginSchema = z.discriminatedUnion("kind", [remoteMcpOriginSchema, peerChatOriginSchema, claudeCloudOriginSchema])

