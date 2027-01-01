import type { ReactNode } from "react"
import type { LocalProjectsSnapshot, PushConfigSnapshot } from "#shared/types.ts"
import { isValidVapidSubject } from "#shared/vapid-subject.ts"
import { errorMessage } from "#shared/errors.ts"
import { usePushSettingsStore, type PushPermissionState } from "#client/stores/pushSettingsStore.ts"
import { cn } from "#client/lib/utils.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { SettingsRow } from "#client/components/settings/SettingsList.tsx"
import { Input } from "#client/components/ui/input.tsx"
import { Notice } from "#client/components/ui/notice.tsx"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { TruncatedText } from "#client/components/ui/truncated-text.tsx"

export interface ThisDeviceNotificationsProps {
  permissionState: PushPermissionState
  isSubscribed: boolean
  onEnable: () => Promise<void>
  onDisable: () => Promise<void>
  onTest: () => Promise<void>
}

export interface AllDevicesNotificationsProps {
  config: PushConfigSnapshot
  projects: LocalProjectsSnapshot["projects"]
  contactSubject: string
  contactSubjectDraft: string
  onContactSubjectDraftChange: (value: string) => void
  onMuteToggle: (localPath: string, muted: boolean) => Promise<void>
  onRemoveDevice: (id: string) => Promise<void>
  onContactSubjectSave: (value: string) => Promise<void>
}

const secondaryButton =
  "inline-flex items-center justify-center rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
const primaryButton =
  "inline-flex items-center justify-center rounded-lg bg-foreground px-3 py-1.5 text-sm font-medium text-background transition-colors hover:bg-foreground/90"
const codeChip = "rounded bg-muted px-1 py-0.5 font-mono text-12 text-foreground"
const controlColumn = "flex w-full min-w-0 flex-col gap-2 md:w-[440px]"
const pendingButton = "gap-1.5 disabled:cursor-default disabled:opacity-60"

const PUSH_ENABLE_KEY = "push.enable"
const PUSH_TEST_KEY = "push.test"
const PUSH_DISABLE_KEY = "push.disable"
const PUSH_CONTACT_KEY = "push.contactSubject"

async function reportFailure(action: () => Promise<void>): Promise<void> {
  try {
    await action()
    usePushSettingsStore.getState().setError(null)
  } catch (error) {
    usePushSettingsStore.getState().setError(errorMessage(error))
  }
}

function runPushAction(key: string, action: () => Promise<void>): void {
  runPendingAction(key, () => reportFailure(action))
}

function PushErrorNotice() {
  const pushError = usePushSettingsStore((s) => s.error)
  if (!pushError) return null
  return <Notice tone="destructive" placement="inline" role="alert" title={pushError} />
}

interface PendingButtonProps {
  pendingKey: string
  onRun: () => Promise<void>
  className: string
  label?: string
  children: ReactNode
}

function PendingButton({ pendingKey, onRun, className, label, children }: PendingButtonProps) {
  const pending = usePendingAction(pendingKey)
  return (
    <button
      type="button"
      onClick={() => runPushAction(pendingKey, onRun)}
      disabled={pending}
      aria-busy={pending || undefined}
      aria-label={label}
      className={cn(className, pendingButton)}
    >
      {pending ? <Spinner /> : null}
      {children}
    </button>
  )
}

interface ProjectMuteRowProps {
  localPath: string
  muted: boolean
  onMuteToggle: AllDevicesNotificationsProps["onMuteToggle"]
}

function ProjectMuteRow({ localPath, muted, onMuteToggle }: ProjectMuteRowProps) {
  const key = pendingActionKey("push.setProjectMute", localPath)
  const pending = usePendingAction(key)
  return (
    <label
      aria-busy={pending || undefined}
      className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 transition-colors hover:bg-muted/50"
    >
      <input
        type="checkbox"
        checked={!muted}
        disabled={pending}
        onChange={(e) => runPushAction(key, () => onMuteToggle(localPath, !e.target.checked))}
        className="h-4 w-4 shrink-0 rounded border-border accent-foreground"
      />
      <TruncatedText
        inline
        className="min-w-0 flex-1 font-mono text-12 text-foreground"
        tooltip={localPath}
      >
        {localPath}
      </TruncatedText>
      {pending ? <Spinner className="text-muted-foreground" /> : null}
    </label>
  )
}

function ThisDeviceControls({ permissionState, isSubscribed, onEnable, onDisable, onTest }: ThisDeviceNotificationsProps) {
  if (permissionState === "unsupported") {
    return (
      <p className="text-sm text-muted-foreground">
        This browser cannot show them. On an iPhone or iPad, choose Share, then Add to Home Screen, open Kanna from
        its icon and turn them on there.
      </p>
    )
  }
  if (permissionState === "insecure-context") {
    return (
      <p className="text-sm text-muted-foreground">
        Device notifications need HTTPS. Run <code className={codeChip}>kanna --share</code> or open Kanna over a
        tunnel, then turn them on here.
      </p>
    )
  }
  if (permissionState === "denied") {
    return (
      <p className="text-sm text-muted-foreground">
        You blocked notifications for this site. Allow them in your browser or phone settings, then reload.
      </p>
    )
  }
  if (!isSubscribed) {
    return (
      <div>
        <PendingButton pendingKey={PUSH_ENABLE_KEY} onRun={onEnable} className={primaryButton}>
          Turn on for this device
        </PendingButton>
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card/40 px-3 py-1 text-xs font-medium text-foreground">
        <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden />
        On for this device
      </span>
      <PendingButton pendingKey={PUSH_TEST_KEY} onRun={onTest} className={secondaryButton}>
        Send test
      </PendingButton>
      <PendingButton pendingKey={PUSH_DISABLE_KEY} onRun={onDisable} className={secondaryButton}>
        Turn off
      </PendingButton>
    </div>
  )
}

export function ThisDeviceNotifications(props: ThisDeviceNotificationsProps) {
  return (
    <SettingsRow
      title="Device notifications"
      description="Your phone or computer shows them when Kanna is not in front: a session needs you, finishes or fails, a background run fails, or an update is ready."
      bordered={false}
      alignStart
    >
      <div className={controlColumn}>
        <ThisDeviceControls {...props} />
        <PushErrorNotice />
      </div>
    </SettingsRow>
  )
}

function DeliveryContact(props: AllDevicesNotificationsProps) {
  const contactSaving = usePendingAction(PUSH_CONTACT_KEY)
  const trimmedSubject = props.contactSubjectDraft.trim()
  const subjectValid = isValidVapidSubject(trimmedSubject)
  const subjectDirty = trimmedSubject !== props.contactSubject
  const commitSubject = () => {
    if (subjectValid && subjectDirty) runPushAction(PUSH_CONTACT_KEY, () => props.onContactSubjectSave(trimmedSubject))
  }
  return (
    <div className={controlColumn}>
      <Input
        type="text"
        inputMode="email"
        spellCheck={false}
        autoCapitalize="none"
        value={props.contactSubjectDraft}
        readOnly={contactSaving}
        aria-busy={contactSaving || undefined}
        onChange={(e) => props.onContactSubjectDraftChange(e.target.value)}
        onBlur={commitSubject}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault()
            commitSubject()
          }
        }}
        placeholder="mailto:you@example.com"
        aria-label="Push contact subject"
        aria-invalid={trimmedSubject !== "" && !subjectValid}
        className={cn("font-mono", trimmedSubject !== "" && !subjectValid && "border-destructive")}
      />
      {trimmedSubject !== "" && !subjectValid ? (
        <p className="text-xs text-destructive-text">
          Must be a <code className={codeChip}>mailto:</code> address or{" "}
          <code className={codeChip}>https:</code> URL with a routable domain (not localhost).
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          Push services require a contact <code className={codeChip}>mailto:</code> or{" "}
          <code className={codeChip}>https:</code> URL to sign notifications. Set your own so
          delivery isn&rsquo;t rejected.
        </p>
      )}
      {contactSaving ? <Spinner /> : null}
    </div>
  )
}

export function AllDevicesNotifications(props: AllDevicesNotificationsProps) {
  const muted = new Set(props.config.preferences.mutedProjectPaths)
  return (
    <>
      <SettingsRow
        title="Devices"
        description={(
          <>
            Each phone and computer turns them on for itself. A phone needs an HTTPS address: run{" "}
            <code className={codeChip}>kanna --share</code> or open Kanna over your tunnel there.
          </>
        )}
        bordered={false}
        alignStart
      >
        <div className={controlColumn}>
          {props.config.devices.length === 0 ? <p className="text-sm text-muted-foreground">No device has them on yet.</p> : null}
          <ul className="flex flex-col gap-1.5">
            {props.config.devices.map((device) => (
              <li
                key={device.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-border bg-card/40 px-3 py-2"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-sm font-medium text-foreground">{device.label}</span>
                  <span className="line-clamp-2 wrap-anywhere text-xs leading-snug text-muted-foreground">
                    {device.userAgent}
                  </span>
                </div>
                {!device.isCurrentDevice && (
                  <PendingButton
                    pendingKey={pendingActionKey("push.unsubscribe", device.id)}
                    onRun={() => props.onRemoveDevice(device.id)}
                    label={`Remove ${device.label}`}
                    className="inline-flex shrink-0 items-center rounded-md border border-border bg-background px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    Remove
                  </PendingButton>
                )}
              </li>
            ))}
          </ul>
        </div>
      </SettingsRow>
      <SettingsRow title="Projects" description="Clear a project to silence it, in Kanna and on every device." alignStart>
        <div className={controlColumn}>
          {props.projects.length === 0 ? <p className="text-sm text-muted-foreground">No project yet.</p> : null}
          <ul className="flex flex-col">
            {props.projects.map((project) => (
              <li key={project.localPath}>
                <ProjectMuteRow
                  localPath={project.localPath}
                  muted={muted.has(project.localPath)}
                  onMuteToggle={props.onMuteToggle}
                />
              </li>
            ))}
          </ul>
        </div>
      </SettingsRow>
      <SettingsRow title="Delivery contact" description="Push services ask who sends the notifications." alignStart>
        <DeliveryContact {...props} />
      </SettingsRow>
    </>
  )
}
