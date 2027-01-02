import { useEffect, useRef } from "react"
import { Check, Copy } from "lucide-react"
import type { CloudflareTunnelRecord, CloudflareTunnelState } from "#shared/types.ts"
import { clipboardAdapter } from "#client/adapters/clipboard.adapter.ts"
import { timerAdapter } from "#client/adapters/timer.adapter.ts"
import type { ClipboardPort } from "#client/ports/clipboardPort.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import { copyWithFeedback, useCopied } from "#client/stores/copyFeedbackStore.ts"
import { pendingActionKey } from "#client/stores/pendingActionsStore.ts"
import { TranscriptActionCard, type CardAction } from "#client/components/chat-ui/TranscriptActionCard.tsx"

export type CloudflareTunnelCardPorts = {
  timer?: TimerPort
  clipboard?: ClipboardPort
}

export interface CloudflareTunnelCardProps {
  record: CloudflareTunnelRecord
  onAccept: (tunnelId: string) => void | Promise<void>
  onStop: (tunnelId: string) => void | Promise<void>
  onRetry: (tunnelId: string) => void | Promise<void>
  onDismiss: (tunnelId: string) => void | Promise<void>
  ports?: CloudflareTunnelCardPorts
}

const STATE_TRANSITION_TIMEOUT_MS = 30_000

export function CloudflareTunnelCard({
  record,
  onAccept,
  onStop,
  onRetry,
  onDismiss,
  ports = {},
}: CloudflareTunnelCardProps) {
  const timer = ports.timer ?? timerAdapter
  const clipboard = ports.clipboard ?? clipboardAdapter
  const pendingResolverRef = useRef<(() => void) | null>(null)
  const lastStateRef = useRef<CloudflareTunnelState>(record.state)
  const copyUrlKey = pendingActionKey("tunnel.copyUrl", record.tunnelId)
  const urlCopied = useCopied(copyUrlKey)

  useEffect(() => {
    if (record.state !== lastStateRef.current && pendingResolverRef.current) {
      pendingResolverRef.current()
      pendingResolverRef.current = null
    }
    lastStateRef.current = record.state
  }, [record.state])

  const waitForStateChange = (): Promise<void> =>
    new Promise<void>((resolve) => {
      pendingResolverRef.current = resolve
      timer.setTimeout(() => {
        if (pendingResolverRef.current === resolve) {
          pendingResolverRef.current = null
          resolve()
        }
      }, STATE_TRANSITION_TIMEOUT_MS)
    })

  if (record.state === "proposed") {
    const actions: CardAction[] = [
      {
        id: "expose",
        label: "Expose",
        variant: "primary",
        onClick: async () => {
          await onAccept(record.tunnelId)
          await waitForStateChange()
        },
      },
      {
        id: "dismiss",
        label: "Dismiss",
        variant: "ghost",
        onClick: () => onDismiss(record.tunnelId),
      },
    ]
    return (
      <TranscriptActionCard
        title={`Port ${record.port} detected`}
        description="Expose via Cloudflare quick tunnel?"
        actions={actions}
      />
    )
  }

  if (record.state === "starting") {
    const actions: CardAction[] = [
      {
        id: "exposing",
        label: "Exposing",
        variant: "primary",
        pending: true,
        onClick: () => {},
      },
      {
        id: "cancel",
        label: "Cancel",
        variant: "ghost",
        onClick: async () => {
          await onStop(record.tunnelId)
          await waitForStateChange()
        },
      },
    ]
    return (
      <TranscriptActionCard
        title={`Exposing port ${record.port}`}
        description="Waiting for the Cloudflare tunnel to become reachable…"
        actions={actions}
      />
    )
  }

  if (record.state === "active") {
    const url = record.url ?? ""
    const actions: CardAction[] = [
      {
        id: "copy",
        label: urlCopied ? "Copied" : "Copy URL",
        icon: urlCopied ? <Check className="h-4 w-4 text-success-text" /> : <Copy className="h-4 w-4" />,
        variant: "secondary",
        onClick: async () => {
          if (!url) return
          await copyWithFeedback(copyUrlKey, () => clipboard.writeText(url), timer)
        },
      },
      {
        id: "stop",
        label: "Stop tunnel",
        variant: "ghost",
        onClick: async () => {
          await onStop(record.tunnelId)
          await waitForStateChange()
        },
      },
    ]
    return (
      <TranscriptActionCard
        title={`Tunnel live on port ${record.port}`}
        tone="success"
        body={
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="font-mono wrap-anywhere underline-offset-4 hover:underline"
          >
            {url}
          </a>
        }
        actions={actions}
      />
    )
  }

  if (record.state === "stopped") {
    return (
      <TranscriptActionCard
        title={`Tunnel stopped (port ${record.port})`}
        tone="muted"
      />
    )
  }

  const actions: CardAction[] = [
    {
      id: "retry",
      label: "Retry",
      variant: "primary",
      onClick: async () => {
        await onRetry(record.tunnelId)
        await waitForStateChange()
      },
    },
    {
      id: "dismiss",
      label: "Dismiss",
      variant: "ghost",
      onClick: () => onDismiss(record.tunnelId),
    },
  ]
  return (
    <TranscriptActionCard
      title={`Tunnel failed on port ${record.port}`}
      tone="error"
      errorMessage={record.error ?? undefined}
      actions={actions}
    />
  )
}
