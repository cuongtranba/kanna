import { z } from "zod"
import { defineCommand, defineCommands, noParams, noResult, remoteExcluded } from "#shared/commands/define.ts"
import { pushSubscribeRequestPayloadSchema } from "#shared/types.schema.ts"

const BROWSER_SOCKET_REASON =
  "Web push state belongs to one browser: it keys on the service-worker device identity and the socket that has Kanna in front, and a remote MCP client has neither."

export const PUSH_REGISTRATIONS = ["active", "expired", "removed"] as const
export type PushRegistration = (typeof PUSH_REGISTRATIONS)[number]

export const pushCommands = defineCommands(
  defineCommand("push.identifyDevice", {
    result: z.object({ registration: z.enum(PUSH_REGISTRATIONS), vapidPublicKey: z.string() }),
    params: z.object({ pushDeviceId: z.string().nullable() }),
    summary: "Bind this socket to a browser push device and report whether its subscription still works.",
    risk: "write",
    remote: remoteExcluded(BROWSER_SOCKET_REASON),
  }),
  defineCommand("push.subscribe", {
    result: z.object({ id: z.string() }),
    params: z.object({ subscription: pushSubscribeRequestPayloadSchema, label: z.string(), userAgent: z.string() }),
    summary: "Register a browser for web push.",
    risk: "write",
    remote: remoteExcluded(BROWSER_SOCKET_REASON),
  }),
  defineCommand("push.unsubscribe", {
    result: noResult,
    params: z.object({ pushDeviceId: z.string() }),
    summary: "Unregister a browser from web push.",
    risk: "write",
    remote: remoteExcluded(BROWSER_SOCKET_REASON),
  }),
  defineCommand("push.test", {
    result: noResult,
    params: noParams,
    summary: "Send a test push notification to this browser.",
    risk: "write",
    remote: remoteExcluded(BROWSER_SOCKET_REASON),
  }),
  defineCommand("push.setProjectMute", {
    result: noResult,
    params: z.object({ localPath: z.string(), muted: z.boolean() }),
    summary: "Mute or unmute push notifications for a project.",
    risk: "write",
    remote: remoteExcluded(BROWSER_SOCKET_REASON),
  }),
  defineCommand("push.setChatMute", {
    result: noResult,
    params: z.object({ chatId: z.string(), muted: z.boolean() }),
    summary: "Mute or unmute push notifications for a chat.",
    risk: "write",
    remote: remoteExcluded(BROWSER_SOCKET_REASON),
  }),
  defineCommand("push.setPresence", {
    result: noResult,
    params: z.object({ inFront: z.boolean() }),
    summary: "Tell the server whether Kanna is in front on this browser.",
    risk: "write",
    remote: remoteExcluded(BROWSER_SOCKET_REASON),
  }),
)
