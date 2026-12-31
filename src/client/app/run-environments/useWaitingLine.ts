import type { WaitingRunRow } from "#shared/run-environments/runs-snapshot.ts"
import { ENVIRONMENT_NAMES } from "#shared/run-environments/settings.ts"
import { waitingLine } from "#client/lib/runPresentation.ts"
import { useNow } from "#client/hooks/useNow.ts"
import { selectRunEnvironments, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"

const MINUTE_MS = 60_000

export function useWaitingLine(run: WaitingRunRow): string {
  const environments = useAppSettingsStore(selectRunEnvironments)
  const now = useNow(MINUTE_MS)
  const environmentName = environments.find((environment) => environment.id === run.environmentId)?.name ?? ENVIRONMENT_NAMES.local
  return waitingLine(run, environmentName, now)
}
