import type { CloudRunView } from "#shared/run-environments/cloud-run.ts"
import { runEnvironmentFor } from "#shared/run-environments/settings.ts"
import type { ChatRuntime } from "#shared/types.ts"
import { selectRunEnvironments, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"

export function useCloudRunInUse(runtime: Pick<ChatRuntime, "cloudRun" | "environmentId"> | null): CloudRunView | null {
  const cloudRun = runtime?.cloudRun ?? null
  const environmentId = runtime?.environmentId ?? null
  const worksInCloud = useAppSettingsStore((state) => runEnvironmentFor(selectRunEnvironments(state), environmentId)?.kind === "cloud")
  return cloudRun !== null && (cloudRun.state !== "ended" || worksInCloud) ? cloudRun : null
}
