import { useCallback } from "react"
import type { HarnessProfile } from "#shared/harness-profile.ts"
import { surfaceCommandError } from "#client/lib/commandFeedback.ts"
import { useOptionalKannaSocket } from "#client/app/KannaSocketProvider.tsx"

export function useSetProjectHarness(): ((projectId: string, harness: HarnessProfile) => Promise<void>) | null {
  const socket = useOptionalKannaSocket()
  const setHarness = useCallback(async (projectId: string, harness: HarnessProfile) => {
    if (socket === null) return
    await surfaceCommandError(() => socket.command({ type: "project.setHarness", projectId, harness }))
  }, [socket])
  return socket === null ? null : setHarness
}
