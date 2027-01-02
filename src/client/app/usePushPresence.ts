import { useEffect } from "react"
import { PRESENCE_RENEW_MS } from "#shared/notifications.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { pushAdapter } from "#client/adapters/push.adapter.ts"
import { timerAdapter } from "#client/adapters/timer.adapter.ts"
import type { KannaSocket } from "#client/app/socket.ts"
import { isBrowserUnfocused } from "#client/lib/chatSounds.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import type { PushPort } from "#client/ports/pushPort.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"

export interface PushPresencePorts {
  dom: DomPort
  timer: TimerPort
  push: Pick<PushPort, "closeNotifications">
}

const PRODUCTION_PORTS: PushPresencePorts = { dom: domAdapter, timer: timerAdapter, push: pushAdapter }

function onAttentionChange(dom: DomPort, handler: () => void): () => void {
  const stops = [
    dom.addDocumentListener("visibilitychange", handler),
    dom.addWindowListener("focus", handler),
    dom.addWindowListener("blur", handler),
    dom.addWindowListener("pageshow", handler),
  ]
  return () => { for (const stop of stops) stop() }
}

export function usePushPresence(
  socket: Pick<KannaSocket, "notify" | "onStatus">,
  pathname: string,
  ports: PushPresencePorts = PRODUCTION_PORTS,
): void {
  const { dom, timer, push } = ports

  useEffect(() => {
    let connected = false
    const report = () => {
      if (connected) socket.notify({ type: "push.setPresence", inFront: !isBrowserUnfocused(dom) })
    }
    const stopStatus = socket.onStatus((status) => {
      connected = status === "connected"
      report()
    })
    const stopAttention = onAttentionChange(dom, report)
    const renewal = timer.setInterval(() => {
      if (!isBrowserUnfocused(dom)) report()
    }, PRESENCE_RENEW_MS)
    return () => {
      stopStatus()
      stopAttention()
      timer.clearInterval(renewal)
    }
  }, [dom, socket, timer])

  useEffect(() => {
    const closeRead = () => {
      if (!isBrowserUnfocused(dom)) runDetached("close read device notifications", push.closeNotifications(pathname))
    }
    closeRead()
    return onAttentionChange(dom, closeRead)
  }, [dom, pathname, push])
}
