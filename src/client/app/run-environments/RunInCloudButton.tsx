import { useOptionalKannaSocket } from "#client/app/KannaSocketProvider.tsx"
import type { WaitingRunRow } from "#shared/run-environments/runs-snapshot.ts"
import { Button } from "#client/components/ui/button.tsx"
import { sendCommandWithFeedback } from "#client/lib/commandFeedback.ts"
import { cloudForWaitingRun } from "#client/lib/runPresentation.ts"
import { selectRunEnvironments, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"

export function RunInCloudButton({ run }: { run: WaitingRunRow }) {
  const socket = useOptionalKannaSocket()
  const environments = useAppSettingsStore(selectRunEnvironments)
  const cloud = cloudForWaitingRun(run, environments)
  const key = pendingActionKey("chat.setEnvironment", run.chatId)
  const pending = usePendingAction(key)
  if (!cloud) return null
  return (
    <Button
      variant="outline"
      size="sm"
      pending={pending}
      onClick={() => runPendingAction(key, () => sendCommandWithFeedback(socket, { type: "chat.setEnvironment", chatId: run.chatId, environmentId: cloud.id }))}
    >
      Run in {cloud.name}
    </Button>
  )
}
