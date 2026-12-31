import type { CommandOrigin } from "#shared/command-origin.ts"
import type { CardActor } from "#shared/boards/types.ts"

const USER: CardActor = { kind: "user" }

export function cardActorOfOrigin(origin: CommandOrigin | undefined): CardActor {
  if (origin === undefined || origin.kind === "claude_cloud") return USER
  if (origin.kind === "peer_chat") return { kind: "agent", chatId: origin.fromChatId }
  return {
    kind: "remote_mcp",
    clientId: origin.clientId,
    ...(origin.clientName ? { clientName: origin.clientName } : {}),
  }
}
