import { ANALYTICS_STATIC_EVENT_NAMES, ANALYTICS_STATIC_PROPERTY_NAMES } from "#shared/analytics.ts"
import { SettingsRow } from "#client/components/settings/SettingsList.tsx"
import { Button } from "#client/components/ui/button.tsx"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogTitle } from "#client/components/ui/dialog.tsx"
import { useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { useGeneralSettingsStore } from "#client/stores/generalSettingsStore.ts"
import { PendingSegmentedControl } from "#client/app/PendingSegmentedControl.tsx"
import { surfaceErrorIn } from "#client/lib/commandFeedback.ts"
import type { KannaState } from "#client/app/useKannaState.ts"

const analyticsOptions = [
  { value: "disabled" as const, label: "Off" },
  { value: "enabled" as const, label: "On" },
]

const DEFAULT_SETTINGS_FILE = "~/.kanna/data/settings.json"

type PrivacyRowsState = Pick<KannaState, "handleWriteAppSettings">

function AnalyticsRows({ state }: { state: Pick<KannaState, "handleWriteAppSettings"> }) {
  const appSettings = useAppSettingsStore((s) => s.settings)
  const setAppSettingsError = useGeneralSettingsStore((s) => s.setAppSettingsError)
  const setAnalyticsDialogOpen = useGeneralSettingsStore((s) => s.setAnalyticsDialogOpen)
  const analyticsSettingValue = appSettings?.analyticsEnabled === false ? "disabled" : "enabled"
  const telemetrySettingValue = appSettings?.telemetry?.enabled === false ? "disabled" : "enabled"

  async function writeReportingError(patch: Parameters<KannaState["handleWriteAppSettings"]>[0]) {
    await surfaceErrorIn(setAppSettingsError, () => state.handleWriteAppSettings(patch))
  }

  return (
    <>
      <SettingsRow
        title="Anonymous analytics"
        description={(
          <>
            <span>
              Help improve Kanna with anonymous product analytics. Kanna sends tracked event names plus a small set of event properties like current version, environment, update version info, and launch flags. No message content, prompts, file paths, or provider credentials are sent.
            </span>
            <span className="mt-1 block">
              Stored in {appSettings?.filePathDisplay ?? DEFAULT_SETTINGS_FILE}.
              {" "}
              <button
                type="button"
                onClick={() => setAnalyticsDialogOpen(true)}
                className="underline underline-offset-2 text-foreground hover:text-foreground/80"
              >
                View tracked events
              </button>
            </span>
            {appSettings?.warning ? (
              <span className="mt-1 block">{appSettings.warning}</span>
            ) : null}
          </>
        )}
      >
        <PendingSegmentedControl
          pendingKey="settings.analytics"
          value={analyticsSettingValue}
          onValueChange={(next) => writeReportingError({ analyticsEnabled: next === "enabled" })}
          options={analyticsOptions}
          size="sm"
        />
      </SettingsRow>
      <SettingsRow
        title="Telemetry tracing"
        description={(
          <>
            <span>
              Export OpenTelemetry traces and metrics (turn timings, subagent runs, process memory) to Kanna&apos;s observability collector so each install can be monitored. This machine reports under its computer name. Turning it off stops the export immediately.
            </span>
            <span className="mt-1 block">
              Collector: {appSettings?.telemetry?.endpoint ?? "not configured"}. Stored in {appSettings?.filePathDisplay ?? DEFAULT_SETTINGS_FILE}.
            </span>
          </>
        )}
      >
        <PendingSegmentedControl
          pendingKey="settings.telemetry"
          value={telemetrySettingValue}
          onValueChange={(next) => writeReportingError({ telemetry: { enabled: next === "enabled" } })}
          options={analyticsOptions}
          size="sm"
        />
      </SettingsRow>
    </>
  )
}

function TrackedEventsDialog() {
  const open = useGeneralSettingsStore((s) => s.analyticsDialogOpen)
  const setOpen = useGeneralSettingsStore((s) => s.setAnalyticsDialogOpen)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent size="lg">
        <DialogBody className="space-y-4">
          <DialogTitle>Tracked events</DialogTitle>
          <div className="text-sm text-muted-foreground">
            Kanna sends these event names plus the limited property keys below, depending on the event type.
          </div>
          <div className="max-h-[60vh] overflow-auto rounded-lg border border-border bg-muted/40 p-3">
            <div className="text-xs font-medium tracking-wide text-muted-foreground">
              Event names
            </div>
            <ul className="mt-3 space-y-2 text-sm">
              {ANALYTICS_STATIC_EVENT_NAMES.map((eventName) => (
                <li key={eventName} className="font-mono text-foreground">
                  {eventName}
                </li>
              ))}
            </ul>
            <div className="mt-6 text-xs font-medium tracking-wide text-muted-foreground">
              Property keys
            </div>
            <ul className="mt-3 space-y-2 text-sm">
              {ANALYTICS_STATIC_PROPERTY_NAMES.map((propertyName) => (
                <li key={propertyName} className="font-mono text-foreground">
                  {propertyName}
                </li>
              ))}
            </ul>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" size="sm" onClick={() => setOpen(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function GeneralPrivacyRows({ state }: { state: PrivacyRowsState }) {
  return (
    <>
      <AnalyticsRows state={state} />
      <TrackedEventsDialog />
    </>
  )
}
