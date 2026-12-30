import { useGeneralSettingsStore } from "#client/stores/generalSettingsStore.ts"
import { Notice } from "#client/components/ui/notice.tsx"
import { GeneralAppearanceRows } from "#client/app/GeneralAppearanceRows.tsx"
import { GeneralPrivacyRows } from "#client/app/GeneralPrivacyRows.tsx"
import { GeneralPeerRow } from "#client/app/GeneralPeerRow.tsx"
import { GeneralRenderingRows } from "#client/app/GeneralRenderingRows.tsx"
import { GeneralShareRow } from "#client/app/GeneralShareRow.tsx"
import { GeneralTerminalRows } from "#client/app/GeneralTerminalRows.tsx"
import { GeneralTunnelRows } from "#client/app/GeneralTunnelRows.tsx"
import type { KannaState } from "#client/app/useKannaState.ts"

export function GeneralSettingsBranch({ state }: { state: KannaState }) {
  const appSettingsError = useGeneralSettingsStore((s) => s.appSettingsError)
  return (
    <>
      {appSettingsError ? (
        <Notice tone="destructive" placement="inline" role="alert" title={appSettingsError} className="mb-4" />
      ) : null}
      <div className="border-b border-border">
        <GeneralAppearanceRows state={state} />
        <GeneralTerminalRows state={state} />
        <GeneralRenderingRows state={state} />
        <GeneralPrivacyRows state={state} />
      </div>
      <GeneralTunnelRows state={state} />
      <GeneralShareRow state={state} />
      <GeneralPeerRow state={state} />
    </>
  )
}
