import type { PushConnection, PushManager } from "#server/push/push-manager.ts"
import type { ServerEnvelope } from "#shared/protocol.ts"
import { ackResult, commandHandler } from "#server/ws-router-ack.ts"


export type PushManagerDep = Pick<
  PushManager,
  "recordDeviceSeen" | "addSubscription" | "removeSubscription" | "sendTest" | "setProjectMute" | "setChatMute" | "setPresence" | "registrationOf"
>

export interface PushCommandDeps {
  pushManager: PushManagerDep
  connection: PushConnection
  getPushDeviceId: () => string | null | undefined
  setPushDeviceId: (id: string | null) => void
  send: (envelope: ServerEnvelope) => void
  broadcastPushConfig: () => Promise<void>
}


export const handlePushCommand = commandHandler<PushCommandDeps>({
  "push.identifyDevice": async ({ pushManager, setPushDeviceId, send, broadcastPushConfig }, command, id) => {
    setPushDeviceId(command.pushDeviceId)
    if (command.pushDeviceId) {
      await pushManager.recordDeviceSeen(command.pushDeviceId)
      await broadcastPushConfig()
    }
    send(ackResult(id, command, pushManager.registrationOf(command.pushDeviceId)))
  },
  "push.subscribe": async ({ pushManager, setPushDeviceId, send, broadcastPushConfig }, command, id) => {
    const result = await pushManager.addSubscription({
      subscription: command.subscription,
      label: command.label,
      userAgent: command.userAgent,
    })
    setPushDeviceId(result.id)
    await broadcastPushConfig()
    send(ackResult(id, command, result))
  },
  "push.unsubscribe": async ({ pushManager, getPushDeviceId, setPushDeviceId, send, broadcastPushConfig }, command, id) => {
    await pushManager.removeSubscription(command.pushDeviceId, "user_revoked")
    if (getPushDeviceId() === command.pushDeviceId) {
      setPushDeviceId(null)
    }
    await broadcastPushConfig()
    send(ackResult(id, command))
  },
  "push.test": async ({ pushManager, getPushDeviceId, send }, command, id) => {
    const deviceId = getPushDeviceId()
    if (deviceId) {
      await pushManager.sendTest(deviceId)
    }
    send(ackResult(id, command))
  },
  "push.setProjectMute": async ({ pushManager, send, broadcastPushConfig }, command, id) => {
    await pushManager.setProjectMute(command.localPath, command.muted)
    await broadcastPushConfig()
    send(ackResult(id, command))
  },
  "push.setChatMute": async ({ pushManager, send, broadcastPushConfig }, command, id) => {
    await pushManager.setChatMute(command.chatId, command.muted)
    await broadcastPushConfig()
    send(ackResult(id, command))
  },
  "push.setPresence": ({ pushManager, connection, send }, command, id) => {
    pushManager.setPresence(connection, command.inFront)
    send(ackResult(id, command))
  },
})
