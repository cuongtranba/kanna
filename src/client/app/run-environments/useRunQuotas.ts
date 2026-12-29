import { useEffect } from "react"
import type { RunQuotasSnapshot } from "#shared/run-environments/runs-snapshot.ts"
import type { KannaState } from "#client/app/useKannaState.ts"
import { useRunsStore } from "#client/stores/runsStore.ts"

export type RunEnvironmentsState = Pick<KannaState, "handleWriteAppSettings" | "socket">

export function useRunQuotas({ socket }: Pick<KannaState, "socket">): RunQuotasSnapshot | null {
  useEffect(
    () => socket.subscribe<RunQuotasSnapshot>({ type: "run-quotas" }, (snapshot) => { useRunsStore.getState().setQuotas(snapshot) }),
    [socket],
  )
  return useRunsStore((state) => state.quotas)
}
