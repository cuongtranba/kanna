import { onRejected } from "#shared/errors.ts"
import { log } from "#shared/log.ts"
import type { Lifetime } from "#server/lifetime.ts"
import type { PushManager } from "#server/push/push-manager.ts"
import type { UpdateManager } from "#server/update-manager.ts"

const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000

export interface UpdateNotifierArgs {
  updates: Pick<UpdateManager, "onChange" | "checkForUpdates">
  push: Pick<PushManager, "notifyUpdate">
  lifetime: Pick<Lifetime, "defer">
  every?: (run: () => void, intervalMs: number) => () => void
}

function everyInterval(run: () => void, intervalMs: number): () => void {
  const handle = setInterval(run, intervalMs)
  return () => { clearInterval(handle) }
}

export function startUpdateNotifier({ updates, push, lifetime, every = everyInterval }: UpdateNotifierArgs): void {
  const warn = onRejected((error) => { log.warn("[kanna/push] update notification failed", error) })
  const stopListening = updates.onChange((snapshot) => {
    if (snapshot.updateAvailable && snapshot.latestVersion !== null) push.notifyUpdate(snapshot.latestVersion).catch(warn)
  })
  const stopChecking = every(() => { updates.checkForUpdates().catch(warn) }, UPDATE_CHECK_INTERVAL_MS)
  lifetime.defer("quiesce", () => {
    stopListening()
    stopChecking()
  })
}
