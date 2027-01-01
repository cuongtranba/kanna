import { useCallback } from "react"
import { usePushSettingsStore } from "#client/stores/pushSettingsStore.ts"
import type { KannaState } from "#client/app/useKannaState.ts"
import {
  clearStoredPushDeviceId,
  detectPushSupport,
  enablePushOnDevice,
  unsubscribePush,
} from "#client/app/pushClient.ts"

export function usePushDeviceActions(state: Pick<KannaState, "pushConfig" | "socket">) {
  const { pushConfig, socket } = state
  const pushDeviceId = usePushSettingsStore((s) => s.deviceId)
  const setPushDeviceId = usePushSettingsStore((s) => s.setDeviceId)
  const setPushPermissionState = usePushSettingsStore((s) => s.setPermissionState)

  const handleEnablePush = useCallback(async () => {
    if (!pushConfig) return
    try {
      setPushDeviceId(await enablePushOnDevice(socket, pushConfig.vapidPublicKey))
    } finally {
      setPushPermissionState(detectPushSupport().state)
    }
  }, [pushConfig, socket, setPushDeviceId, setPushPermissionState])

  const handleDisablePush = useCallback(async () => {
    if (!pushDeviceId) return
    await unsubscribePush({
      pushDeviceId,
      sendToServer: async (id) => {
        await socket.command({ type: "push.unsubscribe", pushDeviceId: id })
      },
    })
    clearStoredPushDeviceId()
    setPushDeviceId(null)
  }, [pushDeviceId, socket, setPushDeviceId])

  return { handleEnablePush, handleDisablePush }
}
