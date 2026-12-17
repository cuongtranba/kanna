
import type { WebSocketPort } from "#client/ports/webSocketPort.ts"

export const webSocketAdapter: WebSocketPort = {
  CONNECTING: WebSocket.CONNECTING,
  OPEN: WebSocket.OPEN,
  CLOSING: WebSocket.CLOSING,
  CLOSED: WebSocket.CLOSED,

  create(url: string) {
    return new WebSocket(url)
  },
}
