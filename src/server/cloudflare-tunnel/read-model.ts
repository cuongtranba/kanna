import type { CloudflareTunnelRecord } from "#shared/types.ts"
import type { CloudflareTunnelEvent } from "#server/cloudflare-tunnel/events.ts"

export interface ChatTunnelsProjection {
  tunnels: Record<string, CloudflareTunnelRecord>
  liveTunnelId: string | null
}

export function isLiveTunnel(record: CloudflareTunnelRecord): boolean {
  return record.state === "proposed" || record.state === "starting" || record.state === "active"
}

const EMPTY: ChatTunnelsProjection = { tunnels: {}, liveTunnelId: null }

export function deriveChatTunnels(
  events: readonly CloudflareTunnelEvent[],
  chatId?: string,
): ChatTunnelsProjection {
  const tunnels: Record<string, CloudflareTunnelRecord> = {}
  let liveTunnelId: string | null = null

  for (const event of events) {
    if (chatId !== undefined && event.chatId !== chatId) continue
    applyOne(tunnels, event)
    const record = tunnels[event.tunnelId]
    if (record && isLiveTunnel(record)) {
      liveTunnelId = record.tunnelId
    } else if (liveTunnelId === event.tunnelId) {
      liveTunnelId = null
    }
  }

  if (Object.keys(tunnels).length === 0 && liveTunnelId === null) return EMPTY
  return { tunnels, liveTunnelId }
}

function applyOne(tunnels: Record<string, CloudflareTunnelRecord>, event: CloudflareTunnelEvent): void {
  switch (event.kind) {
    case "tunnel_proposed":
      tunnels[event.tunnelId] = {
        tunnelId: event.tunnelId,
        chatId: event.chatId,
        port: event.port,
        state: "proposed",
        url: null,
        error: null,
        proposedAt: event.timestamp,
        activatedAt: null,
        stoppedAt: null,
      }
      return
    case "tunnel_accepted": {
      const existing = tunnels[event.tunnelId]
      if (!existing) return
      tunnels[event.tunnelId] = { ...existing, state: "starting", error: null }
      return
    }
    case "tunnel_active": {
      const existing = tunnels[event.tunnelId]
      if (!existing) return
      tunnels[event.tunnelId] = {
        ...existing,
        state: "active",
        url: event.url,
        activatedAt: event.timestamp,
      }
      return
    }
    case "tunnel_stopped": {
      const existing = tunnels[event.tunnelId]
      if (!existing) return
      tunnels[event.tunnelId] = { ...existing, state: "stopped", stoppedAt: event.timestamp }
      return
    }
    case "tunnel_failed": {
      const existing = tunnels[event.tunnelId]
      if (!existing) return
      tunnels[event.tunnelId] = { ...existing, state: "failed", error: event.error }
      return
    }
    default: {
      const _exhaustive: never = event
      void _exhaustive
      
    }
  }
}
