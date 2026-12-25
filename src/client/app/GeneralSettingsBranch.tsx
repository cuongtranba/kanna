import { useGeneralSettingsStore } from "#client/stores/generalSettingsStore.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { GeneralAppearanceRows } from "#client/app/GeneralAppearanceRows.tsx"
import { GeneralPrivacyRows } from "#client/app/GeneralPrivacyRows.tsx"
import { GeneralPeerRow } from "#client/app/GeneralPeerRow.tsx"
import { GeneralRenderingRows } from "#client/app/GeneralRenderingRows.tsx"
import { GeneralShareRow } from "#client/app/GeneralShareRow.tsx"
import { GeneralTerminalRows } from "#client/app/GeneralTerminalRows.tsx"
import { GeneralTunnelRows } from "#client/app/GeneralTunnelRows.tsx"
import type { KannaState } from "#client/app/useKannaState.ts"

export function GeneralSettingsBranch({ state, dom = domAdapter }: { state: KannaState; dom?: DomPort }) {
  const appSettingsError = useGeneralSettingsStore((s) => s.appSettingsError)
  return (
    <>
      {appSettingsError ? (
        <div className="mb-4 rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive-text">
          {appSettingsError}
        </div>
      ) : null}
      <div className="border-b border-border">
        <GeneralAppearanceRows state={state} />
        <GeneralTerminalRows state={state} />
        <GeneralRenderingRows state={state} />
        <GeneralPrivacyRows state={state} dom={dom} />
      </div>
      <GeneralTunnelRows state={state} />
      <GeneralShareRow state={state} />
      <GeneralPeerRow state={state} />
    </>
  )
}
