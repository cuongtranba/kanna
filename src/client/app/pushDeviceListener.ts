import { errorMessage } from "#shared/errors.ts"
import type { PushDeviceListener } from "#client/app/pushClient.ts"
import { noticeToasts, toastFailure, type NoticeToastPort } from "#client/stores/noticeToastStore.ts"
import { runPendingAction } from "#client/stores/pendingActionsStore.ts"
import { usePushSettingsStore } from "#client/stores/pushSettingsStore.ts"

const TURN_ON_AGAIN_KEY = "push.turnOnAgain"

export function pushDeviceListener(toasts: NoticeToastPort = noticeToasts): PushDeviceListener {
  let told = false
  return {
    restored(pushDeviceId) {
      usePushSettingsStore.getState().setDeviceId(pushDeviceId)
    },
    lost(turnOnAgain) {
      if (told) return
      told = true
      toasts.show({
        tone: "attention",
        title: "Notifications stopped on this device",
        description: "The browser ended them. Turn them on again to hear from Kanna when it is closed.",
        action: {
          label: "Turn on again",
          run: () => {
            told = false
            runPendingAction(TURN_ON_AGAIN_KEY, async () => {
              try {
                await turnOnAgain()
              } catch (error) {
                toastFailure("Could not turn on notifications", errorMessage(error), toasts)
              }
            })
          },
        },
      })
    },
  }
}
