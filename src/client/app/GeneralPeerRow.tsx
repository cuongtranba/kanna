import { SettingsRow } from "#client/components/settings/SettingsList.tsx"
import { DEFAULT_PEER_INBOUND_MODE, type PeerInboundMode } from "#shared/peer-messaging/inbound.ts"
import { useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { PendingSegmentedControl } from "#client/app/PendingSegmentedControl.tsx"
import type { KannaState } from "#client/app/useKannaState.ts"
import { useAppSettingsWriter } from "#client/app/useAppSettingsWriter.ts"

const OPTIONS: { value: PeerInboundMode; label: string }[] = [
  { value: "accept", label: "Accept" },
  { value: "refuse", label: "Refuse" },
]

export function GeneralPeerRow({ state }: { state: Pick<KannaState, "handleWriteAppSettings"> }) {
  const { writeAsync } = useAppSettingsWriter(state)
  const mode = useAppSettingsStore((s) => s.settings?.peerMessagesInbound ?? DEFAULT_PEER_INBOUND_MODE)

  return (
    <div className="border-b border-border">
      <SettingsRow
        title="Messages from other sessions"
        description="Let agents in other sessions, in any project, send messages to agents in your sessions. Each session can override this from its sidebar menu."
        bordered={false}
      >
        <PendingSegmentedControl
          pendingKey="settings.peerMessagesInbound"
          value={mode}
          onValueChange={async (next) => {
            await writeAsync({ peerMessagesInbound: next })
          }}
          options={OPTIONS}
          size="sm"
        />
      </SettingsRow>
    </div>
  )
}
