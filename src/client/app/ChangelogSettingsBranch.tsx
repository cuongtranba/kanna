import { useCallback } from "react"
import { APP_VERSION } from "#shared/branding.ts"
import type { FetchReleases } from "#client/lib/changelog.ts"
import { ChangelogSection } from "#client/app/ChangelogSection.tsx"
import { surfaceCommandError } from "#client/lib/commandFeedback.ts"
import type { KannaState } from "#client/app/useKannaState.ts"
import { useChangelog } from "#client/app/useChangelog.ts"

export function ChangelogSettingsBranch({ state }: { state: KannaState }) {
  const { socket } = state
  const fetchReleases = useCallback<FetchReleases>(() => socket.command({ type: "settings.getChangelog" }), [socket])
  const changelog = useChangelog(fetchReleases)
  return (
    <ChangelogSection
      status={changelog.status}
      releases={changelog.releases}
      error={changelog.error}
      onRetry={changelog.retry}
      updateSnapshot={state.updateSnapshot}
      currentVersion={APP_VERSION}
      onInstallUpdate={(version) => state.handleInstallUpdate(version)}
      onCheckForUpdates={async () => {
        await surfaceCommandError(() => socket.command({ type: "update.check", force: true }))
      }}
      onForceReload={() => state.handleForceReload()}
    />
  )
}
