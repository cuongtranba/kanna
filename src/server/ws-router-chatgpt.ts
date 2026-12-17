import { hasAuthorizationResult, withoutIdTokenHint } from "./chatgpt/chatgpt-oauth"
import type { ChatGptAdvisor } from "./chatgpt/chatgpt-advisor"
import type { LoopbackCallbackCatcher } from "./mcp-oauth-callback.adapter"
import type { ClientCommand, ServerEnvelope } from "#shared/protocol.ts"
import { ackResult } from "./ws-router-ack"

const NOT_AVAILABLE = "ChatGPT sign-in is not available on this server"
const NOT_A_REDIRECT = "That is not a sign-in redirect address: paste the whole address from the browser, including its code= or error= part."

export interface ChatGptCommandPorts {
  chatgpt: ChatGptAdvisor | undefined
  callback: Pick<LoopbackCallbackCatcher, "arm">
  port: number
  send: (envelope: ServerEnvelope) => void
}

export async function handleChatGptCommand(ports: ChatGptCommandPorts, command: ClientCommand, id: string): Promise<boolean> {
  if (!command.type.startsWith("chatgpt.")) return false
  const { chatgpt, send } = ports
  if (chatgpt === undefined) throw new Error(NOT_AVAILABLE)
  switch (command.type) {
    case "chatgpt.status": {
      send(ackResult(id, command, chatgpt.overview()))
      return true
    }
    case "chatgpt.startLogin": {
      const start = await chatgpt.beginLogin({ newAccount: command.newAccount, port: ports.port })
      send(ackResult(id, command, {
        authorizeUrl: withoutIdTokenHint(start.authorizeUrl),
        redirectUri: start.redirectUri,
        callbackListening: ports.callback.arm(ports.port),
        reauthorizing: start.reauthorizing,
      }))
      return true
    }
    case "chatgpt.completeLogin": {
      const callbackUrl = command.callbackUrl.trim()
      send(ackResult(id, command, hasAuthorizationResult(callbackUrl)
        ? await chatgpt.completeLogin(callbackUrl)
        : { kind: "failed", message: NOT_A_REDIRECT }))
      return true
    }
    case "chatgpt.select": {
      send(ackResult(id, command, { ok: await chatgpt.select(command.profileId) }))
      return true
    }
    case "chatgpt.logout": {
      send(ackResult(id, command, await chatgpt.logout()))
      return true
    }
    default:
      return false
  }
}
